//! Commandes appelées par l'interface. Toutes en `async` : elles tournent hors du fil de la fenêtre, qui ne gèle jamais.

use std::path::PathBuf;

use anyhow::Context;
use notes_core::index::{Hit, NoteRow, TodoFilter, TodoRow};
use notes_core::vault::Notebook;
use notes_core::{Joplin, JoplinReport, Note, Saved, SyncReport, Vault, joplin};
use serde::{Serialize, Serializer};
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, State};

use crate::state::{AppState, remember_vault, remembered_vault};

/// Transmet à l'interface le message complet de l'erreur, causes comprises.
#[derive(Debug)]
pub struct Failure(anyhow::Error);

impl<E: Into<anyhow::Error>> From<E> for Failure {
    fn from(error: E) -> Self {
        Failure(error.into())
    }
}

impl Serialize for Failure {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&format!("{:#}", self.0))
    }
}

type Answer<T> = Result<T, Failure>;

#[derive(Serialize)]
pub struct VaultInfo {
    root: PathBuf,
}

#[derive(Serialize)]
pub struct Library {
    notes: Vec<NoteRow>,
    notebooks: Vec<Notebook>,
    problems: Vec<String>,
}

#[tauri::command(async)]
pub fn current_vault(app: AppHandle, state: State<'_, AppState>) -> Answer<Option<VaultInfo>> {
    let Some(path) = remembered_vault(&app) else {
        return Ok(None);
    };
    let vault = Vault::open(&path)?;
    let root = vault.root().to_owned();
    state.open(&app, vault)?;
    Ok(Some(VaultInfo { root }))
}

#[tauri::command(async)]
pub fn open_vault(app: AppHandle, state: State<'_, AppState>, path: PathBuf) -> Answer<VaultInfo> {
    adopt(&app, &state, Vault::open(&path)?)
}

#[tauri::command(async)]
pub fn create_vault(
    app: AppHandle,
    state: State<'_, AppState>,
    path: PathBuf,
    remote: Option<String>,
) -> Answer<VaultInfo> {
    adopt(&app, &state, Vault::init(&path, remote.as_deref())?)
}

fn adopt(app: &AppHandle, state: &AppState, vault: Vault) -> Answer<VaultInfo> {
    let root = vault.root().to_owned();
    state.open(app, vault)?;
    remember_vault(app, &root)?;
    Ok(VaultInfo { root })
}

#[tauri::command(async)]
pub fn library(state: State<'_, AppState>) -> Answer<Library> {
    let open = state.get()?;
    let (index, problems) = open.index()?;
    Ok(Library {
        notes: index.notes(None, None)?,
        notebooks: open.vault.notebooks()?,
        problems,
    })
}

#[tauri::command(async)]
pub fn search(state: State<'_, AppState>, query: String) -> Answer<Vec<Hit>> {
    Ok(state.get()?.index()?.0.search_snippets(&query)?)
}

/// Tous les todos : l'interface filtre elle-même, sans aller-retour.
#[tauri::command(async)]
pub fn todos(state: State<'_, AppState>) -> Answer<Vec<TodoRow>> {
    Ok(state.get()?.index()?.0.todos(&TodoFilter::default())?)
}

#[tauri::command(async)]
pub fn read_note(state: State<'_, AppState>, id: String) -> Answer<Note> {
    Ok(state.get()?.vault.load(&id)?)
}

#[tauri::command(async)]
pub fn save_note(state: State<'_, AppState>, base: Option<Note>, edited: Note) -> Answer<Saved> {
    Ok(state.get()?.vault.save_edit(base.as_ref(), &edited)?)
}

#[tauri::command(async)]
pub fn remove_note(state: State<'_, AppState>, id: String) -> Answer<Note> {
    Ok(state.get()?.vault.remove_note(&id)?)
}

#[tauri::command(async)]
pub fn set_todo(state: State<'_, AppState>, id: String, line: usize, text: String, done: bool) -> Answer<()> {
    Ok(state.get()?.vault.set_todo(&id, line, &text, done)?)
}

#[tauri::command(async)]
pub fn backlinks(state: State<'_, AppState>, id: String) -> Answer<Vec<NoteRow>> {
    Ok(state.get()?.index()?.0.backlinks(&id)?)
}

#[tauri::command(async)]
pub fn ensure_notebook(state: State<'_, AppState>, title: String) -> Answer<String> {
    Ok(state.get()?.vault.ensure_notebook(&title)?)
}

/// Le contenu arrive en octets bruts, l'extension dans l'en-tête `x-extension`.
#[tauri::command(async)]
pub fn add_asset(state: State<'_, AppState>, request: Request<'_>) -> Answer<String> {
    let InvokeBody::Raw(content) = request.body() else {
        return Err(anyhow::anyhow!("contenu binaire attendu").into());
    };
    let extension = request
        .headers()
        .get("x-extension")
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default();
    Ok(state.get()?.vault.add_asset(content, extension)?)
}

/// Ce que Joplin contient à importer ; `None` s'il n'est pas installé sur ce PC.
#[tauri::command(async)]
pub fn joplin_survey(state: State<'_, AppState>) -> Answer<Option<JoplinReport>> {
    let Some(profile) = joplin::default_profile() else {
        return Ok(None);
    };
    Ok(Some(Joplin::open(&profile)?.survey(&state.get()?.vault)?))
}

#[tauri::command(async)]
pub fn joplin_import(state: State<'_, AppState>) -> Answer<JoplinReport> {
    let profile = joplin::default_profile().context("Joplin introuvable sur ce PC")?;
    Ok(Joplin::open(&profile)?.import(&state.get()?.vault)?)
}

#[tauri::command(async)]
pub fn sync_now(state: State<'_, AppState>, quiet: bool) -> Answer<SyncReport> {
    let open = state.get()?;
    let sync = if quiet {
        notes_core::sync_quietly
    } else {
        notes_core::sync
    };
    Ok(sync(&open.vault)?)
}
