//! Nomi degli eventi broadcast tra backend e webview (unica fonte di verità).

/// Stato completo della partita.
pub const GAME_STATE_EVENT: &str = "game:state";
/// Stato della finestra di proiezione (aperta/chiusa, monitor, fallback).
pub const PROJECTION_STATUS_EVENT: &str = "projection:status";
/// Impostazioni salvate.
pub const SETTINGS_CHANGED_EVENT: &str = "settings:changed";
/// Errore di persistenza da mostrare all'utente (una volta per messaggio distinto).
pub const PERSIST_ERROR_EVENT: &str = "persist:error";
