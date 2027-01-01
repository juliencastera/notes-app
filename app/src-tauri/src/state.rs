use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use anyhow::{Context, Result};
use notes_core::tr;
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

/// Ce que ce PC retient, hors du coffre : rien de tout cela ne part sur GitHub.
#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    vault: Option<PathBuf>,
    pub server: Option<Server>,
}

/// Le serveur du NAS.
#[derive(Clone, Serialize, Deserialize)]
pub struct Server {
    pub url: String,
    /// Ouvre l'annonce des nouveautés et les partages : qui l'a peut en créer, et lire les notes déjà partagées.
    pub token: String,
}

impl AppState {
    /// Rend un `Arc` : le verrou n'est jamais tenu pendant une synchro, l'interface reste donc utilisable.
    pub fn get(&self) -> Result<Arc<Open>> {
        self.slot()
            .clone()
            .with_context(|| tr!("aucun dossier de notes ouvert", "no notes folder open"))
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
    config(app).vault
}

pub fn config(app: &AppHandle) -> Config {
    let read = || serde_json::from_str(&std::fs::read_to_string(config_path(app).ok()?).ok()?).ok();
    read().unwrap_or_default()
}

pub fn remember_vault(app: &AppHandle, vault: &Path) -> Result<()> {
    configure(app, |config| config.vault = Some(vault.to_owned()))
}

pub fn configure(app: &AppHandle, change: impl FnOnce(&mut Config)) -> Result<()> {
    static WRITING: Mutex<()> = Mutex::new(());
    let _guard = WRITING.lock().unwrap_or_else(PoisonError::into_inner);
    let mut config = config(app);
    change(&mut config);
    let path = config_path(app)?;
    std::fs::create_dir_all(path.parent().context("chemin de configuration")?)?;
    // À côté, puis renommé : une coupure, ou une lecture au même instant, ferait oublier le coffre.
    let draft = path.with_extension("new");
    std::fs::write(&draft, serde_json::to_string_pretty(&config)?)?;
    std::fs::rename(draft, path)?;
    Ok(())
}

fn config_path(app: &AppHandle) -> Result<PathBuf> {
    // Par la variable, comme XDG_CONFIG_HOME sous Linux : un essai peut ainsi garder ses réglages à part.
    let folder = match std::env::var_os("APPDATA").filter(|_| cfg!(windows)) {
        Some(roaming) => PathBuf::from(roaming).join(&app.config().identifier),
        None => app.path().app_config_dir()?,
    };
    Ok(folder.join("config.json"))
}
