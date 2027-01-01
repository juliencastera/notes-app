//! Les adresses du partage : celles de l'app, qui présente le jeton du serveur, et celles que tout le monde peut ouvrir.

use std::sync::Arc;
use std::sync::atomic::Ordering;

use anyhow::Result;
use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Form, Path, Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, patch};
use axum::{Json, Router};
use chrono::Utc;
use hmac::{Hmac, Mac};
use notes_core::Vault;
use serde::Deserialize;
use sha2::Sha256;
use tower_http::compression::CompressionLayer;

use crate::Server;
use crate::page::{self, Notice, POLICY, Refusal, Visitor};
use crate::shares::{Share, Shown, Wish, default_days};
use crate::web::authorized;

/// Une page ouverte avec un mot de passe le reste une demi-journée.
const OPEN: i64 = 12 * 3600;
const COOKIE: &str = "lecture";

pub fn router(server: &Arc<Server>) -> Router<Arc<Server>> {
    let app = Router::new()
        .route("/shares", get(list).post(create))
        .route("/shares/{note}", patch(change).delete(stop))
        .route_layer(middleware::from_fn_with_state(server.clone(), only_app));
    let public = Router::new()
        .route("/p/{token}", get(read).post(unlock))
        .route("/p/{token}/{file}", get(picture))
        .route(
            "/icon.svg",
            get(async || asset("image/svg+xml", include_bytes!("../assets/icon.svg"))),
        )
        .route(
            "/icon.png",
            get(async || asset("image/png", include_bytes!("../assets/icon.png"))),
        )
        .route(
            "/fonts/radio-canada-big.woff2",
            get(async || asset("font/woff2", include_bytes!("../assets/fonts/radio-canada-big.woff2"))),
        )
        .route(
            "/fonts/commit-mono.woff2",
            get(async || asset("font/woff2", include_bytes!("../assets/fonts/commit-mono.woff2"))),
        )
        .layer(CompressionLayer::new())
        .fallback(lost);
    app.merge(public).layer(DefaultBodyLimit::max(16 * 1024))
}

