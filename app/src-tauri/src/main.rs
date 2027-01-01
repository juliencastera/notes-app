#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod net;
mod state;
mod update;

use std::time::Duration;

use tauri::{Manager, webview::PageLoadEvent};

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // L'interface ouvre elle-même ses liens ; sinon chacun s'ouvrirait deux fois.
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            app.manage(state::AppState::default());
            app.manage(update::Found::default());
            // Construite ici plutôt que par la configuration, seule façon de permettre « Coller » au clic droit.
            let window = app.config().app.windows.first().expect("fenêtre principale");
            let window = tauri::WebviewWindowBuilder::from_config(app.handle(), window)?;
            // Tauri garderait pour lui les images déposées dans une note. Sous Linux, le moteur web les cache de toute façon.
            #[cfg(windows)]
            let window = window.disable_drag_drop_handler();
            window
                .enable_clipboard_access()
                // `show_window` la montre une fois la page peinte : sinon on verrait d'abord le fond du moteur web.
                .visible(false)
                .on_page_load(|window, page| {
                    if page.event() == PageLoadEvent::Finished {
                        // Une page en panne se montre quand même.
                        std::thread::spawn(move || {
                            std::thread::sleep(Duration::from_secs(1));
                            let _ = window.show();
                        });
                    }
                })
                .build()?;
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
            commands::versions,
            commands::read_version,
            commands::keep_version,
            commands::trash_note,
            commands::restore_notes,
            commands::erase,
            commands::set_trash_days,
            commands::set_tag_color,
            commands::set_keymap,
            commands::edit_todo,
            commands::add_todo,
            commands::backlinks,
            commands::ensure_notebook,
            commands::rename_notebook,
            commands::edit_notebooks,
            commands::trash_notebook,
            commands::restore_notebook,
            commands::save_profile,
            commands::remove_profile,
            commands::add_asset,
            commands::joplin_survey,
            commands::joplin_import,
            commands::sync_now,
            commands::remote,
            commands::listen_server,
            commands::set_server,
            commands::shares,
            commands::share_note,
            commands::change_share,
            commands::stop_share,
            commands::newer_version,
            commands::download_update,
            commands::install_update,
            commands::dress_window,
            commands::show_window,
            commands::speak,
        ])
        .run(tauri::generate_context!())
        .expect("démarrage de l'application");
}
