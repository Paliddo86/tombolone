/**
 * Mock di sviluppo per generare gli screenshot del README senza la finestra nativa.
 *
 * Attivo **solo** in sviluppo e solo con `?mock=1` nell'URL:
 * - il bootstrap (`src/main.tsx`, `src/projection.tsx`) fa un import **dinamico** dentro
 *   `if (import.meta.env.DEV)`, quindi in produzione il ramo è `false`, il modulo non viene
 *   incluso nel bundle e questa funzione non esiste nemmeno;
 * - qui si ricontrolla `import.meta.env.DEV` e la query, così non si può attivare per sbaglio.
 *
 * Non si riscrive `window.__TAURI_INTERNALS__` a mano: si usa il `mockIPC` ufficiale di
 * `@tauri-apps/api/mocks`, che installa anche `transformCallback` e il plugin eventi
 * (`plugin:event|listen/unlisten`), evitando differenze con l'IPC reale.
 */

import { mockIPC } from "@tauri-apps/api/mocks";

import type { ProjectionStatus } from "../../lib/commands";
import { EMPTY_SNAPSHOT, type GameSnapshot } from "../../shared/game";
import { DEFAULT_SETTINGS, type Settings } from "../../shared/settings";

/** Sei estratti: lo storico "ultimi 6" risulta pieno e l'ultimo è 72. */
const MOCK_DRAWN = [7, 19, 33, 48, 55, 72];

const MOCK_SNAPSHOT: GameSnapshot = {
  ...EMPTY_SNAPSHOT,
  drawn: MOCK_DRAWN,
  last6: MOCK_DRAWN.slice(-6),
  rev: MOCK_DRAWN.length,
};

const MOCK_SETTINGS: Settings = {
  ...DEFAULT_SETTINGS,
  title: "Tombolata di Natale",
  logo_path: null,
  theme: "classic",
  projection_mode: "windowed",
  show_title: true,
  show_logo: true,
};

const MOCK_PROJECTION_STATUS: ProjectionStatus = {
  open: true,
  monitor: "Proiettore",
  fallback: false,
  mode: "windowed",
  resizable: true,
};

/** `true` solo in dev e con `?mock=1`: nessun effetto in produzione né nell'app reale. */
export function isDevMockRequested(): boolean {
  if (!import.meta.env.DEV) return false;
  return new URLSearchParams(window.location.search).get("mock") === "1";
}

export function installDevMock(): boolean {
  if (!isDevMockRequested()) return false;

  mockIPC(
    (cmd) => {
      switch (cmd) {
        case "cmd_get_state":
          return MOCK_SNAPSHOT;
        case "cmd_get_settings":
          return MOCK_SETTINGS;
        case "cmd_read_logo_data_url":
          return null;
        case "cmd_get_projection_status":
        case "cmd_open_projection":
          return MOCK_PROJECTION_STATUS;
        case "cmd_close_projection":
          return { ...MOCK_PROJECTION_STATUS, open: false };
        // Screenshot del README: nessun banner di aggiornamento (e nessun errore in console).
        case "cmd_check_update":
          return {
            current: "0.0.0",
            latest: "0.0.0",
            available: false,
            notes: "",
            release_url: "",
            download_url: null,
            download_label: null,
          };
        default:
          return null;
      }
    },
    { shouldMockEvents: true },
  );

  return true;
}