async fn only_app(State(server): State<Arc<Server>>, request: Request, next: Next) -> Response {
    if !authorized(&server, request.headers()) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

fn failed(error: &anyhow::Error) -> StatusCode {
    eprintln!("partage : {error:#}");
    StatusCode::INTERNAL_SERVER_ERROR
}

async fn list(State(server): State<Arc<Server>>) -> Result<Json<Vec<Share>>, StatusCode> {
    server.shares.list().map(Json).map_err(|error| failed(&error))
}

fn wish(body: &[u8]) -> Result<Wish, StatusCode> {
    let wish: Wish = serde_json::from_slice(body).map_err(|_| StatusCode::BAD_REQUEST)?;
    wish.check().map_err(|_| StatusCode::BAD_REQUEST)?;
    Ok(wish)
}

async fn hash(server: &Server, wish: &mut Wish) -> Result<Option<Option<String>>, StatusCode> {
    match wish.password.take() {
        Some(Some(password)) => {
            let hash = server.shares.hash(password).await;
            hash.map(|hash| Some(Some(hash))).map_err(|error| failed(&error))
        }
        kept => Ok(kept),
    }
}

/// Va chercher la note sur GitHub avant de donner le lien : il montre ce que l'app vient d'envoyer.
async fn create(State(server): State<Arc<Server>>, body: Bytes) -> Result<Json<Share>, StatusCode> {
    #[derive(Deserialize)]
    struct Wanted {
        note: String,
    }
    let Wanted { note } = serde_json::from_slice(&body).map_err(|_| StatusCode::BAD_REQUEST)?;
    Vault::note_path(&note).map_err(|_| StatusCode::BAD_REQUEST)?;
    let mut wish = wish(&body)?;
    let password = hash(&server, &mut wish).await?.flatten();
    let days = default_days(&wish);
    let work = server.clone();
    let shared = tokio::task::spawn_blocking(move || {
        let server = work;
        let mirror = server.mirror();
        match mirror.update() {
            // La boucle doit relire aussi : elle ne verra plus rien de nouveau.
            Ok(true) => {
                server.dirty.store(true, Ordering::Relaxed);
                server.wake.notify_one();
            }
            Ok(false) => {}
            Err(error) => {
                eprintln!("partage : {error:#}");
                // Pas de 502 : c'est ce que répond un proxy quand ce serveur est arrêté.
                return Err(StatusCode::FAILED_DEPENDENCY);
            }
        }
        let vault = mirror.vault().map_err(|error| failed(&error))?;
        let vault = vault.ok_or(StatusCode::CONFLICT)?;
        let here = vault.load(&note).is_ok_and(|note| note.meta.deleted.is_none());
        if !here {
            return Err(StatusCode::CONFLICT);
        }
        let share = server.shares.create(&note, days, password.as_deref());
        let share = share.map_err(|error| failed(&error))?;
        server.shares.refresh(&vault).map_err(|error| failed(&error))?;
        Ok(share)
    });
    let share = shared.await.map_err(|error| failed(&error.into()))??;
    server.announce();
    Ok(Json(share))
}

async fn change(
    State(server): State<Arc<Server>>,
    Path(note): Path<String>,
    body: Bytes,
) -> Result<Json<Share>, StatusCode> {
    let mut wish = wish(&body)?;
    let password = hash(&server, &mut wish).await?;
    let password = password.as_ref().map(Option::as_deref);
    let changed = server.shares.change(&note, wish.days, password);
    // 410 et non 404 : l'app distingue ainsi un partage arrêté d'un serveur trop ancien.
    let share = changed.map_err(|error| failed(&error))?.ok_or(StatusCode::GONE)?;
    server.shares.forget_tries(&share.token);
    server.announce();
    Ok(Json(share))
}

async fn stop(State(server): State<Arc<Server>>, Path(note): Path<String>) -> StatusCode {
    match server.shares.stop(&note) {
        Ok(()) => {
            server.announce();
            StatusCode::NO_CONTENT
        }
        Err(error) => failed(&error),
    }
}

enum Gate {
    Open(Arc<Shown>),
    /// Il manque le mot de passe, dont voici l'empreinte.
    Locked(String),
    Closed(Notice),
}

/// La seule porte vers une note partagée : la page et ses images passent par elle.
fn gate(server: &Server, token: &str, headers: &HeaderMap) -> Gate {
    let link = match server.shares.find(token) {
        Ok(Some(link)) => link,
        Ok(None) => return Gate::Closed(Notice::Missing),
        Err(error) => {
            failed(&error);
            return Gate::Closed(Notice::Starting);
        }
    };
    if link.expired {
        return Gate::Closed(Notice::Expired);
    }
    let shown = match server.shares.shown(&link.note) {
        Ok(Some(shown)) => shown,
        // À la corbeille, ou illisible.
        Ok(None) => return Gate::Closed(Notice::Missing),
        Err(_) => return Gate::Closed(Notice::Starting),
    };
    match link.password {
        Some(hash) if !has_pass(server, token, &hash, headers) => Gate::Locked(hash),
        _ => Gate::Open(shown),
    }
}

fn visitor(server: &Server, headers: &HeaderMap) -> Visitor {
    let mut visitor = Visitor::new(headers);
    visitor.presented = server.site.is_some();
    visitor
}

async fn read(State(server): State<Arc<Server>>, Path(token): Path<String>, headers: HeaderMap) -> Response {
    let visitor = visitor(&server, &headers);
    match gate(&server, &token, &headers) {
        Gate::Open(shown) => html(StatusCode::OK, page::note(&visitor, &shown.sheet)),
        Gate::Locked(_) => html(StatusCode::OK, page::password(&visitor, &token, None)),
        Gate::Closed(notice) => closed(&visitor, &notice),
    }
}

#[derive(Deserialize)]
struct Given {
    password: String,
}

async fn unlock(
    State(server): State<Arc<Server>>,
    Path(token): Path<String>,
    headers: HeaderMap,
    given: Result<Form<Given>, axum::extract::rejection::FormRejection>,
) -> Response {
    let visitor = visitor(&server, &headers);
    let hash = match gate(&server, &token, &headers) {
        Gate::Open(_) => return to_note(&token, None),
        Gate::Locked(hash) => hash,
        Gate::Closed(notice) => return closed(&visitor, &notice),
    };
    let refuse = |status, refusal| html(status, page::password(&visitor, &token, Some(&refusal)));
    let Ok(Form(Given { password })) = given else {
        return refuse(StatusCode::FORBIDDEN, Refusal::Wrong);
    };
    // Compté avant d'être vérifié : des essais envoyés ensemble ne passent pas entre les mailles.
    if !server.shares.may_try(&token) {
        return refuse(StatusCode::TOO_MANY_REQUESTS, Refusal::TooMany);
    }
    match server.shares.verify(password, hash.clone()).await {
        Ok(true) => {
            server.shares.forget_tries(&token);
            let until = Utc::now().timestamp() + OPEN;
            let pass = seal(&server, &token, &hash, until).finalize().into_bytes();
            let pass: String = pass.iter().map(|byte| format!("{byte:02x}")).collect();
            let secure = if visitor.secure { "; Secure" } else { "" };
            let cookie =
                format!("{COOKIE}={until}.{pass}; Path=/p/{token}; Max-Age={OPEN}; HttpOnly; SameSite=Lax{secure}");
            to_note(&token, Some(&cookie))
        }
        Ok(false) => refuse(StatusCode::FORBIDDEN, Refusal::Wrong),
        Err(error) => {
            failed(&error);
            closed(&visitor, &Notice::Starting)
        }
    }
}

/// 303 : recharger la note ne renvoie pas le mot de passe.
fn to_note(token: &str, cookie: Option<&str>) -> Response {
    let mut response = StatusCode::SEE_OTHER.into_response();
    let headers = response.headers_mut();
    if let Ok(address) = HeaderValue::from_str(&format!("/p/{token}")) {
        headers.insert(header::LOCATION, address);
    }
    if let Some(cookie) = cookie.and_then(|cookie| HeaderValue::from_str(cookie).ok()) {
        headers.insert(header::SET_COOKIE, cookie);
    }
    shy(response)
}

/// L'empreinte du mot de passe en fait partie : en changer ferme les pages déjà ouvertes.
fn seal(server: &Server, token: &str, hash: &str, until: i64) -> Hmac<Sha256> {
    let key = server.api_token.as_bytes();
    let mut seal = Hmac::<Sha256>::new_from_slice(key).expect("HMAC accepte toute longueur de clé");
    seal.update(format!("lecture|{token}|{hash}|{until}").as_bytes());
    seal
}

fn has_pass(server: &Server, token: &str, hash: &str, headers: &HeaderMap) -> bool {
    let cookies = headers.get_all(header::COOKIE).iter();
    let mut pairs = cookies
        .filter_map(|value| value.to_str().ok())
        .flat_map(|all| all.split(';'));
    pairs.any(|pair| {
        let pass = pair.trim().strip_prefix(COOKIE).and_then(|rest| rest.strip_prefix('='));
        let Some((until, pass)) = pass.and_then(|pass| pass.split_once('.')) else {
            return false;
        };
        let (Ok(until), Some(pass)) = (until.parse::<i64>(), crate::web::from_hex(pass)) else {
            return false;
        };
        until > Utc::now().timestamp() && seal(server, token, hash, until).verify_slice(&pass).is_ok()
    })
}

async fn picture(
    State(server): State<Arc<Server>>,
    Path((token, file)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let shown = match gate(&server, &token, &headers) {
        Gate::Open(shown) => shown,
        Gate::Locked(_) => return shy(StatusCode::FORBIDDEN.into_response()),
        Gate::Closed(notice) => return shy(status(&notice).into_response()),
    };
    // Le nom d'une image est l'empreinte de son contenu : il suffit à la reconnaître.
    let tag = format!("\"{file}\"");
    if shown.has(&file)
        && headers
            .get(header::IF_NONE_MATCH)
            .is_some_and(|known| known == tag.as_str())
    {
        return StatusCode::NOT_MODIFIED.into_response();
    }
    let read = tokio::task::spawn_blocking(move || shown.picture(&file)).await;
    let clean = match read.map_err(anyhow::Error::from).and_then(Option::transpose) {
        Ok(Some(clean)) => clean,
        Ok(None) => return shy(StatusCode::NOT_FOUND.into_response()),
        Err(error) => return shy(failed(&error).into_response()),
    };
    let mut response = shy(clean.bytes.into_response());
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(clean.kind));
    // Gardée par le navigateur, mais redemandée : un partage arrêté l'est aussi pour ses images.
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("private, no-cache"));
    // Ouvert seul, un SVG est une page : il n'exécute rien et ne va rien chercher.
    headers.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static("default-src 'none'; style-src 'unsafe-inline'; sandbox"),
    );
    headers.insert("cross-origin-resource-policy", HeaderValue::from_static("same-origin"));
    if let Ok(tag) = HeaderValue::from_str(&tag) {
        headers.insert(header::ETAG, tag);
    }
    response
}

