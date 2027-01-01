//! Le partage par lien, de la demande de l'app à la page du destinataire, sur de vrais dépôts Git.

use std::collections::HashMap;
use std::path::Path;
use std::time::{Duration, Instant};

use notes_core::{Note, Vault, sync};
use notes_server::Server;
use notes_server::config::Config;
use reqwest::{Client, Method, RequestBuilder, Response, StatusCode};
use serde_json::{Value, json};
use tokio::net::TcpListener;
use tokio::task::AbortHandle;

const SECRET: &str = "0123456789abcdef0123456789abcdef";

struct World {
    dir: tempfile::TempDir,
    vault: Vault,
    url: String,
    task: AbortHandle,
    client: Client,
}

impl World {
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let path = |name: &str| dir.path().join(name).to_string_lossy().into_owned();
        let bare = std::process::Command::new("git")
            .args(["init", "--bare", "--quiet", "--initial-branch=main"])
            .arg(path("depot"))
            .status();
        assert!(bare.unwrap().success());
        let vault = Vault::init(&dir.path().join("coffre"), Some(&path("depot"))).unwrap();
        let (url, task) = start(dir.path()).await;
        let client = Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap();
        World {
            dir,
            vault,
            url,
            task,
            client,
        }
    }

    fn write(&self, title: &str, body: &str) -> Note {
        let mut note = Note::new(title, body);
        note.meta.notebook = Some("carnet-secret".into());
        note.meta.tags = vec!["tag-secret".into()];
        self.vault.save(&note).unwrap();
        sync(&self.vault).unwrap();
        note
    }

    fn edit(&self, id: &str, body: &str) {
        let edit = |note: &mut Note| {
            note.body = format!("\n{body}\n");
            Ok(())
        };
        self.vault.update(id, edit).unwrap();
        sync(&self.vault).unwrap();
    }

    fn api(&self, method: Method, path: &str) -> RequestBuilder {
        let request = self.client.request(method, format!("{}{path}", self.url));
        request.bearer_auth(SECRET)
    }

    async fn share(&self, wish: Value) -> Value {
        let reply = self.api(Method::POST, "/shares").body(wish.to_string()).send().await;
        let reply = reply.unwrap();
        assert_eq!(reply.status(), StatusCode::OK);
        reply.json().await.unwrap()
    }

    async fn change(&self, note: &str, wish: Value) -> Response {
        let request = self.api(Method::PATCH, &format!("/shares/{note}"));
        request.body(wish.to_string()).send().await.unwrap()
    }

    async fn stop(&self, note: &str) {
        let reply = self.api(Method::DELETE, &format!("/shares/{note}")).send().await;
        assert_eq!(reply.unwrap().status(), StatusCode::NO_CONTENT);
    }

    /// Comme un navigateur vierge : sans jeton ni cookie.
    async fn open(&self, path: &str) -> (StatusCode, String) {
        let reply = self.client.get(format!("{}{path}", self.url)).send().await.unwrap();
        (reply.status(), reply.text().await.unwrap())
    }

    async fn give(&self, token: &str, password: &str) -> Response {
        let request = self.client.post(format!("{}/p/{token}", self.url));
        request.form(&[("password", password)]).send().await.unwrap()
    }

    /// Le serveur relit le dépôt à son rythme.
    async fn until(&self, path: &str, what: &str, test: impl Fn(StatusCode, &str) -> bool) {
        let start = Instant::now();
        loop {
            let (status, page) = self.open(path).await;
            if test(status, &page) {
                return;
            }
            assert!(
                start.elapsed() < Duration::from_secs(60),
                "toujours pas : {what}\n{status} {page}"
            );
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    }
}

