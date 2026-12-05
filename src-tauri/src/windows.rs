//! Ciclo di vita della finestra "projection": creazione, copertura del monitor, chiusura.

use std::sync::{mpsc, OnceLock};
use std::thread::ThreadId;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::commands::CommandError;
use crate::events::PROJECTION_STATUS_EVENT;
use crate::monitor::{choose_projection_monitor, MonitorInfo};
use crate::settings::ProjectionMode;

pub const PROJECTION_LABEL: &str = "projection";
/// Entry Vite della proiezione, relativa a `frontendDist`.
pub const PROJECTION_ENTRY: &str = "projection.html";
const PROJECTION_TITLE: &str = "Tombolone — Proiezione";
const FALLBACK_WIDTH: f64 = 1280.0;
const FALLBACK_HEIGHT: f64 = 720.0;
/// In modalità finestra la proiezione occupa il 70% del monitor scelto.
pub const WINDOWED_RATIO: f64 = 0.7;
/// Sotto questa dimensione (unità logiche) il tabellone non è più leggibile: il builder la impone.
pub const WINDOWED_MIN_WIDTH: f64 = 800.0;
pub const WINDOWED_MIN_HEIGHT: f64 = 600.0;
/// Tolleranza (px fisici) tra rect richiesto e rect reale: a DPI non interi (125/150%) `outer_*`
/// può riportare 1–2 px di differenza dopo la conversione logica→fisica.
const PROJECTION_RECT_TOLERANCE: i64 = 2;
/// Attesa massima del chiamante mentre il main thread crea la finestra di proiezione.
const MAIN_THREAD_TIMEOUT: Duration = Duration::from_secs(10);

/// Thread principale dell'app, registrato da `remember_main_thread` all'avvio.
static MAIN_THREAD_ID: OnceLock<ThreadId> = OnceLock::new();

#[derive(Debug, Clone, Serialize)]
pub struct ProjectionStatus {
    pub open: bool,
    pub monitor: Option<String>,
    /// `true` quando era disponibile un solo schermo e la finestra non è a copertura totale.
    pub fallback: bool,
    pub mode: ProjectionMode,
    /// Sulle finestre esistenti è lo stato reale (`is_resizable`), altrimenti deriva dalla modalità.
    pub resizable: bool,
}

impl ProjectionStatus {
    fn closed(mode: ProjectionMode) -> Self {
        Self {
            open: false,
            monitor: None,
            fallback: false,
            mode,
            resizable: mode == ProjectionMode::Windowed,
        }
    }
}

