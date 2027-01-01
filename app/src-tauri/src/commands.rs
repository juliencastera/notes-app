//! Commandes appelées par l'interface. Toutes en `async` : elles tournent hors du fil de la fenêtre, qui ne gèle jamais.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use anyhow::{Context, anyhow, ensure};
use notes_core::index::{Hit, NoteRow, TodoFilter, TodoRow};
use notes_core::tr;
use notes_core::vault::{Notebook, NotebookEdit, Profile};
use notes_core::{Joplin, JoplinReport, Note, Saved, SyncReport, TodoEdit, Vault, Version, joplin};
use serde::{Serialize, Serializer};
use tauri::ipc::{Channel, InvokeBody, Request};
use tauri::{AppHandle, Manager, State, Theme, WebviewWindow};

use crate::net::{self, Share, Wish};
use crate::state::{self, AppState, Server, remember_vault, remembered_vault};
use crate::update;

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
    profiles: Vec<Profile>,
    problems: Vec<String>,
    trash: Trash,
    /// Couleurs choisies, par tag.
    colors: BTreeMap<String, String>,
    /// Raccourcis changés pour tous les PC, par identifiant.
    keymap: BTreeMap<String, String>,
}

#[derive(Serialize)]
pub struct Trash {
    notes: Vec<NoteRow>,
    notebooks: Vec<Notebook>,
    /// Durée de garde ; 0 : pas de ménage.
    days: u32,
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
    let path = full_path(path, &app.path().home_dir()?)?;
    adopt(&app, &state, Vault::init(&path, remote.as_deref())?)
}

/// `~/Notes` s'écrit couramment sous Linux. Un chemin relatif dépendrait, lui, d'où l'app a été lancée.
fn full_path(path: PathBuf, home: &Path) -> anyhow::Result<PathBuf> {
    let path = path.strip_prefix("~").map(|rest| home.join(rest)).unwrap_or(path);
    ensure!(
        path.is_absolute(),
        tr!(
            "« {} » : donne le chemin complet du dossier",
            "“{}”: give the full path of the folder",
            path.display()
        )
    );
    Ok(path)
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
        notes: index.notes(None, None, None)?,
        notebooks: open.vault.notebooks()?,
        profiles: open.vault.profiles()?,
        problems,
        trash: Trash {
            notes: index.trash()?,
            notebooks: open.vault.trashed_notebooks()?,
            days: open.vault.trash_days()?,
        },
        colors: open.vault.tag_colors()?,
        keymap: open.vault.keymap()?,
    })
}

