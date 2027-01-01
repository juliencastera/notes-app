//! La liaison avec le serveur du NAS.

use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use anyhow::{Context, Result, bail, ensure};
use notes_core::tr;
use reqwest::{Method, Response, StatusCode, Url};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use tauri::async_runtime::{JoinHandle, spawn};
use tauri::{AppHandle, Emitter};

use crate::state::{self, Server};

/// Le serveur donne signe de vie toutes les 25 s : au-delà, la connexion est morte (veille, Wi-Fi changé).
const SILENCE: Duration = Duration::from_secs(60);
const RETRIES: [u64; 4] = [5, 15, 60, 300];
/// Avant de donner un lien, le serveur va chercher la note sur GitHub.
const SHARING: Duration = Duration::from_secs(60);

/// L'écoute en cours, à remplacer quand l'adresse change.
static LISTENING: Mutex<Option<JoinHandle<()>>> = Mutex::new(None);

#[derive(Clone, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
enum Link {
    Off,
    Connecting,
    Connected,
    Failed { reason: String },
}

/// Écoute le serveur, s'il y en a un, et prévient l'interface quand il y a du nouveau.
pub fn listen(app: &AppHandle, server: Option<Server>) {
    let mut listening = LISTENING.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(previous) = listening.take() {
        previous.abort();
    }
    let _ = app.emit("server", if server.is_some() { Link::Connecting } else { Link::Off });
    let app = app.clone();
    *listening = server.map(|server| {
        spawn(async move {
            let mut failures = 0;
            loop {
                let reason = match follow(&app, &server, &mut failures).await {
                    Ok(()) => tr!("connexion coupée", "connection lost"),
                    Err(error) => format!("{error:#}"),
                };
                let _ = app.emit("server", Link::Failed { reason });
                let delay = RETRIES[failures.min(RETRIES.len() - 1)];
                failures += 1;
                tokio::time::sleep(Duration::from_secs(delay)).await;
            }
        })
    });
}

async fn follow(app: &AppHandle, server: &Server, failures: &mut usize) -> Result<()> {
    let client = client()?.read_timeout(SILENCE).build()?;
    let url = address(&server.url)?.join("events")?;
    let mut reply = client.get(url).bearer_auth(&server.token).send().await.map_err(plain)?;
    match reply.status() {
        StatusCode::OK => {}
        StatusCode::UNAUTHORIZED => bail!(tr!("le serveur refuse ce jeton", "the server refuses this token")),
        status => bail!(tr!("le serveur répond {status}", "the server answers {status}")),
    }
    let mut buffer = String::new();
    while let Some(chunk) = reply.chunk().await.map_err(plain)? {
        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some((message, rest)) = buffer.split_once("\n\n") {
            match message
                .lines()
                .find_map(|line| line.strip_prefix("event:"))
                .map(str::trim)
            {
                Some("ready") => {
                    *failures = 0;
                    let _ = app.emit("server", Link::Connected);
                    // On a pu manquer des nouvelles pendant la coupure.
                    let _ = app.emit("news", ());
                }
                Some("changed") => {
                    let _ = app.emit("news", ());
                }
                _ => {}
            }
            buffer = rest.to_owned();
        }
        ensure!(
            buffer.len() < 65_536,
            tr!("réponse inattendue du serveur", "unexpected answer from the server")
        );
    }
    Ok(())
}

/// Le partage d'une note, tel que le serveur le décrit.
#[derive(Debug, Serialize, Deserialize)]
pub struct Share {
    note: String,
    token: String,
    /// Secondes depuis 1970. `None` : jamais.
    expires: Option<i64>,
    protected: bool,
}

/// `days` et `password` : un réglage absent reste comme il est, `null` l'enlève. Le serveur les vérifie.
pub type Wish = Map<String, Value>;

pub fn server(app: &AppHandle) -> Result<Server> {
    state::config(app)
        .server
        .with_context(|| tr!("aucun serveur n'est relié", "no server is connected"))
}

pub async fn shares(server: &Server) -> Result<Vec<Share>> {
    read(ask(server, Method::GET, &["shares"], None).await?).await
}

pub async fn share(server: &Server, note: &str, mut wish: Wish) -> Result<Share> {
    wish.insert("note".to_owned(), note.into());
    read(ask(server, Method::POST, &["shares"], Some(&wish)).await?).await
}

