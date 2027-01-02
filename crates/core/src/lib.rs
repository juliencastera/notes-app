//! Cœur partagé par la CLI, l'application Tauri et le serveur du NAS.
//!
//! Les fichiers Markdown du dépôt Git font foi ; l'index SQLite n'est qu'un cache jetable.

mod assets;
mod choices;
mod edit;
mod git;
mod history;
pub mod html;
pub mod index;
pub mod joplin;
mod keymap;
pub mod lang;
pub mod mirror;
pub mod note;
pub mod sync;
mod tags;
pub mod todo;
mod trash;
pub mod vault;

pub use edit::{Saved, TodoEdit};
pub use history::Version;
pub use index::Index;
pub use joplin::{Joplin, JoplinFolder, JoplinReport};
pub use note::Note;
pub use sync::{SyncReport, sync, sync_quietly};
pub use vault::Vault;
