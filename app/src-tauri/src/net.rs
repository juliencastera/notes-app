//! Les deux seules conversations de l'application hors de Git : le serveur du NAS et l'annonce des nouvelles versions.

use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use anyhow::{Context, Result, bail, ensure};
use reqwest::{StatusCode, Url};
use serde::{Deserialize, Serialize};
use tauri::async_runtime::{JoinHandle, spawn};
use tauri::{AppHandle, Emitter};

use crate::state::Server;

const RELEASES: &str = "https://api.github.com/repos/juliencastera/notes-app/releases/latest";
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
                    Ok(()) => "connexion coupée".to_owned(),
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
        StatusCode::UNAUTHORIZED => bail!("le serveur refuse ce jeton"),
        status => bail!("le serveur répond {status}"),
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
        ensure!(buffer.len() < 65_536, "réponse inattendue du serveur");
    }
    Ok(())
}

/// Le jeton ne part en clair que sur le réseau de la maison.
pub fn address(url: &str) -> Result<Url> {
    let url = Url::parse(&format!("{}/", url.trim().trim_end_matches('/'))).context("adresse illisible")?;
    let host = url.host_str().unwrap_or_default();
    let home = host == "localhost"
        || host.ends_with(".local")
        || host
            .parse::<std::net::Ipv4Addr>()
            .is_ok_and(|ip| ip.is_private() || ip.is_loopback());
    match url.scheme() {
        "https" => Ok(url),
        "http" if home => Ok(url),
        _ => bail!("l'adresse doit commencer par https://"),
    }
}

#[derive(Serialize)]
pub struct Update {
    version: String,
    /// Le fichier à installer sur ce système, sinon la page de la version.
    url: String,
}

/// La dernière version publiée, si elle est plus récente que celle-ci.
pub async fn newer(current: &str) -> Result<Option<Update>> {
    #[derive(Deserialize)]
    struct Release {
        tag_name: String,
        html_url: String,
        assets: Vec<Asset>,
    }
    #[derive(Deserialize)]
    struct Asset {
        name: String,
        browser_download_url: String,
    }
    let client = client()?.timeout(Duration::from_secs(15)).build()?;
    let reply = client.get(RELEASES).send().await.map_err(plain)?;
    // Aucune version publiée.
    if reply.status() == StatusCode::NOT_FOUND {
        return Ok(None);
    }
    let release: Release = reply.error_for_status().map_err(plain)?.json().await.map_err(plain)?;
    let version = release.tag_name.trim_start_matches('v').to_owned();
    if !is_newer(&version, current) {
        return Ok(None);
    }
    let suffix = if cfg!(windows) { ".exe" } else { ".deb" };
    let file = release.assets.into_iter().find(|asset| asset.name.ends_with(suffix));
    let url = file.map_or(release.html_url, |asset| asset.browser_download_url);
    Ok(Some(Update { version, url }))
}

fn is_newer(version: &str, current: &str) -> bool {
    let numbers = |text: &str| -> Option<Vec<u64>> { text.split('.').map(|part| part.parse().ok()).collect() };
    matches!((numbers(version), numbers(current)), (Some(new), Some(old)) if new > old)
}

fn client() -> Result<reqwest::ClientBuilder> {
    Ok(reqwest::Client::builder()
        .user_agent("notes-app")
        .connect_timeout(Duration::from_secs(15)))
}

/// Un message pour l'utilisateur plutôt que la chaîne d'erreurs de la bibliothèque.
fn plain(error: reqwest::Error) -> anyhow::Error {
    let what = if error.is_connect() || error.is_timeout() {
        "injoignable"
    } else {
        "connexion interrompue"
    };
    anyhow::anyhow!(what)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions() {
        assert!(is_newer("0.10.0", "0.9.9") && is_newer("1.0.0", "0.1.0"));
        assert!(!is_newer("0.1.0", "0.1.0") && !is_newer("0.0.9", "0.1.0") && !is_newer("demain", "0.1.0"));
    }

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
            assert!(address(url).is_err(), "{url}");
        }
        assert_eq!(
            address("https://a.fr/notes/").unwrap().join("events").unwrap().as_str(),
            "https://a.fr/notes/events"
        );
    }
}
