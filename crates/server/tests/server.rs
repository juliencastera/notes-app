//! Le serveur entier, devant de vrais dépôts Git et de faux Telegram et Google.

use std::collections::HashMap;
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::extract::{Path as Segments, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::routing::{any, post};
use axum::{Json, Router};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use chrono::{Local, TimeDelta};
use hmac::{Hmac, Mac};
use notes_core::{Note, Vault, sync};
use notes_server::Server;
use notes_server::config::Config;
use serde_json::{Value, json};
use sha2::Sha256;
use tokio::net::TcpListener;
use tokio::task::AbortHandle;

const SECRET: &str = "0123456789abcdef0123456789abcdef";

/// Ce que Telegram et Google ont reçu.
#[derive(Default)]
struct World {
    messages: Mutex<Vec<(String, String)>>,
    /// Boutons du dernier message, dans l'ordre.
    buttons: Mutex<Vec<String>>,
    /// Appuis que Telegram n'a pas encore donnés.
    clicks: Mutex<Vec<Value>>,
    /// Réponses aux appuis, puis messages réécrits.
    answers: Mutex<Vec<Value>>,
    edits: Mutex<Vec<Value>>,
    /// Refus à opposer aux prochains envois.
    refusals: Mutex<u32>,
    events: Mutex<HashMap<String, Value>>,
}

impl World {
    fn messages(&self) -> Vec<(String, String)> {
        self.messages.lock().unwrap().clone()
    }
    /// Appuie sur un bouton du dernier message, et attend le message réécrit.
    async fn press(&self, chat: i64, data: &str) -> Value {
        let before = self.edits.lock().unwrap().len();
        self.click(chat, data);
        until("le message réécrit", || self.edits.lock().unwrap().len() > before).await;
        self.edits.lock().unwrap().last().unwrap().clone()
    }
    fn click(&self, chat: i64, data: &str) {
        static NEXT: AtomicI64 = AtomicI64::new(7);
        self.clicks.lock().unwrap().push(json!({
            "update_id": NEXT.fetch_add(1, Ordering::Relaxed),
            "callback_query": { "id": "q", "data": data, "message": { "message_id": 5, "chat": { "id": chat } } },
        }));
    }
    fn titles(&self) -> Vec<String> {
        let events = self.events.lock().unwrap();
        let mut titles: Vec<_> = events
            .values()
            .map(|e| e["summary"].as_str().unwrap().to_owned())
            .collect();
        titles.sort();
        titles
    }
}

async fn telegram(State(world): State<Arc<World>>, Json(body): Json<Value>) -> (StatusCode, Json<Value>) {
    let mut refusals = world.refusals.lock().unwrap();
    if *refusals > 0 {
        *refusals -= 1;
        let reply = json!({ "ok": false, "description": "Too Many Requests", "parameters": { "retry_after": 1 } });
        return (StatusCode::TOO_MANY_REQUESTS, Json(reply));
    }
    if body["chat_id"] == "33" {
        let reply = json!({ "ok": false, "description": "Bad Request: chat not found" });
        return (StatusCode::BAD_REQUEST, Json(reply));
    }
    let text = |name: &str| body[name].as_str().unwrap().to_owned();
    world.messages.lock().unwrap().push((text("chat_id"), text("text")));
    let row = body["reply_markup"]["inline_keyboard"][0].as_array();
    *world.buttons.lock().unwrap() = row
        .into_iter()
        .flatten()
        .map(|button| button["callback_data"].as_str().unwrap().to_owned())
        .collect();
    (StatusCode::OK, Json(json!({ "ok": true })))
}

/// Même refus que pour un message.
async fn reached(Json(body): Json<Value>) -> (StatusCode, Json<Value>) {
    assert_eq!(body["action"], "typing");
    if body["chat_id"] == "33" {
        let reply = json!({ "ok": false, "description": "Bad Request: chat not found" });
        return (StatusCode::BAD_REQUEST, Json(reply));
    }
    (StatusCode::OK, Json(json!({ "ok": true, "result": true })))
}

async fn updates(State(world): State<Arc<World>>, Json(body): Json<Value>) -> Json<Value> {
    assert_eq!(body["allowed_updates"], json!(["callback_query"]));
    let offset = body["offset"].as_i64().unwrap();
    let start = Instant::now();
    loop {
        {
            let mut clicks = world.clicks.lock().unwrap();
            clicks.retain(|click| click["update_id"].as_i64().unwrap() >= offset);
            if !clicks.is_empty() || start.elapsed() > Duration::from_secs(1) {
                return Json(json!({ "ok": true, "result": *clicks }));
            }
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

async fn answered(State(world): State<Arc<World>>, Json(body): Json<Value>) -> Json<Value> {
    world.answers.lock().unwrap().push(body);
    Json(json!({ "ok": true, "result": true }))
}

async fn edited(State(world): State<Arc<World>>, Json(body): Json<Value>) -> Json<Value> {
    world.edits.lock().unwrap().push(body);
    Json(json!({ "ok": true, "result": {} }))
}

async fn token(body: String) -> Json<Value> {
    assert!(body.contains("jwt-bearer") && body.contains("assertion=ey"), "{body}");
    Json(json!({ "access_token": "jeton", "expires_in": 3600 }))
}

async fn google(
    State(world): State<Arc<World>>,
    Segments(path): Segments<String>,
    method: Method,
    headers: HeaderMap,
    body: String,
) -> (StatusCode, Json<Value>) {
    assert_eq!(headers["authorization"], "Bearer jeton");
    let mut events = world.events.lock().unwrap();
    let id = path
        .strip_prefix("boulot@groupe/events")
        .expect(&path)
        .trim_start_matches('/');
    let status = match method {
        Method::GET => StatusCode::OK,
        Method::POST | Method::PUT => {
            let event: Value = serde_json::from_str(&body).unwrap();
            let known = event["id"].as_str().unwrap().to_owned();
            if method == Method::POST && events.contains_key(&known) {
                StatusCode::CONFLICT
            } else {
                events.insert(known, event);
                StatusCode::OK
            }
        }
        Method::DELETE if events.remove(id).is_some() => StatusCode::NO_CONTENT,
        _ => StatusCode::GONE,
    };
    (status, Json(json!({ "accessRole": "writer" })))
}

async fn listen(router: Router) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async { axum::serve(listener, router).await.unwrap() });
    url
}

fn google_key(url: &str) -> String {
    use aws_lc_rs::encoding::AsDer;
    use aws_lc_rs::rsa::{KeyPair, KeySize};
    let key = KeyPair::generate(KeySize::Rsa2048).unwrap();
    let der: aws_lc_rs::encoding::Pkcs8V1Der = key.as_der().unwrap();
    let lines: Vec<String> = STANDARD
        .encode(der.as_ref())
        .as_bytes()
        .chunks(64)
        .map(|line| String::from_utf8_lossy(line).into_owned())
        .collect();
    let label = "PRIVATE KEY";
    let pem = format!("-----BEGIN {label}-----\n{}\n-----END {label}-----\n", lines.join("\n"));
    json!({ "client_email": "s@x", "private_key": pem, "token_uri": format!("{url}/token") }).to_string()
}

/// Un PC et le dépôt GitHub de ses notes.
fn computer(dir: &Path) -> Vault {
    let remote = dir.join("moi").join("notes");
    let status = Command::new("git")
        .args(["init", "--quiet", "--bare", "-b", "main"])
        .arg(&remote)
        .status()
        .unwrap();
    assert!(status.success());
    let vault = Vault::init(&dir.join("pc"), remote.to_str()).unwrap();
    vault.save_profile(None, "Pro", "violet").unwrap();
    vault
}

fn write(vault: &Vault, profile: Option<&str>, title: &str, body: &str) -> Note {
    let mut note = Note::new(title, &format!("\n{body}\n"));
    note.meta.profile = profile.map(str::to_owned);
    vault.save(&note).unwrap();
    note
}

struct Running {
    url: String,
    task: AbortHandle,
}

async fn start(env: &HashMap<String, String>) -> Running {
    let server = Server::new(Config::new(env).unwrap()).unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let task = tokio::spawn(async { server.run(listener).await.unwrap() }).abort_handle();
    Running { url, task }
}

async fn until(what: &str, test: impl Fn() -> bool) {
    let start = Instant::now();
    while !test() {
        assert!(start.elapsed() < Duration::from_secs(20), "toujours pas : {what}");
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}

async fn push(url: &str, repository: &str, secret: &str) -> StatusCode {
    let body = json!({ "repository": { "full_name": repository } }).to_string();
    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).unwrap();
    mac.update(body.as_bytes());
    let hex: String = mac
        .finalize()
        .into_bytes()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    reqwest::Client::new()
        .post(format!("{url}/webhook/github"))
        .header("x-hub-signature-256", format!("sha256={hex}"))
        .header("x-github-event", "push")
        .body(body)
        .send()
        .await
        .unwrap()
        .status()
}

#[tokio::test(flavor = "multi_thread")]
async fn du_todo_au_rappel() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::create_dir(dir.path().join("moi")).unwrap();
    let vault = computer(dir.path());
    let world = Arc::new(World::default());
    let url = listen(
        Router::new()
            .route("/botJETON/sendMessage", post(telegram))
            .route("/botJETON/sendChatAction", post(reached))
            .route("/botJETON/getUpdates", post(updates))
            .route("/botJETON/answerCallbackQuery", post(answered))
            .route("/botJETON/editMessageText", post(edited))
            .route("/token", post(token))
            .route("/calendar/v3/calendars/{*path}", any(google))
            .with_state(world.clone()),
    )
    .await;
    std::fs::write(dir.path().join("google.json"), google_key(&url)).unwrap();

    let path = |name: &str| dir.path().join(name).to_string_lossy().into_owned();
    let mut env: HashMap<String, String> = [
        ("NOTES_REPO", path("moi/notes")),
        ("TELEGRAM_CHAT_ID", "11".into()),
        ("TELEGRAM_CHAT_ID_PRO", "22".into()),
        ("TELEGRAM_CHAT_ID_MUET", "33".into()),
        ("GOOGLE_CALENDAR_ID_PRO", "boulot@groupe".into()),
        ("NOTES_DATA", path("data")),
        ("NOTES_API_TOKEN", SECRET.into()),
        ("GITHUB_WEBHOOK_SECRET", SECRET.into()),
        ("POLL_SECONDS", "3600".into()),
        ("TELEGRAM_BOT_TOKEN", "JETON".into()),
        ("TELEGRAM_API_URL", url.clone()),
        ("GOOGLE_KEY_FILE", path("google.json")),
        ("GOOGLE_API_URL", url),
    ]
    .into_iter()
    .map(|(name, value)| (name.to_owned(), value))
    .collect();
    let repository = notes_core::mirror::repository(&path("moi/notes")).unwrap();

    let at = |minutes| {
        (Local::now() + TimeDelta::minutes(minutes))
            .format("%Y-%m-%dT%H:%M")
            .to_string()
    };
    let body = |lines: &[(&str, i64)]| -> String {
        let lines = lines
            .iter()
            .map(|(text, minutes)| format!("- [ ] {text} due:{} remind:-0m\n", at(*minutes)));
        lines.collect()
    };
    // La conversation de ce profil refuse tout : les autres rappels partent quand même.
    write(&vault, Some("muet"), "Muet", &body(&[("Perdu", -2)]));
    let home = write(
        &vault,
        None,
        "Maison",
        &(body(&[("Facture", -1)]) + "- [ ] Vieux due:2020-01-01 remind:-0m"),
    );
    write(&vault, Some("pro"), "Client", &body(&[("Réunion", 0), ("Devis", 600)]));
    sync(&vault).unwrap();
    *world.refusals.lock().unwrap() = 1;

    // Chaque rappel part une fois, vers la conversation de son profil, même après un refus passager.
    let first = start(&env).await;
    until("deux rappels", || world.messages().len() == 2).await;
    let mut messages = world.messages();
    messages.sort();
    let has = |(chat, text): &(String, String), wanted: [&str; 3]| {
        assert!(
            chat == wanted[0] && text.contains(wanted[1]) && text.contains(wanted[2]),
            "{chat} {text}"
        );
    };
    has(&messages[0], ["11", "<b>Facture</b>", "Perso · Maison"]);
    has(&messages[1], ["22", "<b>Réunion</b>", "Pro · Client"]);
    until("deux événements", || world.titles() == ["Devis", "Réunion"]).await;

    // Un redémarrage ne répète rien.
    first.task.abort();
    let second = start(&env).await;
    tokio::time::sleep(Duration::from_secs(7)).await;
    assert_eq!(world.messages().len(), 2);
    assert_eq!(world.titles().len(), 2);

    // Les PC à l'écoute sont prévenus, avec le bon jeton seulement.
    let client = reqwest::Client::new();
    let events = format!("{}/events", second.url);
    let refused = client.get(&events).send().await.unwrap().status();
    assert_eq!(refused, StatusCode::UNAUTHORIZED);
    let refused = client.get(&events).bearer_auth("faux").send().await.unwrap().status();
    assert_eq!(refused, StatusCode::UNAUTHORIZED);
    let mut reply = client.get(&events).bearer_auth(SECRET).send().await.unwrap();
    assert_eq!(reply.headers()["x-accel-buffering"], "no");
    let mut next = async || String::from_utf8(reply.chunk().await.unwrap().unwrap().to_vec()).unwrap();
    assert!(next().await.contains("event: ready"));

    // Seul un push signé, et de ce dépôt, fait relire les notes.
    vault.set_todo(&find(&vault, "Réunion"), 2, "Réunion", true).unwrap();
    vault
        .update(&home.meta.id, |note| {
            note.body.push_str(&body(&[("Pain", 0)]));
            Ok(())
        })
        .unwrap();
    sync(&vault).unwrap();
    assert_eq!(
        push(&second.url, &repository, "autre secret").await,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(push(&second.url, "moi/inconnu", SECRET).await, StatusCode::NOT_FOUND);
    assert_eq!(world.messages().len(), 2);
    assert_eq!(push(&second.url, &repository, SECRET).await, StatusCode::ACCEPTED);
    assert!(next().await.contains("event: changed"));
    until("la réunion cochée quitte l'agenda", || world.titles() == ["Devis"]).await;
    until("le nouveau rappel perso", || world.messages().len() == 3).await;
    has(&world.messages()[2], ["11", "Pain", "Perso"]);

    // « +15 min » : noté sans toucher au dépôt, et le rappel revient à l'heure dite.
    let head = || {
        let output = Command::new("git")
            .arg("-C")
            .arg(path("moi/notes"))
            .args(["rev-parse", "main"])
            .output();
        String::from_utf8(output.unwrap().stdout).unwrap()
    };
    let before = head();
    let buttons = world.buttons.lock().unwrap().clone();
    let [soon, tomorrow, done] = [0, 1, 2].map(|index| buttons[index].as_str());
    let edit = world.press(11, soon).await;
    assert!(edit["text"].as_str().unwrap().contains("Nouveau rappel"), "{edit}");
    assert_eq!(edit["reply_markup"]["inline_keyboard"][0].as_array().unwrap().len(), 3);
    let edit = world.press(11, tomorrow).await;
    assert!(edit["text"].as_str().unwrap().contains("demain à 09:00"), "{edit}");
    assert_eq!(edit["text"].as_str().unwrap().matches("Nouveau rappel").count(), 1);
    assert_eq!(head(), before);
    let journal = rusqlite::Connection::open(dir.path().join("data/journal.db")).unwrap();
    assert_eq!(journal.execute("UPDATE snoozes SET until = ?", [at(0)]).unwrap(), 1);
    until("le rappel redemandé", || world.messages().len() == 4).await;
    has(&world.messages()[3], ["11", "Pain", "Perso"]);
    assert_eq!(*world.buttons.lock().unwrap(), buttons);

    // Une conversation inconnue n'obtient rien, pas même une réponse. Un bouton inconnu, une explication.
    let answers = world.answers.lock().unwrap().len();
    world.click(99, done);
    world.click(11, "fait:999");
    until("la réponse au seul bouton permis", || {
        world.answers.lock().unwrap().len() == answers + 1
    })
    .await;
    assert_eq!(head(), before);

    // « Fait » coche le todo dans le dépôt, prévient les PC, et n'emporte pas ce qu'un PC vient d'envoyer.
    vault
        .update(&home.meta.id, |note| {
            note.body.push_str("\nAjouté sur le PC.\n");
            Ok(())
        })
        .unwrap();
    sync(&vault).unwrap();
    let edit = world.press(11, done).await;
    assert!(edit["text"].as_str().unwrap().ends_with("Fait."), "{edit}");
    assert!(edit.get("reply_markup").is_none(), "{edit}");
    assert!(next().await.contains("event: changed"));
    sync(&vault).unwrap();
    let note = vault.load(&home.meta.id).unwrap().body;
    assert!(
        note.contains("- [x] Pain") && note.contains("Ajouté sur le PC."),
        "{note}"
    );
    assert!(note.contains("- [ ] Facture"), "{note}");

    // Un dépôt qui refuse : dit clairement, rien ne change, et le bouton reste.
    vault.set_todo(&home.meta.id, 0, "Pain", false).unwrap();
    sync(&vault).unwrap();
    let before = head();
    let hook = dir.path().join("moi/notes/hooks/pre-receive");
    std::fs::create_dir_all(hook.parent().unwrap()).unwrap();
    std::fs::write(&hook, "#!/bin/sh\necho 'ERROR: marked as read only' >&2\nexit 1\n").unwrap();
    #[cfg(unix)]
    std::fs::set_permissions(&hook, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
    let edit = world.press(11, done).await;
    assert!(edit["text"].as_str().unwrap().contains("Raté"), "{edit}");
    assert!(edit.get("reply_markup").is_some(), "{edit}");
    assert_eq!(world.answers.lock().unwrap().last().unwrap()["show_alert"], true);
    assert_eq!(head(), before);
    std::fs::remove_file(&hook).unwrap();

    let health = client.get(format!("{}/health", second.url)).send().await.unwrap();
    assert_eq!(health.status(), StatusCode::OK);
    second.task.abort();

    // La vérification des réglages signale la conversation qui refuse, et se tait une fois celle-ci retirée.
    let server = |env: &HashMap<String, String>| Server::new(Config::new(env).unwrap()).unwrap();
    let before = world.messages().len();
    assert!(!server(&env).check(false).await);
    env.remove("TELEGRAM_CHAT_ID_MUET");
    assert!(server(&env).check(false).await);
    assert_eq!(world.messages().len(), before, "rien n'est envoyé sans le demander");
    assert!(server(&env).check(true).await);
    let trial = world.messages().pop().unwrap();
    assert!(trial.1.contains("arriveront ici"), "{}", trial.1);
}

fn find(vault: &Vault, text: &str) -> String {
    let mut index = notes_core::Index::open(vault).unwrap();
    index.refresh(vault).unwrap();
    let todos = index.todos(&Default::default()).unwrap();
    todos.into_iter().find(|todo| todo.text == text).unwrap().note_id
}