/// Geometria (unità LOGICHE) della proiezione in modalità finestra.
///
/// Regole: 70% del monitor, minimo 800×600, centrata sul monitor di destinazione e clampata al suo
/// rect (un monitor più piccolo del minimo non deve produrre coordinate fuori schermo).
pub fn windowed_geometry(
    monitor_position: (i32, i32),
    monitor_size: (u32, u32),
    scale_factor: f64,
) -> WindowedGeometry {
    let scale = if scale_factor > 0.0 { scale_factor } else { 1.0 };
    let monitor_width = monitor_size.0 as f64 / scale;
    let monitor_height = monitor_size.1 as f64 / scale;
    let monitor_x = monitor_position.0 as f64 / scale;
    let monitor_y = monitor_position.1 as f64 / scale;

    let width = (monitor_width * WINDOWED_RATIO)
        .max(WINDOWED_MIN_WIDTH)
        .min(monitor_width);
    let height = (monitor_height * WINDOWED_RATIO)
        .max(WINDOWED_MIN_HEIGHT)
        .min(monitor_height);

    let centered_x = monitor_x + (monitor_width - width) / 2.0;
    let centered_y = monitor_y + (monitor_height - height) / 2.0;

    WindowedGeometry {
        x: centered_x.clamp(monitor_x, (monitor_x + monitor_width - width).max(monitor_x)),
        y: centered_y.clamp(monitor_y, (monitor_y + monitor_height - height).max(monitor_y)),
        width,
        height,
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct WindowedGeometry {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Apre la proiezione nella modalità richiesta. Idempotente: se la finestra esiste la riporta in
/// primo piano (il cambio di modalità passa da `reopen_projection`).
pub fn open_projection(
    app: &AppHandle,
    mode: ProjectionMode,
) -> Result<ProjectionStatus, CommandError> {
    open_projection_on_main_thread(app, mode, true)
}

/// Apre la proiezione sul thread principale.
///
/// `reopen_projection` gira su un thread dedicato (un comando IPC non può bloccare l'event loop
/// in attesa della chiusura) e da lì la creazione di una webview non è affidabile: va rimandata
/// al main thread. Se il chiamante è già il main thread (comandi IPC sincroni) il lavoro prosegue
/// inline, senza rimandarlo all'event loop.
fn open_projection_on_main_thread(
    app: &AppHandle,
    mode: ProjectionMode,
    take_focus: bool,
) -> Result<ProjectionStatus, CommandError> {
    let handle = app.clone();
    // Il risultato interno (`Result<ProjectionStatus, _>`) è già il tipo di ritorno: `?` estrae
    // solo l'errore del passaggio al main thread (timeout).
    run_on_main_thread(app, move || {
        open_projection_with_focus(&handle, mode, take_focus)
    })?
}

/// Registra il thread chiamante come main thread dell'app (da chiamare in `lib::run`).
pub fn remember_main_thread() {
    let _ = MAIN_THREAD_ID.set(std::thread::current().id());
}

/// Esegue `f` sul thread principale e ne attende il risultato, con timeout esplicito.
///
/// Se il chiamante è già il main thread `f` viene eseguita inline: rimandarla all'event loop
/// bloccherebbe il chiamante in un deadlock fino al timeout (i comandi IPC sincroni girano lì).
/// Stessa scelta quando il main thread non è ancora registrato: senza un id di riferimento non si
/// può né riconoscere il chiamante né garantirsi che l'event loop sia in grado di servire il
/// lavoro, quindi eseguire inline è il fallback sicuro.
fn run_on_main_thread<T: Send + 'static>(
    app: &AppHandle,
    f: impl FnOnce() -> T + Send + 'static,
) -> Result<T, CommandError> {
    match MAIN_THREAD_ID.get() {
        Some(main_thread) if *main_thread == std::thread::current().id() => return Ok(f()),
        Some(_) => {}
        None => return Ok(f()),
    }

    let (sender, receiver) = mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = sender.send(f());
    })?;
    receiver
        .recv_timeout(MAIN_THREAD_TIMEOUT)
        .map_err(|_| CommandError::Window {
            message: "la finestra di proiezione non ha risposto entro 10 secondi".to_string(),
        })
}

