//! Ciclo di vita della finestra "projection": creazione, copertura del monitor, chiusura.

use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::commands::CommandError;
use crate::events::PROJECTION_STATUS_EVENT;
use crate::monitor::{choose_projection_monitor, MonitorInfo};

pub const PROJECTION_LABEL: &str = "projection";
/// Entry Vite della proiezione, relativa a `frontendDist`.
pub const PROJECTION_ENTRY: &str = "projection.html";
const PROJECTION_TITLE: &str = "Tombolone — Proiezione";
const FALLBACK_WIDTH: f64 = 1280.0;
const FALLBACK_HEIGHT: f64 = 720.0;

#[derive(Debug, Clone, Serialize)]
pub struct ProjectionStatus {
    pub open: bool,
    pub monitor: Option<String>,
    /// `true` quando era disponibile un solo schermo e la finestra non è a copertura totale.
    pub fallback: bool,
}

/// Apre la proiezione. Idempotente: se la finestra esiste la riporta in primo piano.
pub fn open_projection(app: &AppHandle) -> Result<ProjectionStatus, CommandError> {
    if let Some(window) = app.get_webview_window(PROJECTION_LABEL) {
        // Doppio click su "Apri proiezione": niente seconde finestre, solo focus.
        match window.show().and_then(|()| window.set_focus()) {
            Ok(()) => {
                return Ok(ProjectionStatus {
                    open: true,
                    monitor: window
                        .current_monitor()?
                        .and_then(|monitor| monitor.name().cloned()),
                    fallback: is_single_screen(app),
                });
            }
            // Finestra già in chiusura: si prosegue con la ricreazione (con retry).
            Err(error) => eprintln!(
                "[projection] finestra esistente non riutilizzabile ({error}); la ricreo"
            ),
        }
    }

    match resolve_target_monitor(app)? {
        Some(monitor) => {
            let scale = monitor.scale_factor();
            let position = monitor.position();
            let size = monitor.size();

            let window = build_projection_window(app, |builder| {
                builder
                    .title(PROJECTION_TITLE)
                    .decorations(false)
                    .resizable(false)
                    .skip_taskbar(true)
                    // Il flash bianco si evita mostrando la finestra solo dopo il primo paint.
                    .visible(false)
                    // Il builder accetta unità LOGICHE: a DPI 125/150% la posizione fisica va
                    // divisa per lo scale factor, altrimenti la finestra sborda dal monitor.
                    .position(position.x as f64 / scale, position.y as f64 / scale)
                    .inner_size(size.width as f64 / scale, size.height as f64 / scale)
            })?;

            watch_projection_lifecycle(app, &window);
            cover_monitor(&window, &monitor)?;
            window.show()?;
            window.set_focus()?;

            Ok(ProjectionStatus {
                open: true,
                monitor: monitor.name().cloned(),
                fallback: false,
            })
        }
        None => {
            // Fallback single-monitor: finestra normale, non fullscreen, così l'utente può
            // spostarla/chiuderla. La UI di controllo riceve `fallback: true` e avvisa.
            println!(
                "[projection] nessun secondo monitor: fallback finestra {FALLBACK_WIDTH}x{FALLBACK_HEIGHT} centrata"
            );
            let window = build_projection_window(app, |builder| {
                builder
                    .title(PROJECTION_TITLE)
                    .inner_size(FALLBACK_WIDTH, FALLBACK_HEIGHT)
                    .center()
                    .visible(false)
            })?;

            watch_projection_lifecycle(app, &window);
            window.show()?;
            window.set_focus()?;

            Ok(ProjectionStatus {
                open: true,
                monitor: None,
                fallback: true,
            })
        }
    }
}

/// Stato corrente della proiezione, ricostruito dallo stato reale delle finestre/monitor.
/// Serve alla proiezione per conoscere il proprio contesto all'avvio (l'evento broadcast al
/// momento dell'apertura può arrivare prima che la webview sia in ascolto).
pub fn projection_status(app: &AppHandle) -> Result<ProjectionStatus, CommandError> {
    let window = app.get_webview_window(PROJECTION_LABEL);
    let monitor = match &window {
        Some(window) => window
            .current_monitor()?
            .and_then(|monitor| monitor.name().cloned()),
        None => None,
    };

    Ok(ProjectionStatus {
        open: window.is_some(),
        monitor,
        fallback: window.is_some() && is_single_screen(app),
    })
}

/// Chiude la proiezione se esiste. Idempotente: nessun errore se la finestra non c'è.
pub fn close_projection(app: &AppHandle) -> Result<ProjectionStatus, CommandError> {
    if let Some(window) = app.get_webview_window(PROJECTION_LABEL) {
        window.close()?;
    }
    Ok(ProjectionStatus {
        open: false,
        monitor: None,
        fallback: false,
    })
}