async fn start(dir: &Path) -> (String, AbortHandle) {
    let path = |name: &str| dir.join(name).to_string_lossy().into_owned();
    let env: HashMap<String, String> = [
        ("NOTES_REPO", path("depot")),
        ("NOTES_DATA", path("data")),
        ("NOTES_API_TOKEN", SECRET.into()),
        ("GITHUB_WEBHOOK_SECRET", SECRET.into()),
        ("POLL_SECONDS", "5".into()),
    ]
    .into_iter()
    .map(|(name, value)| (name.to_owned(), value))
    .collect();
    let server = Server::new(Config::new(&env).unwrap()).unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let task = tokio::spawn(async { server.run(listener).await.unwrap() }).abort_handle();
    (url, task)
}

/// Une image de 40 × 30, avec un commentaire.
fn png() -> Vec<u8> {
    let mut png = b"\x89PNG\r\n\x1a\n".to_vec();
    for (name, content) in [
        (b"IHDR", &b"\0\0\0\x28\0\0\0\x1e\x08\x06\0\0\0"[..]),
        (b"tEXt", b"lieu-secret"),
        (b"IDAT", b"pixels"),
        (b"IEND", b""),
    ] {
        png.extend((content.len() as u32).to_be_bytes());
        png.extend(name);
        png.extend(content);
        png.extend(b"crc.");
    }
    png
}

