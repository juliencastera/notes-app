//! Les nouvelles versions : les trouver sur GitHub, les télécharger, les installer. Le module de Tauri refuse tout
//! fichier que la clé de Notes n'a pas signé, ou signé pour une autre version que celle annoncée.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use anyhow::{Context, Result, anyhow};
use notes_core::tr;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

use crate::net;

/// La version trouvée, et son installeur une fois téléchargé : un refus d'installer ne le fait pas télécharger deux fois.
#[derive(Default)]
pub struct Found(Mutex<Option<Ready>>);

struct Ready {
    update: Update,
    package: Option<Arc<Vec<u8>>>,
}

impl Found {
    fn slot(&self) -> MutexGuard<'_, Option<Ready>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Le numéro de la dernière version publiée, si elle est plus récente que celle-ci.
pub async fn check(app: &AppHandle) -> Result<Option<String>> {
    let update = app
        .updater_builder()
        // Pas de durée totale : elle couperait un téléchargement lent, pas seulement un téléchargement en panne.
        .configure_client(|client| {
            client
                .connect_timeout(Duration::from_secs(15))
                .read_timeout(Duration::from_secs(30))
        })
        .build()
        .map_err(plain)?
        .check()
        .await
        .map_err(plain)?;
    let version = update.as_ref().map(|update| update.version.clone());
    let found = app.state::<Found>();
    let mut slot = found.slot();
    if slot.as_ref().map(|ready| &ready.update.version) != version.as_ref() {
        *slot = update.map(|update| Ready { update, package: None });
    }
    Ok(version)
}

/// `progress` reçoit des pourcentages.
pub async fn download(app: &AppHandle, progress: Channel<u8>) -> Result<()> {
    let update = {
        let found = app.state::<Found>();
        let slot = found.slot();
        let ready = slot
            .as_ref()
            .with_context(|| tr!("aucune version à installer", "no version to install"))?;
        if ready.package.is_some() {
            return Ok(());
        }
        ready.update.clone()
    };
    let (mut received, mut told) = (0, 0);
    let package = update
        .download(
            |chunk, total| {
                received += chunk as u64;
                let percent = percent(received, total);
                if percent != told {
                    told = percent;
                    let _ = progress.send(percent);
                }
            },
            || {},
        )
        .await
        .map_err(plain)?;
    if let Some(ready) = app.state::<Found>().slot().as_mut()
        && ready.update.version == update.version
    {
        ready.package = Some(Arc::new(package));
    }
    Ok(())
}

/// Ne revient que si l'installation échoue. Sous Windows, l'installeur prend la suite et relance l'application.
pub fn install(app: &AppHandle) -> Result<()> {
    let (update, package) = {
        let found = app.state::<Found>();
        let slot = found.slot();
        let ready = slot
            .as_ref()
            .with_context(|| tr!("aucune version à installer", "no version to install"))?;
        let package = ready
            .package
            .clone()
            .with_context(|| tr!("l'installeur n'est pas téléchargé", "the installer isn't downloaded"))?;
        (ready.update.clone(), package)
    };
    update.install(package.as_slice()).map_err(plain)?;
    app.restart()
}

fn percent(received: u64, total: Option<u64>) -> u8 {
    match total {
        Some(total) if total > 0 => (received.saturating_mul(100) / total).min(100) as u8,
        _ => 0,
    }
}

/// Un message pour l'utilisateur plutôt que celui de la bibliothèque.
fn plain(error: Error) -> anyhow::Error {
    match error {
        Error::Reqwest(error) => net::plain(error),
        Error::ReleaseNotFound => anyhow!(tr!(
            "aucune version à installer n'est publiée pour l'instant",
            "no version to install has been published yet"
        )),
        Error::TargetNotFound(_) | Error::TargetsNotFound(_) => {
            anyhow!(tr!(
                "cette version n'a pas d'installeur pour ce système",
                "this version has no installer for this system"
            ))
        }
        Error::Network(_) => anyhow!(tr!(
            "le fichier n'a pas pu être téléchargé",
            "the file couldn't be downloaded"
        )),
        Error::Minisign(_)
        | Error::Base64(_)
        | Error::SignatureUtf8(_)
        | Error::MissingSignedVersion
        | Error::SignedVersionMismatch { .. } => {
            anyhow!(tr!(
                "la signature du fichier n'est pas celle de Notes, il n'a pas été installé",
                "the file isn't signed by Notes, it wasn't installed"
            ))
        }
        Error::AuthenticationFailed | Error::PackageInstallFailed => {
            anyhow!(tr!(
                "le système n'a pas autorisé l'installation",
                "the system didn't allow the installation"
            ))
        }
        other => other.into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn avancement() {
        assert_eq!(percent(0, Some(200)), 0);
        assert_eq!(percent(199, Some(200)), 99);
        assert_eq!(percent(300, Some(200)), 100);
        assert_eq!((percent(5, None), percent(5, Some(0))), (0, 0));
    }
}