/// Crea la finestra di proiezione; se il label è ancora occupato da una finestra in chiusura
/// riprova brevemente invece di fallire subito.
fn build_projection_window(
    app: &AppHandle,
    configure: impl Fn(WebviewWindowBuilder<'_, tauri::Wry, AppHandle>) -> WebviewWindowBuilder<'_, tauri::Wry, AppHandle>,
) -> Result<WebviewWindow, CommandError> {
    const ATTEMPTS: usize = 4;
    let mut last_error: Option<tauri::Error> = None;

    for attempt in 0..ATTEMPTS {
        let builder = WebviewWindowBuilder::new(
            app,
            PROJECTION_LABEL,
            WebviewUrl::App(PROJECTION_ENTRY.into()),
        );
        match configure(builder).build() {
            Ok(window) => return Ok(window),
            Err(error) => {
                last_error = Some(error);
                if attempt + 1 < ATTEMPTS {
                    std::thread::sleep(Duration::from_millis(120));
                }
            }
        }
    }

    Err(last_error.map(CommandError::from).unwrap_or_else(|| CommandError::Window {
        message: "creazione della finestra di proiezione fallita".to_string(),
    }))
}

/// Chiusura (manuale o da comando) della proiezione: il controllo torna "Proiezione chiusa".
///
/// `CloseRequested` e `Destroyed` possono arrivare entrambi: si emette una volta sola. L'evento
/// serve a coprire anche la chiusura nativa, dove nessun comando IPC viene invocato.
fn watch_projection_lifecycle(app: &AppHandle, window: &WebviewWindow) {
    let app_handle = app.clone();
    let already_emitted = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));

    window.on_window_event(move |event| {
        let closing = matches!(
            event,
            tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed
        );
        if !closing || already_emitted.swap(true, std::sync::atomic::Ordering::SeqCst) {
            return;
        }

        let status = ProjectionStatus {
            open: false,
            monitor: None,
            fallback: false,
        };
        if let Err(error) = app_handle.emit(PROJECTION_STATUS_EVENT, &status) {
            eprintln!("[projection] emit {PROJECTION_STATUS_EVENT} su chiusura fallito: {error}");
        }
    });
}

fn resolve_target_monitor(app: &AppHandle) -> Result<Option<Monitor>, CommandError> {
    let monitors = app.available_monitors()?;
    let primary = app.primary_monitor()?;
    let primary_name = primary.as_ref().and_then(|monitor| monitor.name().cloned());

    let infos: Vec<MonitorInfo> = monitors
        .iter()
        .map(|monitor| MonitorInfo {
            name: monitor.name().cloned(),
            is_primary: is_same_monitor(primary.as_ref(), monitor),
        })
        .collect();

    Ok(choose_projection_monitor(&infos, primary_name.as_deref())
        .and_then(|index| monitors.get(index).cloned()))
}

fn is_same_monitor(primary: Option<&Monitor>, candidate: &Monitor) -> bool {
    match primary {
        Some(primary) => primary.position() == candidate.position() && primary.size() == candidate.size(),
        None => false,
    }
}

fn is_single_screen(app: &AppHandle) -> bool {
    app.available_monitors()
        .map(|monitors| monitors.len() < 2)
        .unwrap_or(true)
}

/// Porta la finestra a copertura esatta del monitor scelto.
fn cover_monitor(window: &WebviewWindow, monitor: &Monitor) -> Result<(), CommandError> {
    let position = monitor.position();
    let size = monitor.size();

    // Coordinate fisiche: il rect logico calcolato dal builder può essere arrotondato a DPI > 100%.
    window.set_position(PhysicalPosition::new(position.x, position.y))?;
    window.set_size(PhysicalSize::new(size.width, size.height))?;

    #[cfg(not(target_os = "macos"))]
    {
        // Windows: fullscreen nativo con finestra borderless, nessuno Space da creare.
        window.set_fullscreen(true)?;
    }

    // macOS: NIENTE `set_fullscreen`. Il fullscreen nativo crea un nuovo Space con animazione:
    // sul proiettore si traduce in schermo nero di transizione e rischio di finire sullo Space
    // sbagliato. Si usa quindi una finestra borderless che copre il rect del monitor.
    // Limite noto: la menu bar resta disegnata sopra; l'alternativa documentata, se serve
    // coprirla, è `set_simple_fullscreen(true)` (non crea uno Space).
    Ok(())
}
