//! Comandi IPC.
//!
//! Il confine IPC è input non fidato: i comandi rivalidano i numeri e accettano mutazioni solo
//! dalla finestra di controllo. La proiezione è di sola lettura per costruzione.

use serde::Serialize;
use tauri::{AppHandle, Emitter, State, WebviewWindow};

use std::path::Path;

use crate::events::{GAME_STATE_EVENT, PROJECTION_STATUS_EVENT, SETTINGS_CHANGED_EVENT};
use crate::game::{GameError, GameSnapshot, GameStore, StorePoisoned};
use crate::game_persist::GamePersister;
use crate::logo::{LogoError, LogoStore};
use crate::settings::{Settings, SettingsError, SettingsStore};
use crate::windows::{self, ProjectionStatus};

/// Unica finestra autorizzata a mutare lo stato.
pub const CONTROL_WINDOW_LABEL: &str = "main";

/// Errore unico del confine IPC, serializzato con il tag `kind` per il frontend.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum CommandError {
    OutOfRange { n: u8 },
    AlreadyDrawn { n: u8 },
    Forbidden { message: String },
    InvalidSettings { message: String },
    InvalidLogo { message: String },
    Update { message: String },
    Window { message: String },
    Internal { message: String },
}

impl From<GameError> for CommandError {
    fn from(error: GameError) -> Self {
        match error {
            GameError::OutOfRange { n } => Self::OutOfRange { n },
            GameError::AlreadyDrawn { n } => Self::AlreadyDrawn { n },
        }
    }
}

impl From<StorePoisoned> for CommandError {
    fn from(_: StorePoisoned) -> Self {
        Self::Internal {
            message: "stato di gioco non disponibile (lock avvelenato)".to_string(),
        }
    }
}

impl From<SettingsError> for CommandError {
    fn from(error: SettingsError) -> Self {
        match error {
            SettingsError::TitleTooLong { .. }
            | SettingsError::TitleHasControlChars
            | SettingsError::LogoNotFound { .. }
            | SettingsError::LogoUnsupportedExtension { .. } => Self::InvalidSettings {
                message: error.to_string(),
            },
            SettingsError::PersistFailed { .. } | SettingsError::StoreUnavailable => {
                Self::Internal {
                    message: error.to_string(),
                }
            }
        }
    }
}

impl From<LogoError> for CommandError {
    fn from(error: LogoError) -> Self {
        match error {
            LogoError::UnsupportedExtension { .. }
            | LogoError::NotFound { .. }
            | LogoError::NotAFile { .. }
            | LogoError::TooLarge { .. }
            | LogoError::NotAnImage { .. } => Self::InvalidLogo {
                message: error.to_string(),
            },
            LogoError::Persist { .. } => Self::Internal {
                message: error.to_string(),
            },
        }
    }
}

impl From<tauri::Error> for CommandError {
    fn from(error: tauri::Error) -> Self {
        Self::Window {
            message: error.to_string(),
        }
    }
}

#[tauri::command]
pub fn cmd_get_state(store: State<'_, GameStore>) -> Result<GameSnapshot, CommandError> {
    Ok(store.lock()?.snapshot())
}

