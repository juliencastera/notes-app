//! La page de présentation, à côté des adresses du serveur.

use std::collections::HashMap;
use std::fs;

use notes_server::Server;
use notes_server::config::Config;
use reqwest::{Client, StatusCode};
use tokio::net::TcpListener;

const SECRET: &str = "0123456789abcdef0123456789abcdef";

async fn start(site: bool) -> (String, tempfile::TempDir) {
    let dir = tempfile::tempdir().unwrap();
    let path = |name: &str| dir.path().join(name).to_string_lossy().into_owned();
    fs::create_dir_all(dir.path().join("site/assets")).unwrap();
    for (name, text) in [
        ("index.html", "<h1>Notes</h1>"),
        ("index.html.br", "br"),
        ("404.html", "<h1>Perdu</h1>"),
        ("assets/a.1234.js", "1"),
        ("icon.svg", "celle du site"),
    ] {
        fs::write(dir.path().join("site").join(name), text).unwrap();
    }
    let mut env: HashMap<String, String> = [
        ("NOTES_REPO", path("depot")),
        ("NOTES_DATA", path("data")),
        ("NOTES_API_TOKEN", SECRET.into()),
        ("GITHUB_WEBHOOK_SECRET", SECRET.into()),
    ]
    .map(|(name, value)| (name.to_owned(), value))
    .into();
    if site {
        env.insert("NOTES_SITE".into(), path("site"));
    }
    let server = Server::new(Config::new(&env).unwrap()).unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async { server.run(listener).await.unwrap() });
    (url, dir)
}

#[tokio::test]
async fn la_page_vit_a_cote_du_serveur() {
    let (url, _dir) = start(true).await;
    let client = Client::new();
    let get = async |path: &str| client.get(format!("{url}{path}")).send().await.unwrap();

    let page = get("/").await;
    assert_eq!(page.status(), StatusCode::OK);
    let header = |name: &str| page.headers()[name].to_str().unwrap().to_owned();
    assert!(header("content-type").starts_with("text/html"));
    assert!(header("cache-control").contains("no-transform"));
    assert!(header("content-security-policy").contains("script-src 'self';"));
    assert_eq!(page.text().await.unwrap(), "<h1>Notes</h1>");

    let small = client.get(&url).header("accept-encoding", "gzip, br").send();
    assert_eq!(small.await.unwrap().headers()["content-encoding"], "br");
    let named = get("/assets/a.1234.js").await;
    assert!(named.headers()["cache-control"].to_str().unwrap().contains("immutable"));

    // Les adresses du serveur passent devant, et rien ne sort du dossier.
    assert_ne!(get("/icon.svg").await.text().await.unwrap(), "celle du site");
    assert_eq!(get("/shares").await.status(), StatusCode::UNAUTHORIZED);
    assert_eq!(get("/events").await.status(), StatusCode::UNAUTHORIZED);
    let share = get("/p/inconnu").await;
    assert_eq!(share.status(), StatusCode::NOT_FOUND);
    // « Découvrir Notes » mène alors à la page de présentation.
    assert!(share.text().await.unwrap().contains("<a href=\"/\""));
    for missing in [
        "/assets/b.js",
        "/%2e%2e/data/shares.db",
        "/..%2fdata/shares.db",
        "/absent",
    ] {
        let reply = get(missing).await;
        assert_eq!(reply.status(), StatusCode::NOT_FOUND, "{missing}");
        assert!(!reply.headers()["cache-control"].to_str().unwrap().contains("immutable"));
        assert!(reply.headers().contains_key("content-security-policy"));
        assert_eq!(reply.text().await.unwrap(), "<h1>Perdu</h1>", "{missing}");
    }
}

#[tokio::test]
async fn sans_reglage_pas_de_page() {
    let (url, _dir) = start(false).await;
    let share = reqwest::get(format!("{url}/p/inconnu")).await.unwrap();
    assert!(share.text().await.unwrap().contains("<a href=\"https://github.com/"));
    for path in ["/", "/index.html", "/assets/a.1234.js"] {
        let reply = reqwest::get(format!("{url}{path}")).await.unwrap();
        assert_eq!(reply.status(), StatusCode::NOT_FOUND, "{path}");
    }
}
