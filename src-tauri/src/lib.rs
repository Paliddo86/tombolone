mod commands;
mod events;
mod game;
mod game_persist;
mod logo;
mod monitor;
mod persist;
mod settings;
mod update;
mod windows;

use tauri::{Manager, WindowEvent};

use game::GameStore;
use game_persist::{load_state, GamePersister, STATE_FILE};
use logo::{should_remove_orphan, LogoStore};
use settings::{SettingsStore, SETTINGS_FILE};

/// Decisione presa alla chiusura di una finestra.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CloseDecision {
    /// Finestra secondaria (proiezione): nessuna azione sul processo.
    Ignore,
    /// Finestra di controllo: flush, chiusura della proiezione e uscita dall'app.
    Shutdown,
}

/// Solo la finestra di controllo chiude l'applicazione: la proiezione da sola no.
fn close_decision(label: &str) -> CloseDecision {
    if label == commands::CONTROL_WINDOW_LABEL {
        CloseDecision::Shutdown
    } else {
        CloseDecision::Ignore
    }
}

/// Rimuove i `*.tmp` lasciati da un crash durante una scrittura atomica (best effort).
fn clean_orphan_temporaries(directory: &std::path::Path) {
    let Ok(entries) = std::fs::read_dir(directory) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        if !name.ends_with(".tmp") {
            continue;
        }
        match std::fs::remove_file(entry.path()) {
            Ok(()) => println!("[persist] rimosso temporaneo orfano {name}"),
            Err(error) => eprintln!("[persist] rimozione di {name} fallita: {error}"),
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Serve a `windows::run_on_main_thread`: i comandi IPC sincroni girano già sul thread
    // principale e la creazione della proiezione non va rimandata all'event loop.
    windows::remember_main_thread();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let directory = app.path().app_config_dir()?;
            clean_orphan_temporaries(&directory);

            let settings_path = directory.join(SETTINGS_FILE);
            let settings_exist = settings_path.exists();
            let settings = SettingsStore::load(settings_path);
            let logo = LogoStore::new(&directory);

            // Logo orfano solo se le impostazioni sono note: con settings.json illeggibile il
            // logo potrebbe essere ancora referenziato e non va cancellato.
            let has_logo = settings
                .get()
                .map(|current| current.logo_path.is_some())
                .unwrap_or(false);
            if should_remove_orphan(settings.loaded_from_disk(), settings_exist, has_logo)
                && let Err(error) = logo.remove_orphan()
            {
                eprintln!("[logo] rimozione del logo orfano fallita: {error}");
            }

            let state_path = directory.join(STATE_FILE);
            app.manage(GameStore::with_state(load_state(&state_path)));
            app.manage(GamePersister::start(state_path, app.handle().clone()));
            app.manage(logo);
            app.manage(settings);
            Ok(())
        })
        // Chiusura della finestra di controllo = uscita dall'app: flush della partita, chiusura
        // della proiezione (altrimenti il processo resta vivo per la seconda finestra) e exit.
        .on_window_event(|window, event| {
            if !matches!(event, WindowEvent::CloseRequested { .. }) {
                return;
            }
            if close_decision(window.label()) == CloseDecision::Ignore {
                return;
            }

            let app = window.app_handle();

            if let Some(persister) = app.try_state::<GamePersister>()
                && let Err(error) = persister.flush()
            {
                eprintln!("[state] flush su CloseRequested fallito: {error}");
            }

            if let Some(projection) = app.get_webview_window(windows::PROJECTION_LABEL)
                && let Err(error) = projection.close()
            {
                eprintln!("[projection] chiusura alla chiusura del controllo fallita: {error}");
            }

            // L'uscita esplicita evita che il processo sopravviva a una finestra secondaria.
            app.exit(0);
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
            update::cmd_check_update,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        // Ultima rete di sicurezza: flush anche quando l'app esce dal menu o da Cmd+Q.
        if matches!(event, tauri::RunEvent::Exit)
            && let Some(persister) = app_handle.try_state::<GamePersister>()
            && let Err(error) = persister.flush()
        {
            eprintln!("[state] flush su RunEvent::Exit fallito: {error}");
        }
    });
}

#[cfg(test)]
mod close_tests {
    use super::*;

    #[test]
    fn closing_the_control_window_shuts_the_app_down() {
        assert_eq!(close_decision("main"), CloseDecision::Shutdown);
    }

    #[test]
    fn closing_the_projection_does_not_exit_the_app() {
        assert_eq!(close_decision(windows::PROJECTION_LABEL), CloseDecision::Ignore);
        assert_eq!(close_decision("qualcosa-altro"), CloseDecision::Ignore);
    }
}

