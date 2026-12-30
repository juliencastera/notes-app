#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod state;

use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            app.manage(state::AppState::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::current_vault,
            commands::open_vault,
            commands::create_vault,
            commands::library,
            commands::search,
            commands::todos,
            commands::read_note,
            commands::save_note,
            commands::remove_note,
            commands::set_todo,
            commands::backlinks,
            commands::ensure_notebook,
            commands::add_asset,
            commands::joplin_survey,
            commands::joplin_import,
            commands::sync_now,
        ])
        .run(tauri::generate_context!())
        .expect("démarrage de l'application");
}
