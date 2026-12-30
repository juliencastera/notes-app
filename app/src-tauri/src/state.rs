use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use anyhow::{Context, Result};
use notes_core::{Index, Vault};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

pub struct Open {
    pub vault: Vault,
    index: Mutex<Index>,
}

impl Open {
    /// L'index à jour des fichiers, et les notes illisibles.
    pub fn index(&self) -> Result<(MutexGuard<'_, Index>, Vec<String>)> {
        // L'index est un cache et ses écritures sont transactionnelles : une panique ailleurs ne le corrompt pas.
        let mut index = self.index.lock().unwrap_or_else(PoisonError::into_inner);
        let problems = index.refresh(&self.vault)?;
        Ok((index, problems))
    }
}

#[derive(Default)]
pub struct AppState(Mutex<Option<Arc<Open>>>);

#[derive(Serialize, Deserialize)]
struct Config {
    vault: PathBuf,
}

impl AppState {
    /// Rend un `Arc` : le verrou n'est jamais tenu pendant une synchro, l'interface reste donc utilisable.
    pub fn get(&self) -> Result<Arc<Open>> {
        self.slot().clone().context("aucun coffre ouvert")
    }

    pub fn open(&self, app: &AppHandle, vault: Vault) -> Result<()> {
        // Les images du coffre, et rien d'autre du disque, deviennent lisibles par l'interface.
        app.asset_protocol_scope()
            .allow_directory(vault.root().join("assets"), true)?;
        let index = Mutex::new(Index::open(&vault)?);
        *self.slot() = Some(Arc::new(Open { vault, index }));
        Ok(())
    }

    fn slot(&self) -> MutexGuard<'_, Option<Arc<Open>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// `NOTES_VAULT`, comme pour la CLI, sinon le dernier coffre ouvert.
pub fn remembered_vault(app: &AppHandle) -> Option<PathBuf> {
    if let Some(path) = std::env::var_os("NOTES_VAULT").filter(|path| !path.is_empty()) {
        return Some(path.into());
    }
    let config = std::fs::read_to_string(config_path(app).ok()?).ok()?;
    Some(serde_json::from_str::<Config>(&config).ok()?.vault)
}

pub fn remember_vault(app: &AppHandle, vault: &Path) -> Result<()> {
    let path = config_path(app)?;
    std::fs::create_dir_all(path.parent().context("chemin de configuration")?)?;
    std::fs::write(
        path,
        serde_json::to_string_pretty(&Config {
            vault: vault.to_owned(),
        })?,
    )?;
    Ok(())
}

fn config_path(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().app_config_dir()?.join("config.json"))
}
