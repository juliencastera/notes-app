//! Les adresses du serveur : le webhook de GitHub, le fil des nouveautés pour les PC, la sonde de santé. Celles du partage
//! sont dans `links`.

use std::convert::Infallible;
use std::sync::Arc;
use std::time::Duration;

use axum::Router;
use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use futures_util::{Stream, StreamExt};
use hmac::{Hmac, Mac};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tokio_stream::wrappers::BroadcastStream;

use crate::{Server, links};

pub fn router(server: Arc<Server>) -> Router {
    Router::new()
        .route("/webhook/github", post(webhook))
        .route("/events", get(events))
        .route("/health", get(health))
        .layer(DefaultBodyLimit::max(5 * 1024 * 1024))
        .merge(links::router(&server))
        .with_state(server)
}

async fn webhook(State(server): State<Arc<Server>>, headers: HeaderMap, body: Bytes) -> StatusCode {
    #[derive(Deserialize)]
    struct Payload {
        repository: Repository,
    }
    #[derive(Deserialize)]
    struct Repository {
        full_name: String,
    }

    let signature = headers.get("x-hub-signature-256").and_then(|value| value.to_str().ok());
    if !signature.is_some_and(|signature| signed(&server.webhook_secret, signature, &body)) {
        return StatusCode::UNAUTHORIZED;
    }
    let Ok(Payload { repository }) = serde_json::from_slice(&body) else {
        return StatusCode::BAD_REQUEST;
    };
    if repository.full_name.to_lowercase() != server.repository {
        return StatusCode::NOT_FOUND;
    }
    // GitHub envoie un « ping » à la création du webhook : la réponse suffit.
    if headers.get("x-github-event").is_some_and(|event| event == "push") {
        server.wake.notify_one();
        server.announce();
    }
    StatusCode::ACCEPTED
}

fn signed(secret: &str, signature: &str, body: &[u8]) -> bool {
    let bytes = signature.strip_prefix("sha256=").and_then(from_hex);
    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).expect("HMAC accepte toute longueur de clé");
    mac.update(body);
    // Comparaison en temps constant.
    bytes.is_some_and(|bytes| mac.verify_slice(&bytes).is_ok())
}

/// Les 32 octets d'une signature.
pub(crate) fn from_hex(hex: &str) -> Option<Vec<u8>> {
    let digits = hex.len() == 64 && hex.bytes().all(|byte| byte.is_ascii_hexdigit());
    digits.then_some(())?;
    (0..32)
        .map(|i| u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).ok())
        .collect()
}

/// Le jeton du serveur est-il présenté ?
pub(crate) fn authorized(server: &Server, headers: &HeaderMap) -> bool {
    let given = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "));
    // Comparer les empreintes : le temps de réponse n'apprend rien sur le jeton.
    given.is_some_and(|given| Sha256::digest(given) == Sha256::digest(&server.api_token))
}

/// Dit seulement qu'il y a du nouveau, jamais quoi.
async fn events(State(server): State<Arc<Server>>, headers: HeaderMap) -> Response {
    if !authorized(&server, &headers) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let alive = KeepAlive::new().interval(Duration::from_secs(25));
    // Nginx garderait sinon les événements dans son tampon.
    ([("x-accel-buffering", "no")], Sse::new(news(&server)).keep_alive(alive)).into_response()
}

fn news(server: &Server) -> impl Stream<Item = Result<Event, Infallible>> + use<> {
    let changes = BroadcastStream::new(server.news.subscribe())
        // Même en retard sur plusieurs nouvelles, une seule synchro les rattrape.
        .map(|_| Ok(Event::default().event("changed").data("ok")));
    // Un premier envoi immédiat confirme au PC qu'il est bien connecté.
    futures_util::stream::iter([Ok(Event::default().event("ready").data("ok"))]).chain(changes)
}

async fn health(State(server): State<Arc<Server>>) -> Response {
    let status = if server.alive() {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    (status, if server.alive() { "ok" } else { "bloqué" }).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signature_de_github() {
        // Exemple de la documentation de GitHub.
        let signature = "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17";
        assert!(signed("It's a Secret to Everybody", signature, b"Hello, World!"));
        assert!(!signed("It's a Secret to Everybody", signature, b"Hello, World?"));
        assert!(!signed("autre", signature, b"Hello, World!"));
        for wrong in [
            "",
            "sha256=",
            "sha256=zz",
            &signature[7..],
            &format!("sha256={}", "é".repeat(32)),
        ] {
            assert!(
                !signed("It's a Secret to Everybody", wrong, b"Hello, World!"),
                "{wrong}"
            );
        }
    }
}