pub async fn change_share(server: &Server, note: &str, wish: &Wish) -> Result<Share> {
    read(ask(server, Method::PATCH, &["shares", note], Some(wish)).await?).await
}

pub async fn stop_share(server: &Server, note: &str) -> Result<()> {
    ask(server, Method::DELETE, &["shares", note], None).await.map(drop)
}

async fn read<T: for<'de> Deserialize<'de>>(reply: Response) -> Result<T> {
    let reply = reply.json().await;
    reply.map_err(|_| {
        anyhow::anyhow!(tr!(
            "réponse inattendue du serveur",
            "unexpected answer from the server"
        ))
    })
}

async fn ask(server: &Server, method: Method, path: &[&str], body: Option<&Wish>) -> Result<Response> {
    let mut url = address(&server.url)?;
    if let Ok(mut segments) = url.path_segments_mut() {
        segments.pop_if_empty().extend(path);
    }
    let mut request = client()?.timeout(SHARING).build()?.request(method, url);
    if let Some(body) = body {
        request = request.json(body);
    }
    let reply = request.bearer_auth(&server.token).send().await.map_err(|error| {
        anyhow::anyhow!(tr!(
            "le serveur est {} : vérifie ta connexion, puis réessaie",
            "the server is {}: check your connection, then try again",
            plain(error)
        ))
    })?;
    match refusal(reply.status()) {
        Some(reason) => bail!(reason),
        None => Ok(reply),
    }
}

/// Ce que l'utilisateur peut y faire, plutôt qu'un numéro.
fn refusal(status: StatusCode) -> Option<String> {
    Some(match status {
        status if status.is_success() => return None,
        StatusCode::BAD_REQUEST => tr!("le serveur refuse ces réglages", "the server refuses these settings"),
        StatusCode::UNAUTHORIZED => tr!(
            "le serveur refuse ce jeton : relie-le de nouveau dans les réglages",
            "the server refuses this token: connect it again in the settings"
        ),
        StatusCode::NOT_FOUND => tr!(
            "ce serveur ne sait pas encore partager : mets-le à jour",
            "this server can't share yet: update it"
        ),
        StatusCode::CONFLICT => tr!(
            "le serveur ne trouve pas cette note sur GitHub : synchronise, puis réessaie",
            "the server can't find this note on GitHub: sync, then try again"
        ),
        StatusCode::GONE => tr!(
            "cette note n'est plus partagée : son lien a été arrêté",
            "this note is no longer shared: its link was stopped"
        ),
        StatusCode::FAILED_DEPENDENCY => tr!(
            "le serveur n'arrive pas à joindre GitHub : réessaie dans un moment",
            "the server can't reach GitHub: try again in a moment"
        ),
        status if status.is_server_error() => tr!(
            "le serveur ne va pas bien ({}) : réessaie dans un moment",
            "the server is having trouble ({}): try again in a moment",
            status.as_u16()
        ),
        status => tr!("le serveur répond {status}", "the server answers {status}"),
    })
}

/// Le jeton ne part en clair que sur le réseau de la maison.
pub fn address(url: &str) -> Result<Url> {
    let scheme = || {
        tr!(
            "l'adresse doit commencer par https://",
            "the address must start with https://"
        )
    };
    // Le plus souvent, « notes.exemple.fr » tout court.
    let url = Url::parse(&format!("{}/", url.trim().trim_end_matches('/'))).map_err(|_| anyhow::anyhow!(scheme()))?;
    let host = url.host_str().unwrap_or_default();
    let home = host == "localhost"
        || host.ends_with(".local")
        || host
            .parse::<std::net::Ipv4Addr>()
            .is_ok_and(|ip| ip.is_private() || ip.is_loopback());
    match url.scheme() {
        "https" => Ok(url),
        "http" if home => Ok(url),
        _ => bail!(scheme()),
    }
}

fn client() -> Result<reqwest::ClientBuilder> {
    Ok(reqwest::Client::builder()
        .user_agent("notes-app")
        .connect_timeout(Duration::from_secs(15)))
}