#[tauri::command]
pub fn cmd_draw(
    app: AppHandle,
    window: WebviewWindow,
    store: State<'_, GameStore>,
    persister: State<'_, GamePersister>,
    n: u8,
) -> Result<GameSnapshot, CommandError> {
    require_control_window(&window)?;

    let snapshot = {
        let mut state = store.lock()?;
        state.draw(n)?;
        let snapshot = state.snapshot();
        persister.schedule(state.to_saved());
        snapshot
    };
    broadcast_state(&app, &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub fn cmd_undo(
    app: AppHandle,
    window: WebviewWindow,
    store: State<'_, GameStore>,
    persister: State<'_, GamePersister>,
) -> Result<GameSnapshot, CommandError> {
    require_control_window(&window)?;

    let (snapshot, changed) = {
        let mut state = store.lock()?;
        let changed = state.undo();
        let snapshot = state.snapshot();
        if changed {
            persister.schedule(state.to_saved());
        }
        (snapshot, changed)
    };
    if changed {
        broadcast_state(&app, &snapshot);
    }
    Ok(snapshot)
}

#[tauri::command]
pub fn cmd_reset(
    app: AppHandle,
    window: WebviewWindow,
    store: State<'_, GameStore>,
    persister: State<'_, GamePersister>,
) -> Result<GameSnapshot, CommandError> {
    require_control_window(&window)?;

    let snapshot = {
        let mut state = store.lock()?;
        state.reset();
        let snapshot = state.snapshot();
        persister.schedule(state.to_saved());
        snapshot
    };
    broadcast_state(&app, &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub fn cmd_get_settings(store: State<'_, SettingsStore>) -> Result<Settings, CommandError> {
    Ok(store.get()?)
}

#[tauri::command]
pub fn cmd_set_settings(
    app: AppHandle,
    window: WebviewWindow,
    store: State<'_, SettingsStore>,
    settings: Settings,
) -> Result<Settings, CommandError> {
    require_control_window(&window)?;

    let previous_mode = store.get()?.projection_mode;
    let saved = store.replace(settings)?;
    broadcast_settings(&app, &saved);

    // Cambio modalità con proiezione aperta: si chiude e riapre nella modalità nuova. Lo stato
    // della partita vive altrove (`GameStore`), quindi non viene toccato.
    //
    // La riapertura gira su un thread dedicato: chiudere una finestra e attendere la distruzione
    // dentro il comando bloccherebbe l'event loop della UI (e la finestra non si chiuderebbe mai).
    if previous_mode != saved.projection_mode && windows::is_projection_open(&app) {
        let app_handle = app.clone();
        let mode = saved.projection_mode;
        std::thread::spawn(move || match windows::reopen_projection(&app_handle, mode) {
            Ok(status) => emit_projection_status(&app_handle, &status),
            Err(error) => {
                eprintln!("[projection] riapertura in modalità {mode:?} fallita: {error:?}");
            }
        });
    }

    Ok(saved)
}

#[tauri::command]
pub fn cmd_set_logo(
    app: AppHandle,
    window: WebviewWindow,
    logo: State<'_, LogoStore>,
    settings: State<'_, SettingsStore>,
    path: String,
) -> Result<Settings, CommandError> {
    require_control_window(&window)?;

    let saved = apply_logo(&logo, &settings, Path::new(&path))?;
    broadcast_settings(&app, &saved);
    Ok(saved)
}

#[tauri::command]
pub fn cmd_clear_logo(
    app: AppHandle,
    window: WebviewWindow,
    logo: State<'_, LogoStore>,
    settings: State<'_, SettingsStore>,
) -> Result<Settings, CommandError> {
    require_control_window(&window)?;

    let saved = apply_clear_logo(&logo, &settings)?;
    broadcast_settings(&app, &saved);
    Ok(saved)
}

#[tauri::command]
pub fn cmd_read_logo_data_url(
    logo: State<'_, LogoStore>,
) -> Result<Option<String>, CommandError> {
    Ok(logo.data_url()?)
}

#[tauri::command]
pub fn cmd_get_projection_status(
    app: AppHandle,
    settings: State<'_, SettingsStore>,
) -> Result<ProjectionStatus, CommandError> {
    windows::projection_status(&app, settings.get()?.projection_mode)
}

#[tauri::command]
pub async fn cmd_open_projection(
    app: AppHandle,
    window: WebviewWindow,
    settings: State<'_, SettingsStore>,
) -> Result<ProjectionStatus, CommandError> {
    require_control_window(&window)?;

    // Letto prima dell'`await`: `State` non deve attraversare il punto di sospensione.
    let mode = settings.get()?.projection_mode;

    // La creazione di una webview non può girare sul main thread (su Windows
    // `WebviewWindowBuilder::build()` lì va in deadlock): un comando async verrebbe eseguito su un
    // worker del runtime, che non deve essere bloccato dall'attesa del message pump. Da qui il
    // lavoro passa a un thread del pool blockante.
    let handle = app.clone();
    let status = tauri::async_runtime::spawn_blocking(move || windows::open_projection(&handle, mode))
        .await
        .map_err(|error| CommandError::Window {
            message: format!("creazione della proiezione interrotta: {error}"),
        })??;

    emit_projection_status(&app, &status);
    Ok(status)
}

#[tauri::command]
pub fn cmd_close_projection(
    app: AppHandle,
    window: WebviewWindow,
    settings: State<'_, SettingsStore>,
) -> Result<ProjectionStatus, CommandError> {
    require_control_window(&window)?;

    // Nessun emit qui: la finestra emette `projection:status {open:false}` alla chiusura
    // (`CloseRequested`/`Destroyed`), evitando il doppio evento.
    windows::close_projection(&app, settings.get()?.projection_mode)
}

/// Normalizza il logo scelto e aggiorna `settings.logo_path` (logica dietro `cmd_set_logo`).
///
/// Ordine: si salvano le impostazioni **dopo** aver scritto il file, ma se la persistenza fallisce
/// il file viene riportato allo stato precedente: niente logo nuovo con `logo_path` vecchio (o
/// viceversa) e nessun file orfano a runtime.
fn apply_logo(
    logo: &LogoStore,
    settings: &SettingsStore,
    source: &Path,
) -> Result<Settings, CommandError> {
    let previous = logo.snapshot()?;
    let stored = logo.import(source)?;

    let mut candidate = settings.get()?;
    candidate.logo_path = Some(stored);
    match settings.replace(candidate) {
        Ok(saved) => Ok(saved),
        Err(error) => {
            if let Err(rollback) = logo.restore(previous) {
                eprintln!(
                    "[logo] rollback del file dopo il fallimento delle impostazioni: {rollback}"
                );
            }
            Err(error.into())
        }
    }
}

/// Rimuove il logo normalizzato e azzera `settings.logo_path` (logica dietro `cmd_clear_logo`).
///
/// Stesso principio: se le impostazioni non si salvano, il file rimosso viene ripristinato.
fn apply_clear_logo(logo: &LogoStore, settings: &SettingsStore) -> Result<Settings, CommandError> {
    let previous = logo.snapshot()?;
    logo.clear()?;

    let mut candidate = settings.get()?;
    candidate.logo_path = None;
    match settings.replace(candidate) {
        Ok(saved) => Ok(saved),
        Err(error) => {
            if let Err(rollback) = logo.restore(previous) {
                eprintln!(
                    "[logo] rollback del file dopo il fallimento delle impostazioni: {rollback}"
                );
            }
            Err(error.into())
        }
    }
}

fn require_control_window(window: &WebviewWindow) -> Result<(), CommandError> {
    if window.label() == CONTROL_WINDOW_LABEL {
        return Ok(());
    }
    Err(CommandError::Forbidden {
        message: format!(
            "la finestra '{}' non può mutare lo stato della partita",
            window.label()
        ),
    })
}

// Il broadcast non può far fallire una mutazione già applicata: si logga e si restituisce Ok,
// altrimenti le finestre divergono da uno stato che il backend considera valido.

fn broadcast_state(app: &AppHandle, snapshot: &GameSnapshot) {
    if let Err(error) = app.emit(GAME_STATE_EVENT, snapshot) {
        eprintln!("[ipc] broadcast {GAME_STATE_EVENT} fallito: {error}");
    }
}

fn broadcast_settings(app: &AppHandle, settings: &Settings) {
    if let Err(error) = app.emit(SETTINGS_CHANGED_EVENT, settings) {
        eprintln!("[ipc] broadcast {SETTINGS_CHANGED_EVENT} fallito: {error}");
    }
}

fn emit_projection_status(app: &AppHandle, status: &ProjectionStatus) {
    if let Err(error) = app.emit(PROJECTION_STATUS_EVENT, status) {
        eprintln!("[ipc] broadcast {PROJECTION_STATUS_EVENT} fallito: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::{SettingsStore, SETTINGS_FILE};
    use image::DynamicImage;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn test_dir(name: &str) -> std::path::PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("orologio valido")
            .as_nanos();
        let directory = std::env::temp_dir().join(format!(
            "tombolone-commands-{}-{stamp}-{name}",
            std::process::id()
        ));
        fs::create_dir_all(&directory).expect("directory di test");
        directory
    }

    fn write_png(path: &Path, width: u32, height: u32) {
        let image = image::RgbaImage::from_fn(width, height, |x, _| {
            image::Rgba([(x % 256) as u8, 64, 200, 255])
        });
        DynamicImage::ImageRgba8(image).save(path).expect("fixture PNG");
    }

    #[test]
    fn set_logo_updates_settings_and_serves_data_url() {
        let directory = test_dir("set-logo");
        let source = directory.join("scelto.png");
        write_png(&source, 1200, 600);
        let logo = LogoStore::new(&directory);
        let settings = SettingsStore::load(directory.join(SETTINGS_FILE));

        let saved = apply_logo(&logo, &settings, &source).expect("logo applicato");

        let stored = saved.logo_path.expect("logo_path valorizzato");
        assert!(stored.exists(), "PNG normalizzato scritto su disco");
        assert_eq!(settings.get().expect("stato").logo_path, Some(stored));
        let data_url = logo.data_url().expect("lettura").expect("logo presente");
        assert!(data_url.starts_with("data:image/png;base64,"));
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn clear_logo_removes_file_and_resets_setting() {
        let directory = test_dir("clear-logo");
        let source = directory.join("scelto.png");
        write_png(&source, 64, 64);
        let logo = LogoStore::new(&directory);
        let settings = SettingsStore::load(directory.join(SETTINGS_FILE));
        let saved = apply_logo(&logo, &settings, &source).expect("logo applicato");
        let stored = saved.logo_path.expect("logo_path valorizzato");

        let cleared = apply_clear_logo(&logo, &settings).expect("logo rimosso");

        assert_eq!(cleared.logo_path, None);
        assert_eq!(settings.get().expect("stato").logo_path, None);
        assert!(!stored.exists(), "file logo cancellato");
        assert_eq!(logo.data_url().expect("lettura"), None);
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn set_logo_rolls_back_the_file_when_settings_cannot_be_persisted() {
        let directory = test_dir("logo-rollback");
        // `settings.json` è una directory: la persistenza fallisce dopo la scrittura del logo.
        fs::create_dir(directory.join(SETTINGS_FILE)).expect("directory al posto del file");
        let settings = SettingsStore::load(directory.join(SETTINGS_FILE));
        let logo = LogoStore::new(&directory);
        let source = directory.join("scelto.png");
        write_png(&source, 32, 32);

        let error = apply_logo(&logo, &settings, &source).expect_err("persistenza fallita");

        assert!(matches!(error, CommandError::Internal { .. }));
        assert!(
            !directory.join(crate::logo::LOGO_FILE).exists(),
            "il logo importato deve essere rimosso dal rollback"
        );
        assert_eq!(logo.data_url().expect("lettura"), None);
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn invalid_logo_keeps_settings_unchanged() {
        let directory = test_dir("invalid-logo");
        let source = directory.join("finto.png");
        fs::write(&source, b"byte non decodificabili").expect("fixture");
        let logo = LogoStore::new(&directory);
        let settings = SettingsStore::load(directory.join(SETTINGS_FILE));

        let error = apply_logo(&logo, &settings, &source).expect_err("logo non valido");

        assert!(matches!(error, CommandError::InvalidLogo { .. }));
        assert_eq!(settings.get().expect("stato").logo_path, None, "settings invariati");
        assert_eq!(logo.data_url().expect("lettura"), None);
        fs::remove_dir_all(directory).expect("cleanup");
    }
}
