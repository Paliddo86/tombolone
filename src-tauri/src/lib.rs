mod commands;
mod game;
mod logo;
mod monitor;
mod settings;
mod windows;

use tauri::Manager;

use game::GameStore;
use logo::LogoStore;
use settings::{SettingsStore, SETTINGS_FILE};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(GameStore::new())
        .setup(|app| {
            let directory = app.path().app_config_dir()?;
            app.manage(LogoStore::new(&directory));
            app.manage(SettingsStore::load(directory.join(SETTINGS_FILE)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::cmd_get_state,
            commands::cmd_draw,
            commands::cmd_undo,
            commands::cmd_reset,
            commands::cmd_get_settings,
            commands::cmd_set_settings,
            commands::cmd_set_logo,
            commands::cmd_clear_logo,
            commands::cmd_read_logo_data_url,
            commands::cmd_get_projection_status,
            commands::cmd_open_projection,
            commands::cmd_close_projection,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
