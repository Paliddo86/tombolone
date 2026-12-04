//! Logica di gioco pura: nessun import Tauri, testabile con `cargo test`.
//!
//! Autorità unica dello stato: il renderer non è mai fonte di verità.

use std::collections::VecDeque;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

pub const MIN_NUMBER: u8 = 1;
pub const MAX_NUMBER: u8 = 90;
pub const TOTAL_NUMBERS: u8 = MAX_NUMBER;
/// Quanti ultimi estratti viaggiano verso la UI (proiezione e storico del controllo).
pub const HISTORY_LIMIT: usize = 6;
/// Oltre questo valore `rev` è considerata manomessa: saturare fino a `u64::MAX` congelerebbe la
/// UI (il renderer scarta ogni evento con `rev <= revLocale`).
const MAX_RESTORED_REV: u64 = u64::MAX / 2;

/// Errore di gioco tipizzato: il confine IPC è input non fidato.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum GameError {
    OutOfRange { n: u8 },
    AlreadyDrawn { n: u8 },
}

/// Stato autoritativo della partita.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GameState {
    drawn: Vec<u8>,
    /// Invariante: sempre `drawn[len.saturating_sub(HISTORY_LIMIT)..]`.
    history: VecDeque<u8>,
    rev: u64,
}

/// Forma persistita su `state.json`: solo ciò che serve a ricostruire la partita.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct SavedGame {
    pub drawn: Vec<u8>,
    pub rev: u64,
}

/// Copia dello stato inviata al frontend (risposte dei comandi e evento `game:state`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GameSnapshot {
    pub drawn: Vec<u8>,
    pub last6: Vec<u8>,
    pub rev: u64,
    pub total: u8,
}

/// Errore interno dello store: un comando ha fatto panic mentre teneva il lock.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct StorePoisoned;

/// Stato condiviso gestito da Tauri con `app.manage`.
pub struct GameStore(Mutex<GameState>);

impl GameStore {
    pub fn new() -> Self {
        Self::with_state(GameState::new())
    }

    pub fn with_state(state: GameState) -> Self {
        Self(Mutex::new(state))
    }

    pub fn lock(&self) -> Result<std::sync::MutexGuard<'_, GameState>, StorePoisoned> {
        self.0.lock().map_err(|_| StorePoisoned)
    }
}

impl Default for GameStore {
    fn default() -> Self {
        Self::new()
    }
}

impl Default for GameState {
    fn default() -> Self {
        Self::new()
    }
}

impl GameState {
    pub fn new() -> Self {
        Self {
            drawn: Vec::new(),
            history: VecDeque::with_capacity(HISTORY_LIMIT),
            rev: 0,
        }
    }

    pub fn last6(&self) -> Vec<u8> {
        self.history.iter().copied().collect()
    }

    pub fn is_drawn(&self, n: u8) -> bool {
        self.drawn.contains(&n)
    }

    /// Estrae `n`.
    ///
    /// Numero già estratto o fuori da 1..=90 = **errore tipizzato** (`GameError`), non no-op:
    /// lo stato e `rev` restano invariati, così la UI non può dedurre un cambio inesistente.
    pub fn draw(&mut self, n: u8) -> Result<(), GameError> {
        if !(MIN_NUMBER..=MAX_NUMBER).contains(&n) {
            return Err(GameError::OutOfRange { n });
        }
        if self.is_drawn(n) {
            return Err(GameError::AlreadyDrawn { n });
        }

        self.drawn.push(n);
        if self.history.len() == HISTORY_LIMIT {
            self.history.pop_front();
        }
        self.history.push_back(n);
        // saturating: mai wrap a 0, che renderebbe ogni evento "vecchio" per il renderer.
        self.rev = self.rev.saturating_add(1);
        Ok(())
    }

    /// Annulla l'ultima estrazione.
    ///
    /// Ritorna `false` se non c'era nulla da annullare: nessuna mutazione, `rev` invariata
    /// (evita broadcast e re-render inutili).
    pub fn undo(&mut self) -> bool {
        if self.drawn.pop().is_none() {
            return false;
        }
        self.rebuild_history();
        self.rev = self.rev.saturating_add(1);
        true
    }

    /// Azzera la partita. `rev` avanza sempre: `reset` è una mutazione anche su stato vuoto.
    pub fn reset(&mut self) {
        self.drawn.clear();
        self.history.clear();
        self.rev = self.rev.saturating_add(1);
    }

