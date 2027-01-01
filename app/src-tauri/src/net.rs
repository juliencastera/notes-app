//! La liaison avec le serveur du NAS.

use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use anyhow::{Result, bail, ensure};
use notes_core::tr;
use reqwest::{StatusCode, Url};
use serde::Serialize;
use tauri::async_runtime::{JoinHandle, spawn};
use tauri::{AppHandle, Emitter};

use crate::state::Server;

/// Le serveur donne signe de vie toutes les 25 s : au-delà, la connexion est morte (veille, Wi-Fi changé).
const SILENCE: Duration = Duration::from_secs(60);
const RETRIES: [u64; 4] = [5, 15, 60, 300];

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
}
