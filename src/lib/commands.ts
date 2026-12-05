import { invoke } from "@tauri-apps/api/core";

import type { GameSnapshot } from "../shared/game";
import type { ProjectionMode, Settings } from "../shared/settings";

/** Errore serializzato dal backend con il tag `kind`. */
export type CommandError =
  | { kind: "out_of_range"; n: number }
  | { kind: "already_drawn"; n: number }
  | { kind: "forbidden"; message: string }
  | { kind: "invalid_settings"; message: string }
  | { kind: "invalid_logo"; message: string }
  | { kind: "update"; message: string }
  | { kind: "window"; message: string }
  | { kind: "internal"; message: string };

export interface ProjectionStatus {
  open: boolean;
  monitor: string | null;
  /** `true` quando non c'era un secondo monitor e la proiezione è in finestra. */
  fallback: boolean;
  mode: ProjectionMode;
  /** Stato reale della finestra: `true` solo in modalità finestra. */
  resizable: boolean;
}

/** Ultima release pubblicata su GitHub, confrontata con la versione in esecuzione. */
export interface UpdateInfo {
  current: string;
  latest: string;
  available: boolean;
  /** Note della release grezze (niente markdown), già troncate dal backend. */
  notes: string;
  release_url: string;
  /** `null` quando non esiste un asset per questa piattaforma: si usa `release_url`. */
  download_url: string | null;
  download_label: string | null;
}

/**
 * Oltre questo tempo l'IPC è considerato appeso (main thread bloccato, finestra non creata).
 *
 * Deve restare maggiore del timeout del backend (10 s di attesa del main thread): altrimenti
 * l'UI dichiara fallito un comando che il backend sta ancora completando.
 */
export const COMMAND_TIMEOUT_MS = 15_000;

const LOGO_TIMEOUT_MESSAGE = "L'operazione sul logo non ha risposto entro 15 secondi";

/** Il controllo aggiornamenti tocca la rete: timeout più largo di un comando IPC locale. */
export const UPDATE_CHECK_TIMEOUT_MS = 12_000;

/**
 * Rifiuta con `message` se `promise` non si risolve entro `ms`.
 *
 * `invoke` senza timeout lasciava l'utente davanti a un comando che non rispondeva mai: un errore
 * esplicito è preferibile a un'UI silenziosamente bloccata.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number = COMMAND_TIMEOUT_MS,
  message = "L'operazione non ha risposto entro 15 secondi",
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export function getState(): Promise<GameSnapshot> {
  return invoke<GameSnapshot>("cmd_get_state");
}

export function draw(n: number): Promise<GameSnapshot> {
  return invoke<GameSnapshot>("cmd_draw", { n });
}

export function undo(): Promise<GameSnapshot> {
  return invoke<GameSnapshot>("cmd_undo");
}

export function reset(): Promise<GameSnapshot> {
  return invoke<GameSnapshot>("cmd_reset");
}

export function getSettings(): Promise<Settings> {
  return invoke<Settings>("cmd_get_settings");
}

export function setSettings(settings: Settings): Promise<Settings> {
  return withTimeout(
    invoke<Settings>("cmd_set_settings", { settings }),
    COMMAND_TIMEOUT_MS,
    "Il salvataggio non ha risposto entro 15 secondi",
  );
}

/** Il backend normalizza l'immagine (resize + PNG): ha lo stesso tetto degli altri comandi. */
export function setLogo(path: string): Promise<Settings> {
  return withTimeout(
    invoke<Settings>("cmd_set_logo", { path }),
    COMMAND_TIMEOUT_MS,
    LOGO_TIMEOUT_MESSAGE,
  );
}

export function clearLogo(): Promise<Settings> {
  return withTimeout(
    invoke<Settings>("cmd_clear_logo"),
    COMMAND_TIMEOUT_MS,
    LOGO_TIMEOUT_MESSAGE,
  );
}

export function readLogoDataUrl(): Promise<string | null> {
  return invoke<string | null>("cmd_read_logo_data_url");
}

export function getProjectionStatus(): Promise<ProjectionStatus> {
  return withTimeout(
    invoke<ProjectionStatus>("cmd_get_projection_status"),
    COMMAND_TIMEOUT_MS,
    "La proiezione non ha risposto entro 15 secondi",
  );
}

export function openProjection(): Promise<ProjectionStatus> {
  return withTimeout(
    invoke<ProjectionStatus>("cmd_open_projection"),
    COMMAND_TIMEOUT_MS,
    "La proiezione non ha risposto entro 15 secondi",
  );
}

export function closeProjection(): Promise<ProjectionStatus> {
  return withTimeout(
    invoke<ProjectionStatus>("cmd_close_projection"),
    COMMAND_TIMEOUT_MS,
    "La chiusura della proiezione non ha risposto entro 15 secondi",
  );
}

/**
 * Controllo dell'ultima release GitHub.
 *
 * La richiesta di rete la fa il backend (la CSP della webview non ha `connect-src` verso
 * internet), ma il timeout resta lato UI: rete assente o API lenta non devono lasciare il
 * controllo appeso per sempre.
 */
export function checkUpdate(): Promise<UpdateInfo> {
  return withTimeout(
    invoke<UpdateInfo>("cmd_check_update"),
    UPDATE_CHECK_TIMEOUT_MS,
    "Il controllo aggiornamenti non ha risposto entro 12 secondi",
  );
}

/** Messaggio leggibile per la UI; gli errori non riconosciuti non vengono inghiottiti. */
export function commandErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "kind" in error) {
    const typed = error as CommandError;
    switch (typed.kind) {
      case "already_drawn":
        return `Il numero ${typed.n} è già stato estratto`;
      case "out_of_range":
        return `Il numero ${typed.n} non è valido (1–90)`;
      case "forbidden":
      case "invalid_settings":
      case "invalid_logo":
      case "update":
      case "window":
      case "internal":
        return typed.message;
    }
  }
  return error instanceof Error ? error.message : String(error);
}