    /// Ricostruisce lo stato da `state.json`. `None` se i numeri non rispettano gli invarianti
    /// (fuori range o duplicati): il chiamante ricade sul backup o sui default.
    pub fn from_saved(saved: &SavedGame) -> Option<Self> {
        if saved.drawn.len() > TOTAL_NUMBERS as usize {
            return None;
        }
        // `rev` incoerente (più bassa delle estrazioni) o assurda (manomessa): file non valido.
        if saved.rev < saved.drawn.len() as u64 || saved.rev >= MAX_RESTORED_REV {
            return None;
        }

        let mut state = Self::new();
        for &n in &saved.drawn {
            // `draw` valida range e duplicati; qui l'errore significa file incoerente.
            state.draw(n).ok()?;
        }
        state.rev = saved.rev;
        Some(state)
    }

    pub fn to_saved(&self) -> SavedGame {
        SavedGame {
            drawn: self.drawn.clone(),
            rev: self.rev,
        }
    }

    pub fn snapshot(&self) -> GameSnapshot {
        GameSnapshot {
            drawn: self.drawn.clone(),
            last6: self.last6(),
            rev: self.rev,
            total: TOTAL_NUMBERS,
        }
    }

    /// Riporta `history` all'invariante dopo un `undo`.
    fn rebuild_history(&mut self) {
        let start = self.drawn.len().saturating_sub(HISTORY_LIMIT);
        self.history = self.drawn[start..].iter().copied().collect();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn drawn_state(numbers: &[u8]) -> GameState {
        let mut state = GameState::new();
        for &n in numbers {
            state.draw(n).expect("estrazione valida");
        }
        state
    }

    fn assert_history_invariant(state: &GameState) {
        let start = state.drawn.len().saturating_sub(HISTORY_LIMIT);
        assert_eq!(
            state.last6(),
            state.drawn[start..].to_vec(),
            "history != ultimi 6 di drawn"
        );
    }

    #[test]
    fn new_state_is_empty() {
        let state = GameState::new();
        assert!(state.drawn.is_empty());
        assert!(state.last6().is_empty());
        assert_eq!(state.rev, 0);
        assert_eq!(state.snapshot().total, TOTAL_NUMBERS);
    }

    #[test]
    fn draw_appends_number_and_bumps_rev() {
        let mut state = GameState::new();
        state.draw(17).expect("prima estrazione");

        assert_eq!(state.drawn, vec![17]);
        assert_eq!(state.last6(), vec![17]);
        assert_eq!(state.rev, 1);
        assert!(state.is_drawn(17));
    }

    #[test]
    fn draw_duplicate_is_rejected_without_side_effects() {
        let mut state = drawn_state(&[5, 23]);
        let rev_before = state.rev;

        let error = state.draw(5).expect_err("duplicato rifiutato");

        assert_eq!(error, GameError::AlreadyDrawn { n: 5 });
        assert_eq!(state.drawn, vec![5, 23]);
        assert_eq!(state.rev, rev_before, "rev non deve avanzare su errore");
    }

    #[test]
    fn draw_out_of_range_is_rejected() {
        let mut state = GameState::new();

        assert_eq!(state.draw(0), Err(GameError::OutOfRange { n: 0 }));
        assert_eq!(state.draw(91), Err(GameError::OutOfRange { n: 91 }));
        assert_eq!(state.draw(u8::MAX), Err(GameError::OutOfRange { n: u8::MAX }));
        assert!(state.drawn.is_empty());
        assert_eq!(state.rev, 0);
    }

    #[test]
    fn undo_on_empty_state_is_noop() {
        let mut state = GameState::new();

        assert!(!state.undo());
        assert!(state.drawn.is_empty());
        assert!(state.last6().is_empty());
        assert_eq!(state.rev, 0);
    }

    #[test]
    fn undo_removes_last_and_restores_history() {
        let mut state = drawn_state(&[1, 2, 3, 4, 5, 6, 7, 8]);
        assert_eq!(state.last6(), vec![3, 4, 5, 6, 7, 8]);

        assert!(state.undo());

        assert_eq!(state.drawn, vec![1, 2, 3, 4, 5, 6, 7]);
        assert_eq!(state.last6(), vec![2, 3, 4, 5, 6, 7]);
        assert_eq!(state.rev, 9);
        assert_history_invariant(&state);
    }

    #[test]
    fn reset_clears_state_and_bumps_rev() {
        let mut state = drawn_state(&[10, 20, 30]);
        let rev_before = state.rev;

        state.reset();

        assert!(state.drawn.is_empty());
        assert!(state.last6().is_empty());
        assert_eq!(state.rev, rev_before + 1);

        state.reset();
        assert_eq!(state.rev, rev_before + 2);
    }

    #[test]
    fn history_is_capped_at_six() {
        let mut state = GameState::new();
        for n in 1..=10 {
            state.draw(n).expect("estrazione valida");
        }

        assert_eq!(state.last6().len(), HISTORY_LIMIT);
        assert_eq!(state.last6(), vec![5, 6, 7, 8, 9, 10]);
        assert_history_invariant(&state);
    }

    #[test]
    fn rev_is_monotonic_across_operations() {
        let mut state = GameState::new();
        let mut seen = vec![state.rev];

        state.draw(42).expect("estrazione valida");
        seen.push(state.rev);
        assert!(state.draw(42).is_err());
        seen.push(state.rev);
        assert!(state.undo());
        seen.push(state.rev);
        assert!(!state.undo());
        seen.push(state.rev);
        state.reset();
        seen.push(state.rev);

        assert_eq!(
            seen,
            vec![0, 1, 1, 2, 2, 3],
            "rev deve crescere solo sulle mutazioni"
        );
    }

    #[test]
    fn snapshot_mirrors_state_and_total() {
        let mut state = drawn_state(&[88, 12, 7]);
        state.undo();

        let snapshot = state.snapshot();

        assert_eq!(snapshot.drawn, vec![88, 12]);
        assert_eq!(snapshot.last6, vec![88, 12]);
        assert_eq!(snapshot.rev, state.rev);
        assert_eq!(snapshot.total, 90);
    }

    #[test]
    fn saved_game_roundtrips_through_state() {
        let mut state = drawn_state(&[4, 21, 90]);
        state.undo();

        let saved = state.to_saved();
        let restored = GameState::from_saved(&saved).expect("stato valido");

        assert_eq!(restored, state);
        assert_eq!(restored.last6(), vec![4, 21]);
        assert_eq!(restored.snapshot().rev, state.snapshot().rev);
    }

    #[test]
    fn saved_game_with_duplicates_is_rejected() {
        let saved = SavedGame {
            drawn: vec![5, 5],
            rev: 2,
        };
        assert!(GameState::from_saved(&saved).is_none());
    }

    #[test]
    fn saved_game_with_rev_lower_than_draws_is_rejected() {
        let saved = SavedGame {
            drawn: vec![3, 8, 17],
            rev: 2,
        };
        assert!(GameState::from_saved(&saved).is_none(), "rev < estrazioni");
    }

    #[test]
    fn saved_game_with_absurd_rev_is_rejected() {
        for rev in [MAX_RESTORED_REV, MAX_RESTORED_REV + 1, u64::MAX] {
            let saved = SavedGame {
                drawn: vec![1],
                rev,
            };
            assert!(
                GameState::from_saved(&saved).is_none(),
                "rev {rev} deve essere rifiutata"
            );
        }
    }

    #[test]
    fn rev_saturation_never_wraps_to_zero() {
        let mut state = GameState::new();
        state.rev = u64::MAX;
        state.draw(1).expect("estrazione valida");
        assert_eq!(state.rev, u64::MAX, "niente wrap a 0");
        state.reset();
        assert_eq!(state.rev, u64::MAX);
    }

    #[test]
    fn saved_game_with_out_of_range_numbers_is_rejected() {
        let saved = SavedGame {
            drawn: vec![0, 91],
            rev: 2,
        };
        assert!(GameState::from_saved(&saved).is_none());
    }

    #[test]
    fn all_ninety_numbers_can_be_drawn_once() {
        let mut state = GameState::new();
        for n in MIN_NUMBER..=MAX_NUMBER {
            state.draw(n).expect("estrazione valida");
        }

        assert_eq!(state.drawn.len(), TOTAL_NUMBERS as usize);
        assert_eq!(state.last6(), vec![85, 86, 87, 88, 89, 90]);
        assert!(state.draw(1).is_err(), "estrazione oltre il totale rifiutata");
        assert_history_invariant(&state);
    }
}