/// `take_focus = false` serve alla riapertura dopo un cambio impostazioni: l'utente sta lavorando
/// nel drawer del controllo e non va portato sul proiettore.
fn open_projection_with_focus(
    app: &AppHandle,
    mode: ProjectionMode,
    take_focus: bool,
) -> Result<ProjectionStatus, CommandError> {
    if let Some(window) = app.get_webview_window(PROJECTION_LABEL) {
        // Finestra rimasta nascosta (build `visible(false)` mai mostrato o chiusura interrotta):
        // il vecchio ramo faceva solo show/set_focus e dichiarava `open: true`, quindi il click
        // sembrava non fare nulla.
        let hidden = !window.is_visible().unwrap_or(true);
        // Doppio click su "Apri proiezione": niente seconde finestre, solo focus. Il focus è
        // separato dallo `show()`: se fallisce la finestra è comunque a schermo e resta valida.
        let shown = window.show();
        match shown {
            Ok(()) => {
                if take_focus
                    && let Err(error) = window.set_focus()
                {
                    eprintln!("[projection] focus sulla proiezione non riuscito: {error}");
                }
                let mut restored = hidden;
                // In modalità finestra la geometria è dell'utente: non va forzata al monitor.
                if mode == ProjectionMode::Fullscreen {
                    // Monitor ricalcolato: può essere cambiato dall'ultima apertura.
                    match resolve_target_monitor(app) {
                        Ok(Some(monitor)) => {
                            if hidden
                                && let Err(error) = cover_monitor(&window, &monitor)
                            {
                                eprintln!(
                                    "[projection] copertura del monitor fallita: {error:?}"
                                );
                            }
                            match ensure_projection_geometry(&window, &monitor) {
                                Ok(true) => {}
                                Ok(false) => restored = true,
                                Err(error) => {
                                    eprintln!(
                                        "[projection] verifica geometria fallita: {error:?}"
                                    )
                                }
                            }
                        }
                        Ok(None) => {}
                        Err(error) => eprintln!(
                            "[projection] monitor di destinazione non risolto: {error:?}"
                        ),
                    }
                }
                if restored {
                    println!(
                        "[projection] finestra esistente ripristinata (era nascosta: {})",
                        hidden
                    );
                }
                // La finestra è già a schermo: da qui in poi niente `Err`, altrimenti la UI
                // mostrerebbe "proiezione chiusa" con la proiezione visibile. Gli errori di
                // geometria/monitor restano nel log, lo stato riportato è quello reale.
                return Ok(ProjectionStatus {
                    open: true,
                    monitor: window
                        .current_monitor()
                        .ok()
                        .flatten()
                        .and_then(|monitor| monitor.name().cloned()),
                    fallback: is_single_screen(app),
                    mode,
                    resizable: window.is_resizable().unwrap_or(mode == ProjectionMode::Windowed),
                });
            }
            // Finestra già in chiusura: si prosegue con la ricreazione (con retry).
            Err(error) => eprintln!(
                "[projection] finestra esistente non riutilizzabile ({error}); la ricreo"
            ),
        }
    }

    if mode == ProjectionMode::Windowed {
        return open_windowed_projection(app, take_focus);
    }

    match resolve_target_monitor(app)? {
        Some(monitor) => {
            let window = build_projection_window(app, |builder| {
                let builder = builder
                    .title(PROJECTION_TITLE)
                    .decorations(false)
                    .resizable(false)
                    .skip_taskbar(true)
                    // Il flash bianco si evita mostrando la finestra solo dopo il primo paint.
                    .visible(false);
                match builder_cover_geometry(&monitor) {
                    Some((x, y, width, height)) => builder.position(x, y).inner_size(width, height),
                    None => builder,
                }
            })?;

            watch_projection_lifecycle(app, &window, ProjectionMode::Fullscreen);
            // Ordine deterministico: fullscreen off (Windows) + rect fisico, show, poi verifica
            // (con riapplicazione una volta) della copertura esatta del monitor.
            cover_monitor(&window, &monitor)?;
            window.show()?;
            // Copertura non confermata: la finestra è comunque a schermo, quindi si prosegue; il
            // dettaglio del rect atteso/ottenuto è già nel log di `ensure_projection_geometry`.
            // Anche un errore di lettura della geometria non deve far credere alla UI che la
            // proiezione sia chiusa mentre è visibile.
            match ensure_projection_geometry(&window, &monitor) {
                Ok(true) => {}
                Ok(false) => {
                    eprintln!("[projection] copertura monitor non confermata dopo il riapplico")
                }
                Err(error) => {
                    eprintln!("[projection] verifica geometria fallita: {error:?}")
                }
            }
            if take_focus {
                window.set_focus()?;
            }

            Ok(ProjectionStatus {
                open: true,
                monitor: monitor.name().cloned(),
                fallback: false,
                mode: ProjectionMode::Fullscreen,
                resizable: false,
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

            watch_projection_lifecycle(app, &window, ProjectionMode::Fullscreen);
            window.show()?;
            if take_focus {
                window.set_focus()?;
            }

            Ok(ProjectionStatus {
                open: true,
                monitor: None,
                fallback: true,
                mode: ProjectionMode::Fullscreen,
                resizable: false,
            })
        }
    }
}

/// Modalità finestra: decorazioni native, ridimensionabile, 70% del monitor scelto (o del primario
/// se non c'è un secondo schermo). Nessuna copertura totale e nessun fullscreen.
fn open_windowed_projection(
    app: &AppHandle,
    take_focus: bool,
) -> Result<ProjectionStatus, CommandError> {
    let target = resolve_target_monitor(app)?;
    let geometry_monitor = match target.clone() {
        Some(monitor) => Some(monitor),
        None => app.primary_monitor()?,
    };
    let monitor_name = geometry_monitor
        .as_ref()
        .and_then(|monitor| monitor.name().cloned());

    let window = build_projection_window(app, |builder| {
        let builder = builder
            .title(PROJECTION_TITLE)
            .decorations(true)
            .resizable(true)
            .skip_taskbar(false)
            .min_inner_size(WINDOWED_MIN_WIDTH, WINDOWED_MIN_HEIGHT)
            .visible(false);

        match &geometry_monitor {
            Some(monitor) => {
                let geometry = windowed_geometry(
                    (monitor.position().x, monitor.position().y),
                    (monitor.size().width, monitor.size().height),
                    monitor.scale_factor(),
                );
                builder
                    .position(geometry.x, geometry.y)
                    .inner_size(geometry.width, geometry.height)
            }
            // Nessun monitor interrogabile: finestra di ripiego centrata dal sistema.
            None => builder
                .inner_size(FALLBACK_WIDTH, FALLBACK_HEIGHT)
                .center(),
        }
    })?;

    watch_projection_lifecycle(app, &window, ProjectionMode::Windowed);
    window.show()?;
    if take_focus {
        window.set_focus()?;
    }

    Ok(ProjectionStatus {
        open: true,
        monitor: monitor_name,
        fallback: is_single_screen(app),
        mode: ProjectionMode::Windowed,
        resizable: true,
    })
}

/// `true` se la finestra di proiezione esiste in questo momento.
pub fn is_projection_open(app: &AppHandle) -> bool {
    app.get_webview_window(PROJECTION_LABEL).is_some()
}

/// Chiude e riapre la proiezione nella nuova modalità (usato al cambio `projection_mode`).
pub fn reopen_projection(
    app: &AppHandle,
    mode: ProjectionMode,
) -> Result<ProjectionStatus, CommandError> {
    if let Some(window) = app.get_webview_window(PROJECTION_LABEL) {
        window.close()?;
        wait_until_closed(app, Duration::from_millis(2000));

        if let Some(window) = app.get_webview_window(PROJECTION_LABEL) {
            // La chiusura ordinata non è bastata: distruzione esplicita, poi si riprova.
            eprintln!("[projection] finestra ancora presente dopo close(); la distruggo");
            let _ = window.destroy();
            wait_until_closed(app, Duration::from_millis(1000));
        }
    }

    // Riapertura da cambio impostazioni: il focus resta nel controllo. `show()` porta comunque
    // la finestra in primo piano su macOS, quindi si riattiva esplicitamente la finestra di
    // controllo (l'utente sta lavorando nel drawer).
    let status = open_projection_on_main_thread(app, mode, false)?;
    if let Some(control) = app.get_webview_window(crate::commands::CONTROL_WINDOW_LABEL) {
        let _ = control.set_focus();
    }
    Ok(status)
}

fn wait_until_closed(app: &AppHandle, timeout: Duration) {
    let deadline = std::time::Instant::now() + timeout;
    while app.get_webview_window(PROJECTION_LABEL).is_some()
        && std::time::Instant::now() < deadline
    {
        std::thread::sleep(Duration::from_millis(40));
    }
}

/// Stato corrente della proiezione, ricostruito dallo stato reale delle finestre/monitor.
/// Serve alla proiezione per conoscere il proprio contesto all'avvio (l'evento broadcast al
/// momento dell'apertura può arrivare prima che la webview sia in ascolto).
pub fn projection_status(
    app: &AppHandle,
    mode: ProjectionMode,
) -> Result<ProjectionStatus, CommandError> {
    let window = app.get_webview_window(PROJECTION_LABEL);
    let monitor = match &window {
        Some(window) => window
            .current_monitor()?
            .and_then(|monitor| monitor.name().cloned()),
        None => None,
    };
    let resizable = match &window {
        Some(window) => window.is_resizable()?,
        None => mode == ProjectionMode::Windowed,
    };

    Ok(ProjectionStatus {
        open: window.is_some(),
        monitor,
        fallback: window.is_some() && is_single_screen(app),
        mode,
        resizable,
    })
}

/// Chiude la proiezione se esiste. Idempotente: nessun errore se la finestra non c'è.
pub fn close_projection(
    app: &AppHandle,
    mode: ProjectionMode,
) -> Result<ProjectionStatus, CommandError> {
    if let Some(window) = app.get_webview_window(PROJECTION_LABEL) {
        window.close()?;
    }
    Ok(ProjectionStatus::closed(mode))
}

/// Geometria iniziale del builder per la copertura del monitor.
///
/// macOS: il builder accetta unità LOGICHE, quindi la posizione fisica va divisa per lo scale
/// factor (comportamento storico, invariato).
/// Windows: nessuna geometria logica in build; dopo il build si applicano SOLO unità fisiche
/// (`cover_monitor`), evitando il doppio sistema di coordinate che a DPI > 100% faceva sbordare
/// la finestra dal monitor.
fn builder_cover_geometry(monitor: &Monitor) -> Option<(f64, f64, f64, f64)> {
    #[cfg(target_os = "macos")]
    {
        let scale = monitor.scale_factor();
        let position = monitor.position();
        let size = monitor.size();
        Some((
            position.x as f64 / scale,
            position.y as f64 / scale,
            size.width as f64 / scale,
            size.height as f64 / scale,
        ))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = monitor;
        None
    }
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
fn watch_projection_lifecycle(
    app: &AppHandle,
    window: &WebviewWindow,
    mode: ProjectionMode,
) {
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

        let status = ProjectionStatus::closed(mode);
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

/// Porta la finestra a copertura esatta del monitor scelto, in unità FISICHE.
fn cover_monitor(window: &WebviewWindow, monitor: &Monitor) -> Result<(), CommandError> {
    let position = monitor.position();
    let size = monitor.size();

    #[cfg(target_os = "windows")]
    {
        // Windows: NIENTE fullscreen nativo. Su una finestra borderless creata `visible(false)`
        // (`decorations(false)`, `skip_taskbar(true)`) lasciava la finestra invisibile, non
        // attivabile e a volte sul monitor sbagliato. Si esce da un eventuale fullscreen ereditato
        // e si copre lo schermo col solo rect fisico.
        window.set_fullscreen(false)?;
    }

    // Coordinate fisiche: il rect logico calcolato dal builder può essere arrotondato a DPI > 100%.
    window.set_position(PhysicalPosition::new(position.x, position.y))?;
    window.set_size(PhysicalSize::new(size.width, size.height))?;

    #[cfg(target_os = "windows")]
    {
        // Senza fullscreen nativo la taskbar (always-on-top) può coprire la proiezione: la finestra
        // borderless va quindi tenuta sopra le altre finestre.
        window.set_always_on_top(true)?;
    }

    // macOS: NIENTE `set_fullscreen`. Il fullscreen nativo crea un nuovo Space con animazione:
    // sul proiettore si traduce in schermo nero di transizione e rischio di finire sullo Space
    // sbagliato. Si usa quindi una finestra borderless che copre il rect del monitor.
    // Limite noto: la menu bar resta disegnata sopra; l'alternativa documentata, se serve
    // coprirla, è `set_simple_fullscreen(true)` (non crea uno Space).
    Ok(())
}

/// Verifica la copertura esatta del monitor dopo `show()` e riapplica la geometria una volta se
/// serve (Windows può arrotondare posizione/dimensione a DPI non interi).
///
/// Ritorna `false` solo se, dopo la riapplicazione, la finestra non copre ancora il monitor.
fn ensure_projection_geometry(
    window: &WebviewWindow,
    monitor: &Monitor,
) -> Result<bool, CommandError> {
    let target_position = monitor.position();
    let target_size = monitor.size();
    let target_position = (target_position.x, target_position.y);
    let target_size = (target_size.width, target_size.height);

    if outer_rect_matches(window, target_position, target_size)? {
        return Ok(true);
    }

    window.set_position(PhysicalPosition::new(target_position.0, target_position.1))?;
    window.set_size(PhysicalSize::new(target_size.0, target_size.1))?;

    if outer_rect_matches(window, target_position, target_size)? {
        println!(
            "[projection] geometria corretta: {}x{} @ {},{}",
            target_size.0, target_size.1, target_position.0, target_position.1
        );
        return Ok(true);
    }

    let current_position = window.outer_position()?;
    let current_size = window.outer_size()?;
    eprintln!(
        "[projection] verifica geometria fallita: atteso {}x{} @ {},{} — ottenuto {}x{} @ {},{}",
        target_size.0,
        target_size.1,
        target_position.0,
        target_position.1,
        current_size.width,
        current_size.height,
        current_position.x,
        current_position.y
    );
    Ok(false)
}

fn outer_rect_matches(
    window: &WebviewWindow,
    monitor_position: (i32, i32),
    monitor_size: (u32, u32),
) -> Result<bool, CommandError> {
    let position = window.outer_position()?;
    let size = window.outer_size()?;
    Ok(projection_rect_matches(
        (position.x, position.y),
        (size.width, size.height),
        monitor_position,
        monitor_size,
    ))
}

/// Confronto tra rect reale della finestra e rect fisico del monitor.
///
/// La tolleranza assorbe l'arrotondamento dei DPI non interi; differenze più grandi significano
/// che la finestra non copre il monitor (es. coordinate logiche usate al posto di quelle fisiche).
pub fn projection_rect_matches(
    window_position: (i32, i32),
    window_size: (u32, u32),
    monitor_position: (i32, i32),
    monitor_size: (u32, u32),
) -> bool {
    let close = |left: i64, right: i64| (left - right).abs() <= PROJECTION_RECT_TOLERANCE;
    close(window_position.0.into(), monitor_position.0.into())
        && close(window_position.1.into(), monitor_position.1.into())
        && close(window_size.0.into(), monitor_size.0.into())
        && close(window_size.1.into(), monitor_size.1.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn assert_close(actual: f64, expected: f64) {
        assert!(
            (actual - expected).abs() < 0.01,
            "atteso {expected}, ottenuto {actual}"
        );
    }

    #[test]
    fn windowed_geometry_is_seventy_percent_and_centered() {
        let geometry = windowed_geometry((0, 0), (1920, 1080), 1.0);

        assert_close(geometry.width, 1344.0);
        assert_close(geometry.height, 756.0);
        assert_close(geometry.x, 288.0);
        assert_close(geometry.y, 162.0);
    }

    #[test]
    fn windowed_geometry_keeps_the_minimum_size() {
        let geometry = windowed_geometry((0, 0), (1024, 600), 1.0);

        assert_close(geometry.width, WINDOWED_MIN_WIDTH);
        assert_close(geometry.height, WINDOWED_MIN_HEIGHT);
        assert_close(geometry.x, 112.0);
        assert_close(geometry.y, 0.0);
    }

    #[test]
    fn windowed_geometry_is_relative_to_the_chosen_monitor() {
        // Secondo monitor a destra del primario: la finestra deve restare su quello.
        let geometry = windowed_geometry((1920, 0), (1920, 1080), 1.0);

        assert_close(geometry.x, 2208.0);
        assert_close(geometry.y, 162.0);
    }

    #[test]
    fn windowed_geometry_uses_logical_units_on_retina() {
        // 2560×1440 fisici a scale 2 = 1280×720 logici.
        let geometry = windowed_geometry((0, 0), (2560, 1440), 2.0);

        assert_close(geometry.width, 896.0);
        assert_close(geometry.height, 600.0);
        assert_close(geometry.x, 192.0);
        assert_close(geometry.y, 60.0);
    }

    #[test]
    fn windowed_geometry_falls_back_to_scale_one_on_invalid_scale() {
        let geometry = windowed_geometry((0, 0), (1920, 1080), 0.0);

        assert_close(geometry.width, 1344.0);
        assert_close(geometry.height, 756.0);
    }

    #[test]
    fn windowed_geometry_clamps_inside_small_monitors() {
        // Monitor più basso del minimo: la finestra resta dentro il rect, senza y negative.
        let geometry = windowed_geometry((0, 0), (1200, 500), 1.0);

        assert_close(geometry.width, 840.0);
        assert_close(geometry.height, 500.0);
        assert_close(geometry.x, 180.0);
        assert_close(geometry.y, 0.0);
    }

    #[test]
    fn projection_rect_matches_only_the_monitor_rect() {
        assert!(projection_rect_matches(
            (0, 0),
            (1920, 1080),
            (0, 0),
            (1920, 1080)
        ));
        // Stessa dimensione ma altro monitor: non è copertura del target.
        assert!(!projection_rect_matches(
            (0, 0),
            (1920, 1080),
            (1920, 0),
            (1920, 1080)
        ));
        // Finestra più piccola del monitor (rect sbagliato).
        assert!(!projection_rect_matches(
            (0, 0),
            (1280, 800),
            (0, 0),
            (1920, 1080)
        ));
    }

    #[test]
    fn projection_rect_matches_handles_negative_monitor_origin() {
        // Monitor a sinistra del primario: la x negativa è un rect valido, non "fuori schermo".
        assert!(projection_rect_matches(
            (-2560, 0),
            (2560, 1440),
            (-2560, 0),
            (2560, 1440)
        ));
        assert!(!projection_rect_matches(
            (0, 0),
            (2560, 1440),
            (-2560, 0),
            (2560, 1440)
        ));
    }

    #[test]
    fn projection_rect_matches_tolerates_dpi_rounding_at_150_percent() {
        // 2560×1440 fisici a 150%: WebView2 può riportare 1–2 px di arrotondamento.
        assert!(projection_rect_matches(
            (-1920, 0),
            (2560, 1441),
            (-1920, 0),
            (2560, 1440)
        ));
        // Rect LOGICO (1707×960) invece di quello fisico: non copre il monitor.
        assert!(!projection_rect_matches(
            (0, 0),
            (1707, 960),
            (0, 0),
            (2560, 1440)
        ));
        // Oltre la tolleranza: differenza reale, non arrotondamento.
        assert!(!projection_rect_matches(
            (0, 0),
            (1920, 1080),
            (0, 0),
            (1925, 1080)
        ));
    }

    #[test]
    fn projection_status_exposes_mode_and_resizable() {
        let open = ProjectionStatus {
            open: true,
            monitor: Some("HDMI".to_string()),
            fallback: false,
            mode: ProjectionMode::Windowed,
            resizable: true,
        };
        let json = serde_json::to_string(&open).expect("serializzazione");
        assert!(json.contains("\"mode\":\"windowed\""), "{json}");
        assert!(json.contains("\"resizable\":true"), "{json}");

        let closed = ProjectionStatus::closed(ProjectionMode::Fullscreen);
        assert!(!closed.open);
        assert!(!closed.resizable);
    }
}