#[tauri::command(async)]
pub fn search(state: State<'_, AppState>, profile: String, query: String) -> Answer<Vec<Hit>> {
    Ok(state.get()?.index()?.0.search_snippets(Some(&profile), &query)?)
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
pub fn versions(state: State<'_, AppState>, id: String) -> Answer<Vec<Version>> {
    Ok(state.get()?.vault.versions(&id)?)
}

#[tauri::command(async)]
pub fn read_version(state: State<'_, AppState>, id: String, commit: String) -> Answer<Note> {
    Ok(state.get()?.vault.version(&id, &commit)?)
}

#[tauri::command(async)]
pub fn keep_version(state: State<'_, AppState>) -> Answer<()> {
    Ok(state.get()?.vault.keep_version()?)
}

#[tauri::command(async)]
pub fn trash_note(state: State<'_, AppState>, id: String) -> Answer<()> {
    Ok(state.get()?.vault.trash_note(&id)?)
}

#[tauri::command(async)]
pub fn restore_notes(state: State<'_, AppState>, ids: Vec<String>) -> Answer<()> {
    Ok(state.get()?.vault.restore_notes(&ids)?)
}

/// Suppression définitive, seulement de ce qui est dans la corbeille.
#[tauri::command(async)]
pub fn erase(state: State<'_, AppState>, notes: Vec<String>, notebooks: Vec<String>) -> Answer<()> {
    Ok(state.get()?.vault.erase(&notes, &notebooks)?)
}

#[tauri::command(async)]
pub fn set_trash_days(state: State<'_, AppState>, days: u32) -> Answer<()> {
    Ok(state.get()?.vault.set_trash_days(days)?)
}

/// `color` à `None` : la couleur d'office.
#[tauri::command(async)]
pub fn set_tag_color(state: State<'_, AppState>, tag: String, color: Option<String>) -> Answer<()> {
    Ok(state.get()?.vault.set_tag_color(&tag, color.as_deref())?)
}

/// Raccourcis de tous les PC. Une valeur à `None` : la touche d'office.
#[tauri::command(async)]
pub fn set_keymap(state: State<'_, AppState>, changes: BTreeMap<String, Option<String>>) -> Answer<()> {
    Ok(state.get()?.vault.set_keymap(&changes)?)
}

#[tauri::command(async)]
pub fn edit_todo(state: State<'_, AppState>, id: String, line: usize, text: String, change: TodoEdit) -> Answer<()> {
    Ok(state.get()?.vault.edit_todo(&id, line, &text, &change)?)
}

/// `note` : celle qui recueille les todos ajoutés sans en ouvrir une. Elle est créée à la première fois.
#[tauri::command(async)]
pub fn add_todo(
    state: State<'_, AppState>,
    known: Vec<String>,
    title: String,
    profile: String,
    text: String,
) -> Answer<String> {
    let open = state.get()?;
    let notes = open.index()?.0.notes(Some(&profile), None, None)?;
    let inbox = known
        .iter()
        .find_map(|name| notes.iter().find(|row| row.title == *name && row.conflict_of.is_none()));
    Ok(open
        .vault
        .add_todo(inbox.map(|row| row.id.as_str()), &title, &profile, &text)?)
}

#[tauri::command(async)]
pub fn backlinks(state: State<'_, AppState>, id: String) -> Answer<Vec<NoteRow>> {
    Ok(state.get()?.index()?.0.backlinks(&id)?)
}

#[tauri::command(async)]
pub fn ensure_notebook(state: State<'_, AppState>, profile: String, title: String) -> Answer<String> {
    Ok(state.get()?.vault.ensure_notebook(&title, &profile)?)
}

#[tauri::command(async)]
pub fn rename_notebook(state: State<'_, AppState>, slug: String, title: String) -> Answer<()> {
    Ok(state.get()?.vault.rename_notebook(&slug, &title)?)
}

#[tauri::command(async)]
pub fn edit_notebooks(state: State<'_, AppState>, edits: Vec<(String, NotebookEdit)>) -> Answer<()> {
    Ok(state.get()?.vault.edit_notebooks(&edits)?)
}

/// `notes` : celles du carnet, qui le suivent dans la corbeille ou en sortent si `keep`.
#[tauri::command(async)]
pub fn trash_notebook(state: State<'_, AppState>, slug: String, notes: Vec<String>, keep: bool) -> Answer<()> {
    Ok(state.get()?.vault.trash_notebook(&slug, &notes, keep)?)
}

#[tauri::command(async)]
pub fn restore_notebook(state: State<'_, AppState>, slug: String, notes: Vec<String>) -> Answer<()> {
    Ok(state.get()?.vault.restore_notebook(&slug, &notes)?)
}

/// `slug` absent : nouveau profil.
#[tauri::command(async)]
pub fn save_profile(state: State<'_, AppState>, slug: Option<String>, title: String, color: String) -> Answer<Profile> {
    Ok(state.get()?.vault.save_profile(slug.as_deref(), &title, &color)?)
}

#[tauri::command(async)]
pub fn remove_profile(state: State<'_, AppState>, slug: String) -> Answer<()> {
    let open = state.get()?;
    let index = open.index()?.0;
    let left = index.notes(Some(&slug), None, None)?.len();
    if left > 0 {
        return Err(anyhow!(tr!(
            "il contient encore {left} note(s)",
            "it still contains {left} note(s)"
        ))
        .into());
    }
    let trashed = index.trash()?.iter().filter(|note| note.profile == slug).count();
    if trashed > 0 {
        return Err(anyhow!(tr!(
            "il a encore {trashed} note(s) dans la corbeille",
            "it still has {trashed} note(s) in the trash"
        ))
        .into());
    }
    Ok(open.vault.remove_profile(&slug)?)
}

/// Le contenu arrive en octets bruts, l'extension dans l'en-tête `x-extension`.
#[tauri::command(async)]
pub fn add_asset(state: State<'_, AppState>, request: Request<'_>) -> Answer<String> {
    let InvokeBody::Raw(content) = request.body() else {
        return Err(anyhow!("contenu binaire attendu").into());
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
pub fn joplin_import(state: State<'_, AppState>, profile: String, folders: Vec<String>) -> Answer<JoplinReport> {
    let source = joplin::default_profile()
        .with_context(|| tr!("Joplin introuvable sur ce PC", "Joplin not found on this computer"))?;
    Ok(Joplin::open(&source)?.import(&state.get()?.vault, &profile, Some(&folders))?)
}

/// Le dépôt distant du coffre, pour le donner à un autre PC.
#[tauri::command(async)]
pub fn remote(state: State<'_, AppState>) -> Answer<Option<String>> {
    Ok(state.get()?.vault.remote()?)
}

/// Le serveur du NAS retenu sur ce PC, et la liaison avec lui : l'interface est prête à recevoir ses événements.
#[tauri::command(async)]
pub fn listen_server(app: AppHandle) -> Option<Server> {
    let server = state::config(&app).server;
    net::listen(&app, server.clone());
    server
}

/// Retient un serveur et s'y relie ; `None` l'oublie. L'interface suit l'état par l'événement `server`.
#[tauri::command(async)]
pub fn set_server(app: AppHandle, server: Option<Server>) -> Answer<()> {
    if let Some(server) = &server {
        net::address(&server.url)?;
        if server.token.trim().is_empty() {
            return Err(anyhow!(tr!("le jeton manque", "the token is missing")).into());
        }
    }
    state::configure(&app, |config| config.server.clone_from(&server))?;
    net::listen(&app, server);
    Ok(())
}

/// Les notes partagées par un lien, d'après le serveur.
#[tauri::command]
pub async fn shares(app: AppHandle) -> Answer<Vec<Share>> {
    Ok(net::shares(&net::server(&app)?).await?)
}

/// Partage une note déjà envoyée à GitHub, ou rend son lien si elle l'est déjà.
#[tauri::command]
pub async fn share_note(app: AppHandle, note: String, wish: Wish) -> Answer<Share> {
    Ok(net::share(&net::server(&app)?, &note, wish).await?)
}

/// Change l'échéance ou le mot de passe ; ce que `wish` ne dit pas reste comme il est.
#[tauri::command]
pub async fn change_share(app: AppHandle, note: String, wish: Wish) -> Answer<Share> {
    Ok(net::change_share(&net::server(&app)?, &note, &wish).await?)
}

#[tauri::command]
pub async fn stop_share(app: AppHandle, note: String) -> Answer<()> {
    Ok(net::stop_share(&net::server(&app)?, &note).await?)
}

#[tauri::command]
pub async fn newer_version(app: AppHandle) -> Answer<Option<String>> {
    Ok(update::check(&app).await?)
}

#[tauri::command]
pub async fn download_update(app: AppHandle, progress: Channel<u8>) -> Answer<()> {
    Ok(update::download(&app, progress).await?)
}

#[tauri::command(async)]
pub fn install_update(app: AppHandle) -> Answer<()> {
    Ok(update::install(&app)?)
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

/// La fenêtre aux couleurs du thème : ce qu'on voit d'elle avant la page, et sa barre de titre. Sans `scheme`, le système décide.
#[tauri::command]
pub async fn dress_window(window: WebviewWindow, color: (u8, u8, u8), scheme: Option<Theme>) -> Answer<()> {
    window.set_background_color(Some(color.into()))?;
    window.set_theme(scheme)?;
    Ok(())
}

/// La langue de l'interface, pour les messages du cœur. Sans `async` : faite avant que la page n'appelle autre chose.
#[tauri::command]
pub fn speak(language: &str) {
    notes_core::lang::speak_english(language == "en");
}

/// La page est peinte : la fenêtre, créée cachée, peut paraître.
#[tauri::command]
pub async fn show_window(window: WebviewWindow) -> Answer<()> {
    Ok(window.show()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_dossier_des_notes_est_un_chemin_complet() {
        let home = std::env::temp_dir();
        let full = |path: &str| full_path(path.into(), &home).ok();
        assert_eq!(full("~/Notes"), Some(home.join("Notes")));
        assert_eq!(full(home.to_str().unwrap()), Some(home.clone()));
        assert_eq!(full("Notes"), None);
        assert_eq!(full("~autre/Notes"), None);
    }
}
