//! Persistenza della partita: `state.json` + `state.json.bak`, debounce 200 ms e flush sincrono.
//!
//! Strategia: un thread dedicato riceve gli snapshot. Dopo l'ultima mutazione aspetta 200 ms e
//! scrive una volta sola. `flush()` scrive subito e attende l'esito e viene chiamato su
//! `WindowEvent::CloseRequested` e su `RunEvent::Exit`.
//!
//! Limite reale: una chiusura ordinata non perde nulla, ma un `kill -9` (o un crash) può perdere
//! fino agli ultimi **200 ms** di estrazioni, cioè la finestra di debounce non ancora scritta.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::thread::JoinHandle;
use std::time::Duration;

use tauri::{AppHandle, Emitter};

use crate::events::PERSIST_ERROR_EVENT;
use crate::game::{GameState, SavedGame};
use crate::persist::write_atomic;

pub const STATE_FILE: &str = "state.json";
pub const DEBOUNCE: Duration = Duration::from_millis(200);

fn backup_path(path: &Path) -> PathBuf {
    path.with_file_name(format!("{STATE_FILE}.bak"))
}

fn read_saved(path: &Path) -> Option<SavedGame> {
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

/// Carica la partita: `state.json` valido → ripristino; altrimenti `state.json.bak`; altrimenti
/// partita vuota. Nessun panic su file mancante, corrotto o con numeri incoerenti.
pub fn load_state(path: &Path) -> GameState {
    match read_saved(path) {
        Some(saved) => match GameState::from_saved(&saved) {
            Some(state) => return state,
            None => eprintln!(
                "[state] {} contiene numeri non validi; provo il backup",
                path.display()
            ),
        },
        None => {
            if path.exists() {
                eprintln!(
                    "[state] {} non è un JSON valido; provo il backup",
                    path.display()
                );
            }
        }
    }

    let backup = backup_path(path);
    if let Some(saved) = read_saved(&backup)
        && let Some(state) = GameState::from_saved(&saved)
    {
        eprintln!("[state] partita ripristinata da {}", backup.display());
        return state;
    }

    GameState::new()
}

/// Scrive lo stato: prima conserva la copia valida corrente in `.bak`, poi sostituisce in modo
/// atomico. Se il file attuale è corrotto non viene copiato sopra un backup buono.
fn write_state(path: &Path, saved: &SavedGame) -> Result<(), String> {
    if let Some(current) = read_saved(path)
        && GameState::from_saved(&current).is_some()
    {
        let backup = backup_path(path);
        let json = serde_json::to_vec_pretty(&current).map_err(|error| error.to_string())?;
        write_atomic(&backup, &json)
            .map_err(|error| format!("{}: {error}", backup.display()))?;
    }

    let json = serde_json::to_vec_pretty(saved).map_err(|error| error.to_string())?;
    write_atomic(path, &json).map_err(|error| format!("{}: {error}", path.display()))
}

enum PersistMessage {
    Save(SavedGame),
    Flush(Sender<Result<(), String>>),
}

/// Scrittore con debounce. `schedule` è non bloccante; `flush` è sincrono.
pub struct GamePersister {
    sender: Option<Sender<PersistMessage>>,
    worker: Option<JoinHandle<()>>,
}

impl GamePersister {
    /// `app` serve a notificare la UI (`persist:error`) quando il disco rifiuta la scrittura:
    /// in un bundle gli `eprintln!` non sono visibili all'utente.
    pub fn start(path: PathBuf, app: AppHandle) -> Self {
        Self::start_with_notifier(path, Some(app))
    }

    /// Variante senza notifica UI, usata dai test (nessun `AppHandle` disponibile).
    fn start_with_notifier(path: PathBuf, app: Option<AppHandle>) -> Self {
        let (sender, receiver) = mpsc::channel();
        let worker = std::thread::spawn(move || run_worker(path, receiver, app));
        Self {
            sender: Some(sender),
            worker: Some(worker),
        }
    }

    /// Accoda lo snapshot: la scrittura avviene 200 ms dopo l'ultima mutazione.
    pub fn schedule(&self, saved: SavedGame) {
        let Some(sender) = self.sender.as_ref() else {
            eprintln!("[state] persister già chiuso: salvataggio ignorato");
            return;
        };
        if let Err(error) = sender.send(PersistMessage::Save(saved)) {
            eprintln!("[state] accodamento salvataggio fallito: {error}");
        }
    }

    /// Scrive subito il pending e attende l'esito (usato su chiusura finestra/app).
    pub fn flush(&self) -> Result<(), String> {
        let sender = self
            .sender
            .as_ref()
            .ok_or_else(|| "persister già chiuso".to_string())?;
        let (ack, wait) = mpsc::channel();
        sender
            .send(PersistMessage::Flush(ack))
            .map_err(|error| error.to_string())?;
        wait.recv().map_err(|error| error.to_string())?
    }
}

impl Drop for GamePersister {
    fn drop(&mut self) {
        // Chiudere il canale fa uscire il worker (con flush del pending); poi si attende.
        self.sender.take();
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

fn run_worker(path: PathBuf, receiver: Receiver<PersistMessage>, app: Option<AppHandle>) {
    let mut pending: Option<SavedGame> = None;
    // Deduplica: l'errore viene annunciato una volta, non a ogni draw.
    let mut last_error: Option<String> = None;

    loop {
        match receiver.recv() {
            Ok(PersistMessage::Save(saved)) => pending = Some(saved),
            Ok(PersistMessage::Flush(ack)) => {
                let _ = ack.send(write_pending(&path, &mut pending, &app, &mut last_error));
            }
            Err(_) => {
                let _ = write_pending(&path, &mut pending, &app, &mut last_error);
                return;
            }
        }

        // Finestra di debounce: altre mutazioni aggiornano il pending senza scrivere.
        loop {
            match receiver.recv_timeout(DEBOUNCE) {
                Ok(PersistMessage::Save(saved)) => pending = Some(saved),
                Ok(PersistMessage::Flush(ack)) => {
                    let _ = ack.send(write_pending(&path, &mut pending, &app, &mut last_error));
                }
                Err(RecvTimeoutError::Timeout) => {
                    let _ = write_pending(&path, &mut pending, &app, &mut last_error);
                    break;
                }
                Err(RecvTimeoutError::Disconnected) => {
                    let _ = write_pending(&path, &mut pending, &app, &mut last_error);
                    return;
                }
            }
        }
    }
}

fn write_pending(
    path: &Path,
    pending: &mut Option<SavedGame>,
    app: &Option<AppHandle>,
    last_error: &mut Option<String>,
) -> Result<(), String> {
    let Some(saved) = pending.take() else {
        return Ok(());
    };

    match write_state(path, &saved) {
        Ok(()) => {
            *last_error = None;
            Ok(())
        }
        Err(message) => {
            eprintln!("[state] salvataggio partita fallito: {message}");
            if last_error.as_deref() != Some(message.as_str()) {
                if let Some(app) = app
                    && let Err(error) = app.emit(PERSIST_ERROR_EVENT, PersistErrorPayload { message: message.clone() })
                {
                    eprintln!("[state] emit {PERSIST_ERROR_EVENT} fallito: {error}");
                }
                *last_error = Some(message.clone());
            }
            Err(message)
        }
    }
}

#[derive(Clone, serde::Serialize)]
struct PersistErrorPayload {
    message: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn test_dir(name: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("orologio valido")
            .as_nanos();
        let directory = std::env::temp_dir().join(format!(
            "tombolone-state-{}-{stamp}-{name}",
            std::process::id()
        ));
        fs::create_dir_all(&directory).expect("directory di test");
        directory
    }

    fn saved(drawn: &[u8]) -> SavedGame {
        let mut state = GameState::new();
        for &n in drawn {
            state.draw(n).expect("estrazione valida");
        }
        state.to_saved()
    }

    #[test]
    fn roundtrip_keeps_drawn_numbers_and_rev() {
        let directory = test_dir("roundtrip");
        let path = directory.join(STATE_FILE);
        write_state(&path, &saved(&[7, 42, 13])).expect("scrittura");

        let state = load_state(&path);

        assert_eq!(state.to_saved().drawn, vec![7, 42, 13]);
        assert_eq!(state.to_saved().rev, 3);
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn corrupted_state_falls_back_to_backup() {
        let directory = test_dir("backup");
        let path = directory.join(STATE_FILE);
        write_state(&path, &saved(&[1, 2])).expect("prima scrittura");
        write_state(&path, &saved(&[1, 2, 3])).expect("seconda scrittura");
        fs::write(&path, b"{ corrotto").expect("corruzione");

        let state = load_state(&path);

        assert_eq!(state.to_saved().drawn, vec![1, 2], "stato dal .bak, non dal file corrotto");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn corrupted_state_and_backup_fall_back_to_default() {
        let directory = test_dir("both-corrupted");
        let path = directory.join(STATE_FILE);
        fs::write(&path, b"non json").expect("fixture");
        fs::write(backup_path(&path), b"nemmeno questo").expect("fixture bak");

        let state = load_state(&path);

        assert!(state.to_saved().drawn.is_empty());
        assert_eq!(state.to_saved().rev, 0);
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn invalid_numbers_in_state_file_fall_back_to_default() {
        let directory = test_dir("invalid");
        let path = directory.join(STATE_FILE);
        fs::write(&path, br#"{ "drawn": [5, 5], "rev": 2 }"#).expect("fixture");

        let state = load_state(&path);

        assert!(state.to_saved().drawn.is_empty(), "duplicati rifiutati al caricamento");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn debounce_flush_keeps_only_the_last_draw() {
        let directory = test_dir("flush");
        let path = directory.join(STATE_FILE);
        let persister = GamePersister::start_with_notifier(path.clone(), None);

        persister.schedule(saved(&[1]));
        persister.schedule(saved(&[1, 2]));
        persister.schedule(saved(&[1, 2, 3]));
        persister.flush().expect("flush riuscito");

        let state = load_state(&path);
        assert_eq!(state.to_saved().drawn, vec![1, 2, 3], "l'ultimo draw non si perde");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn debounce_writes_without_explicit_flush() {
        let directory = test_dir("debounce");
        let path = directory.join(STATE_FILE);
        let persister = GamePersister::start_with_notifier(path.clone(), None);

        persister.schedule(saved(&[9, 10]));
        std::thread::sleep(DEBOUNCE + Duration::from_millis(400));

        assert!(path.exists(), "il worker scrive dopo la finestra di debounce");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn flush_leaves_no_temporary_files() {
        let directory = test_dir("no-tmp");
        let path = directory.join(STATE_FILE);
        let persister = GamePersister::start_with_notifier(path.clone(), None);
        persister.schedule(saved(&[4]));
        persister.flush().expect("flush");

        let leftovers: Vec<String> = fs::read_dir(&directory)
            .expect("lettura")
            .map(|entry| entry.expect("entry").file_name().to_string_lossy().into_owned())
            .filter(|name| name.ends_with(".tmp"))
            .collect();

        assert!(leftovers.is_empty(), "nessun .tmp residuo: {leftovers:?}");
        fs::remove_dir_all(directory).expect("cleanup");
    }
}