fn asset(kind: &'static str, bytes: &'static [u8]) -> Response {
    let headers = [
        (header::CONTENT_TYPE, kind),
        (header::CACHE_CONTROL, "public, max-age=86400"),
    ];
    (headers, bytes).into_response()
}

/// Un lien abîmé en route mérite une explication ; le reste va à la page de présentation, s'il y en a une.
async fn lost(State(server): State<Arc<Server>>, request: Request) -> Response {
    if request.uri().path().starts_with("/p/") {
        return closed(&visitor(&server, request.headers()), &Notice::Missing);
    }
    match &server.site {
        Some(site) => site.serve(request).await,
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

fn status(notice: &Notice) -> StatusCode {
    match notice {
        Notice::Missing => StatusCode::NOT_FOUND,
        Notice::Expired => StatusCode::GONE,
        Notice::Starting => StatusCode::SERVICE_UNAVAILABLE,
    }
}

fn closed(visitor: &Visitor, notice: &Notice) -> Response {
    let mut response = html(status(notice), page::notice(visitor, notice));
    if matches!(notice, Notice::Starting) {
        response
            .headers_mut()
            .insert(header::RETRY_AFTER, HeaderValue::from_static("5"));
    }
    response
}

fn html(status: StatusCode, page: String) -> Response {
    let mut response = shy((status, axum::response::Html(page)).into_response());
    let headers = response.headers_mut();
    if let Ok(policy) = HeaderValue::from_str(&POLICY) {
        headers.insert(header::CONTENT_SECURITY_POLICY, policy);
    }
    headers.insert(header::VARY, HeaderValue::from_static("accept-language, cookie"));
    response
}

/// Ni cache, ni moteur de recherche, et l'adresse du lien ne suit pas vers les sites cités.
fn shy(mut response: Response) -> Response {
    let headers = response.headers_mut();
    for (name, value) in [
        // `no-transform` : sans lui, Cloudflare remplace les adresses e-mail par « [email protected] » et ajoute ses scripts.
        (header::CACHE_CONTROL, "private, no-store, no-transform"),
        (header::REFERRER_POLICY, "no-referrer"),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (
            header::HeaderName::from_static("x-robots-tag"),
            "noindex, nofollow, noarchive",
        ),
    ] {
        headers.insert(name, HeaderValue::from_static(value));
    }
    response
}