#[tokio::test(flavor = "multi_thread")]
async fn du_partage_a_l_arret() {
    let world = World::new().await;
    let shown = world.vault.add_asset(&png(), "png").unwrap();
    let hidden = world.vault.add_asset(b"\x89PNG\r\n\x1a\nautre", "png").unwrap();
    let other = world.write("Autre note", &format!("Rien à voir. ![x]({hidden})"));
    let body = format!(
        "Bonjour **toi** & <script>alert(1)</script>\n\n- [ ] Payer due:2027-03-02 remind:-1d p:1\n\n\
         [Autre note](../2027/{}.md)\n\n![Plan]({shown})",
        other.meta.id
    );
    let note = world.write("Été à l'île d'Yeu", &body);
    let id = &note.meta.id;

    // L'app demande un lien : il marche dès la réponse, pour n'importe qui.
    let share = world.share(json!({ "note": id })).await;
    let token = share["token"].as_str().unwrap();
    assert!(token.len() == 32 && share["protected"] == false && share["note"] == id.as_str());
    let path = format!("/p/{token}");
    let (status, page) = world.open(&path).await;
    assert_eq!(status, StatusCode::OK);
    for part in [
        "<h1 lang=\"\" dir=\"auto\">Été à l&#39;île d&#39;Yeu</h1>",
        "<strong>toi</strong> &amp; &lt;script&gt;alert(1)&lt;/script&gt;",
        "class=\"chip p1\"",
        "<meta property=\"og:title\" content=\"Été à l&#39;île d&#39;Yeu\">",
        "width=\"40\" height=\"30\"",
    ] {
        assert!(page.contains(part), "{part}\n{page}");
    }
    // Rien de ce qui ne regarde que l'auteur, ni son autre note.
    for part in [id, &other.meta.id, "secret", "remind", "<script", "Rien à voir"] {
        assert!(!page.contains(part), "{part}\n{page}");
    }

    // L'image de la note, nettoyée ; celle d'une autre note, jamais.
    let file = |address: &str| address.rsplit('/').next().unwrap().to_owned();
    assert!(page.contains(&format!("src=\"{path}/{}\"", file(&shown))));
    let request = || world.client.get(format!("{}{path}/{}", world.url, file(&shown)));
    let picture = request().send().await.unwrap();
    assert_eq!(picture.headers()["content-type"], "image/png");
    assert!(
        picture.headers()["content-security-policy"]
            .to_str()
            .unwrap()
            .contains("sandbox")
    );
    let tag = picture.headers()["etag"].clone();
    let bytes = picture.bytes().await.unwrap();
    assert!(bytes.ends_with(b"IENDcrc.") && !bytes.windows(6).any(|part| part == b"secret"));
    let known = request().header("if-none-match", &tag).send().await.unwrap();
    assert_eq!(known.status(), StatusCode::NOT_MODIFIED);
    for wrong in [
        file(&hidden),
        "..%2f..%2fmeta%2fvault.yml".into(),
        "%2e%2e".into(),
        file(&shown).to_uppercase(),
    ] {
        let (status, _) = world.open(&format!("{path}/{wrong}")).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{wrong}");
    }

    // Un double clic rend le même lien.
    let (one, two) = tokio::join!(
        world.share(json!({ "note": id, "days": 7 })),
        world.share(json!({ "note": id, "days": 7 }))
    );
    assert!(one["token"] == token && two["token"] == token);

    // Une modification envoyée par l'app arrive sur la page.
    world.edit(id, "Nouveau texte");
    world
        .until(&path, "la modification", |_, page| page.contains("Nouveau texte"))
        .await;
    world.edit(id, "");
    world
        .until(&path, "la note vide", |_, page| {
            page.contains("vide pour l&#39;instant") || page.contains("vide pour l'instant")
        })
        .await;

    // À la corbeille, elle ne se lit plus ; restaurée, le même lien remarche.
    world.vault.trash_note(id).unwrap();
    sync(&world.vault).unwrap();
    world
        .until(&path, "la corbeille", |status, _| status == StatusCode::NOT_FOUND)
        .await;
    let refused = world
        .api(Method::POST, "/shares")
        .body(json!({ "note": id }).to_string())
        .send()
        .await;
    assert_eq!(refused.unwrap().status(), StatusCode::CONFLICT);
    world.vault.restore_notes(std::slice::from_ref(id)).unwrap();
    sync(&world.vault).unwrap();
    world
        .until(&path, "la note restaurée", |status, _| status == StatusCode::OK)
        .await;

    // Arrêté, le lien ne se distingue plus d'un lien inventé, et l'arrêter deux fois ne gêne pas.
    world.stop(id).await;
    world.stop(id).await;
    let gone = world.open(&path).await;
    assert_eq!(gone.0, StatusCode::NOT_FOUND);
    assert_eq!(gone, world.open("/p/00000000000000000000000000000000").await);
    assert_eq!(
        world.open(&format!("{path}/{}", file(&shown))).await.0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(world.change(id, json!({ "days": 1 })).await.status(), StatusCode::GONE);
    assert_ne!(world.share(json!({ "note": id })).await["token"], token);
}

#[tokio::test(flavor = "multi_thread")]
async fn avec_un_mot_de_passe() {
    let world = World::new().await;
    let picture = world.vault.add_asset(&png(), "png").unwrap();
    let note = world.write("Titre confidentiel", &format!("Texte confidentiel ![x]({picture})"));
    let id = &note.meta.id;
    let share = world.share(json!({ "note": id, "password": "ouvre-toi é" })).await;
    assert!(share["protected"] == true && !share.to_string().contains("argon2"));
    let token = share["token"].as_str().unwrap();
    let path = format!("/p/{token}");
    let image = format!("{path}/{}", picture.rsplit('/').next().unwrap());

    // Sans le mot de passe : ni le texte, ni le titre, ni l'image, pas même dans l'aperçu.
    let (status, page) = world.open(&path).await;
    assert!(status == StatusCode::OK && page.contains("type=\"password\""));
    assert!(!page.contains("onfidentiel") && !page.contains(&image), "{page}");
    assert_eq!(world.open(&image).await.0, StatusCode::FORBIDDEN);

    let wrong = world.give(token, "ouvre-toi").await;
    assert_eq!(wrong.status(), StatusCode::FORBIDDEN);
    let page = wrong.text().await.unwrap();
    assert!(page.contains("aria-invalid") && !page.contains("onfidentiel") && !page.contains("ouvre-toi"));

    let right = world.give(token, "ouvre-toi é").await;
    assert_eq!(right.status(), StatusCode::SEE_OTHER);
    assert_eq!(right.headers()["location"], path.as_str());
    let cookie = right.headers()["set-cookie"].to_str().unwrap().to_owned();
    for part in ["HttpOnly", "SameSite=Lax", &format!("Path={path};")] {
        assert!(cookie.contains(part), "{cookie}");
    }
    let pass = cookie.split(';').next().unwrap().to_owned();
    let with = async |pass: &str, path: &str| {
        let request = world.client.get(format!("{}{path}", world.url));
        let reply = request
            .header("cookie", format!("autre=1; {pass}"))
            .send()
            .await
            .unwrap();
        (reply.status(), reply.bytes().await.unwrap())
    };
    assert!(String::from_utf8_lossy(&with(&pass, &path).await.1).contains("Texte confidentiel"));
    assert_eq!(with(&pass, &image).await.0, StatusCode::OK);

    // Un laissez-passer retouché, ou celui d'un autre lien, n'ouvre rien.
    let (until, seal) = pass.split_once('=').unwrap().1.split_once('.').unwrap();
    let longer = format!("lecture={}.{seal}", until.parse::<i64>().unwrap() + 1);
    for forged in [
        longer.as_str(),
        &pass[..pass.len() - 1],
        "lecture=",
        "lecture=9999999999.",
        "lecture=x.y",
    ] {
        assert_eq!(with(forged, &image).await.0, StatusCode::FORBIDDEN, "{forged}");
    }
    let other = world.write("Autre", "Autre confidentiel");
    let second = world
        .share(json!({ "note": other.meta.id, "password": "ouvre-toi é" }))
        .await;
    let second = format!("/p/{}", second["token"].as_str().unwrap());
    assert!(!String::from_utf8_lossy(&with(&pass, &second).await.1).contains("onfidentiel"));

    // Changer le mot de passe ferme les pages ouvertes.
    assert_eq!(
        world.change(id, json!({ "password": "un autre mot" })).await.status(),
        StatusCode::OK
    );
    assert_eq!(with(&pass, &image).await.0, StatusCode::FORBIDDEN);

    // Dix essais, même envoyés ensemble, puis plus rien, pas même le bon.
    let tries = futures_util::future::join_all((0..14).map(|_| world.give(token, "au hasard"))).await;
    let blocked = tries
        .iter()
        .filter(|reply| reply.status() == StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(blocked.count(), 4);
    assert_eq!(
        world.give(token, "un autre mot").await.status(),
        StatusCode::TOO_MANY_REQUESTS
    );

    // Le mot de passe enlevé, le lien s'ouvre de nouveau à tous.
    let open = world.change(id, json!({ "password": null })).await;
    assert_eq!(open.json::<Value>().await.unwrap()["protected"], false);
    assert!(world.open(&path).await.1.contains("Texte confidentiel"));
}

#[tokio::test(flavor = "multi_thread")]
async fn droits_echeance_et_redemarrage() {
    let world = World::new().await;
    let note = world.write("Note", "Du texte");
    let id = &note.meta.id;

    // Sans le bon jeton, rien ne se crée, ne se lit, ne se change ni ne s'arrête.
    for (method, path) in [
        (Method::GET, "/shares".to_owned()),
        (Method::POST, "/shares".to_owned()),
        (Method::PATCH, format!("/shares/{id}")),
        (Method::DELETE, format!("/shares/{id}")),
    ] {
        for token in [None, Some("faux")] {
            let mut request = world.client.request(method.clone(), format!("{}{path}", world.url));
            if let Some(token) = token {
                request = request.bearer_auth(token);
            }
            let reply = request.body(json!({ "note": id }).to_string()).send().await.unwrap();
            assert_eq!(reply.status(), StatusCode::UNAUTHORIZED, "{method} {path}");
            assert!(reply.bytes().await.unwrap().is_empty());
        }
    }
    for (wrong, status) in [
        (json!({ "note": "../../etc/passwd" }), StatusCode::BAD_REQUEST),
        (json!({ "note": id, "days": 0 }), StatusCode::BAD_REQUEST),
        (json!({ "note": id, "password": "court" }), StatusCode::BAD_REQUEST),
        (json!({}), StatusCode::BAD_REQUEST),
        // Pas encore arrivée sur GitHub.
        (json!({ "note": Note::new("x", "x").meta.id }), StatusCode::CONFLICT),
    ] {
        let reply = world.api(Method::POST, "/shares").body(wrong.to_string()).send().await;
        assert_eq!(reply.unwrap().status(), status, "{wrong}");
    }

    let share = world.share(json!({ "note": id, "days": 1 })).await;
    let path = format!("/p/{}", share["token"].as_str().unwrap());
    let in_a_day = chrono::Utc::now().timestamp() + 86_400;
    assert!((share["expires"].as_i64().unwrap() - in_a_day).abs() < 60);
    let list = world.api(Method::GET, "/shares").send().await.unwrap();
    assert_eq!(list.headers()["cache-control"], "no-store");
    assert_eq!(list.json::<Value>().await.unwrap(), json!([share]));

    // La page ne se garde pas, ne se référence pas, n'exécute rien et ne se met pas dans un cadre.
    let reply = world
        .client
        .get(format!("{}{path}", world.url))
        .header("accept-encoding", "gzip")
        .send()
        .await
        .unwrap();
    let header = |name: &str| reply.headers()[name].to_str().unwrap().to_owned();
    assert_eq!(header("cache-control"), "private, no-store, no-transform");
    assert_eq!(header("referrer-policy"), "no-referrer");
    assert_eq!(header("content-encoding"), "gzip");
    assert!(header("x-robots-tag").contains("noindex"));
    let policy = header("content-security-policy");
    assert!(
        policy.contains("default-src 'none'")
            && policy.contains("frame-ancestors 'none'")
            && !policy.contains("script")
    );

    // Un lien abîmé s'explique, dans la langue de celui qui lit.
    for wrong in [
        &path[..path.len() - 1],
        &format!("{path}/"),
        "/p/",
        "/p/a/b/c",
        "/p/%00",
        "/p/%F0%9F%98%80",
        "/p/' OR 1=1",
    ] {
        let (status, page) = world.open(wrong).await;
        assert!(
            status == StatusCode::NOT_FOUND && page.contains("aucune note"),
            "{wrong} {status} {page}"
        );
    }
    let english = world
        .client
        .get(format!("{}/p/x", world.url))
        .header("accept-language", "en-GB,en;q=0.9");
    assert!(
        english
            .send()
            .await
            .unwrap()
            .text()
            .await
            .unwrap()
            .contains("leads to no note")
    );

    // Expiré : dit pourquoi, sans rien montrer. Prolongé, le même lien remarche.
    let expire = || {
        let db = rusqlite::Connection::open(world.dir.path().join("data/shares.db")).unwrap();
        db.execute("UPDATE shares SET expires = 1", []).unwrap();
    };
    expire();
    let (status, page) = world.open(&path).await;
    assert!(
        status == StatusCode::GONE && page.contains("expiré") && !page.contains("Du texte"),
        "{page}"
    );
    assert_eq!(world.change(id, json!({ "days": null })).await.status(), StatusCode::OK);
    assert!(world.open(&path).await.1.contains("Du texte"));

    // Un redémarrage garde les liens, même si GitHub ne répond plus.
    world.task.abort();
    std::fs::rename(world.dir.path().join("depot"), world.dir.path().join("ailleurs")).unwrap();
    let (url, task) = start(world.dir.path()).await;
    let world = World { url, task, ..world };
    world
        .until(&path, "la note après un redémarrage", |status, _| {
            status == StatusCode::OK
        })
        .await;
    let reply = world
        .api(Method::POST, "/shares")
        .body(json!({ "note": id }).to_string())
        .send()
        .await;
    assert_eq!(reply.unwrap().status(), StatusCode::FAILED_DEPENDENCY);
    world.task.abort();
}
