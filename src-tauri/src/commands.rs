//! Comandi IPC.
//!
//! Il confine IPC è input non fidato: i comandi rivalidano i numeri e accettano mutazioni solo
//! dalla finestra di controllo. La proiezione è di sola lettura per costruzione.

use serde::Serialize;
use tauri::{AppHandle, Emitter, State, WebviewWindow};

use crate::game::{GameError, GameSnapshot, GameStore, StorePoisoned};
use crate::settings::{Settings, SettingsError, SettingsStore};
use crate::windows::{self, ProjectionStatus};

/// Evento broadcast con lo stato completo della partita (tutte le webview).
pub const GAME_STATE_EVENT: &str = "game:state";
/// Evento con lo stato della finestra di proiezione (aperta/chiusa, monitor, fallback).
pub const PROJECTION_STATUS_EVENT: &str = "projection:status";
/// Evento broadcast con le impostazioni salvate.
pub const SETTINGS_CHANGED_EVENT: &str = "settings:changed";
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
    n: u8,
) -> Result<GameSnapshot, CommandError> {
    require_control_window(&window)?;

    let snapshot = {
        let mut state = store.lock()?;
        state.draw(n)?;
        state.snapshot()
    };
    broadcast_state(&app, &snapshot)?;
    Ok(snapshot)
}

#[tauri::command]
pub fn cmd_undo(
    app: AppHandle,
    window: WebviewWindow,
    store: State<'_, GameStore>,
) -> Result<GameSnapshot, CommandError> {
    require_control_window(&window)?;

    let (snapshot, changed) = {
        let mut state = store.lock()?;
        let changed = state.undo();
        (state.snapshot(), changed)
    };
    if changed {
        broadcast_state(&app, &snapshot)?;
    }
    Ok(snapshot)
}

#[tauri::command]
pub fn cmd_reset(
    app: AppHandle,
    window: WebviewWindow,
    store: State<'_, GameStore>,
) -> Result<GameSnapshot, CommandError> {
    require_control_window(&window)?;

    let snapshot = {
        let mut state = store.lock()?;
        state.reset();
        state.snapshot()
    };
    broadcast_state(&app, &snapshot)?;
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

    let saved = store.replace(settings)?;
    app.emit(SETTINGS_CHANGED_EVENT, &saved)
        .map_err(|error| CommandError::Internal {
            message: format!("broadcast {SETTINGS_CHANGED_EVENT} fallito: {error}"),
        })?;
    Ok(saved)
}

#[tauri::command]
pub fn cmd_get_projection_status(app: AppHandle) -> Result<ProjectionStatus, CommandError> {
    windows::projection_status(&app)
}

#[tauri::command]
pub fn cmd_open_projection(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<ProjectionStatus, CommandError> {
    require_control_window(&window)?;

    let status = windows::open_projection(&app)?;
    emit_projection_status(&app, &status)?;
    Ok(status)
}

#[tauri::command]
pub fn cmd_close_projection(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<ProjectionStatus, CommandError> {
    require_control_window(&window)?;

    let status = windows::close_projection(&app)?;
    emit_projection_status(&app, &status)?;
    Ok(status)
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

fn broadcast_state(app: &AppHandle, snapshot: &GameSnapshot) -> Result<(), CommandError> {
    app.emit(GAME_STATE_EVENT, snapshot)
        .map_err(|error| CommandError::Internal {
            message: format!("broadcast {GAME_STATE_EVENT} fallito: {error}"),
        })
}

fn emit_projection_status(
    app: &AppHandle,
    status: &ProjectionStatus,
) -> Result<(), CommandError> {
    app.emit(PROJECTION_STATUS_EVENT, status)
        .map_err(|error| CommandError::Internal {
            message: format!("broadcast {PROJECTION_STATUS_EVENT} fallito: {error}"),
        })
}