/// Un message pour l'utilisateur plutôt que la chaîne d'erreurs de la bibliothèque.
pub fn plain(error: reqwest::Error) -> anyhow::Error {
    let what = if error.is_connect() || error.is_timeout() {
        tr!("injoignable", "unreachable")
    } else {
        tr!("connexion interrompue", "connection interrupted")
    };
    anyhow::anyhow!(what)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_jeton_ne_part_en_clair_qu_a_la_maison() {
        for url in [
            "https://notes.exemple.fr",
            "http://192.168.1.10:8080/",
            "http://nas.local",
            "http://127.0.0.1:1",
        ] {
            assert!(address(url).is_ok(), "{url}");
        }
        for url in [
            "http://notes.exemple.fr",
            "http://8.8.8.8",
            "notes.exemple.fr",
            "",
            "file:///c:/x",
        ] {
            assert_eq!(
                address(url).unwrap_err().to_string(),
                "l'adresse doit commencer par https://",
                "{url}"
            );
        }
        assert_eq!(
            address("https://a.fr/notes/").unwrap().join("events").unwrap().as_str(),
            "https://a.fr/notes/events"
        );
    }

    /// Un serveur d'un seul coup : répond `reply`, et rend la demande reçue.
    fn once(reply: &'static str) -> (Server, std::thread::JoinHandle<String>) {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/notes", listener.local_addr().unwrap());
        let asked = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = Vec::new();
            let mut buffer = [0; 1024];
            loop {
                let read = stream.read(&mut buffer).unwrap();
                request.extend_from_slice(&buffer[..read]);
                let text = String::from_utf8_lossy(&request).to_lowercase();
                let Some((head, body)) = text.split_once("\r\n\r\n") else {
                    continue;
                };
                let length = head.lines().find_map(|line| line.strip_prefix("content-length: "));
                if read == 0 || body.len() >= length.map_or(0, |length| length.parse().unwrap()) {
                    break;
                }
            }
            stream.write_all(reply.as_bytes()).unwrap();
            String::from_utf8(request).unwrap()
        });
        let token = "jeton".to_owned();
        (Server { url, token }, asked)
    }

    #[test]
    fn partager_presente_le_jeton_et_dit_ce_qui_ne_va_pas() {
        use tauri::async_runtime::block_on;

        let body = r#"{"note":"01","token":"ab","expires":null,"protected":true}"#;
        let reply = format!(
            "HTTP/1.1 200 OK\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
            body.len()
        );
        let (server, asked) = once(reply.leak());
        let wish = Wish::from_iter([("days".to_owned(), Value::Null)]);
        let share = block_on(share(&server, "01", wish)).unwrap();
        assert_eq!(
            (share.token.as_str(), share.expires, share.protected),
            ("ab", None, true)
        );
        let asked = asked.join().unwrap();
        assert!(asked.starts_with("POST /notes/shares HTTP/1.1"), "{asked}");
        assert!(asked.contains("authorization: Bearer jeton"), "{asked}");
        assert!(asked.ends_with(r#"{"days":null,"note":"01"}"#), "{asked}");

        let (server, asked) = once("HTTP/1.1 410 Gone\r\ncontent-length: 0\r\nconnection: close\r\n\r\n");
        let error = block_on(change_share(&server, "a/../b", &Wish::new())).unwrap_err();
        assert_eq!(
            error.to_string(),
            "cette note n'est plus partagée : son lien a été arrêté"
        );
        assert!(asked.join().unwrap().starts_with("PATCH /notes/shares/a%2F..%2Fb "));

        let (server, asked) = once("HTTP/1.1 200 OK\r\ncontent-length: 4\r\nconnection: close\r\n\r\n<p/>");
        let error = block_on(shares(&server)).unwrap_err();
        assert_eq!(error.to_string(), "réponse inattendue du serveur");
        asked.join().unwrap();

        // Plus personne n'écoute à cette adresse.
        let error = block_on(stop_share(&server, "01")).unwrap_err();
        assert_eq!(
            error.to_string(),
            "le serveur est injoignable : vérifie ta connexion, puis réessaie"
        );
    }

    #[test]
    fn chaque_refus_dit_quoi_faire() {
        for (status, words) in [
            (400, "réglages"),
            (401, "jeton"),
            (404, "mets-le à jour"),
            (409, "synchronise"),
            (424, "GitHub"),
            (502, "(502)"),
            (418, "418"),
        ] {
            let reason = refusal(StatusCode::from_u16(status).unwrap()).unwrap();
            assert!(reason.contains(words), "{status} : {reason}");
        }
        assert_eq!(refusal(StatusCode::NO_CONTENT), None);
    }
}
