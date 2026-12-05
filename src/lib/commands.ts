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
  return invoke<Settings>("cmd_set_settings", { settings });
}

export function setLogo(path: string): Promise<Settings> {
  return invoke<Settings>("cmd_set_logo", { path });
}

export function clearLogo(): Promise<Settings> {
  return invoke<Settings>("cmd_clear_logo");
}

export function readLogoDataUrl(): Promise<string | null> {
  return invoke<string | null>("cmd_read_logo_data_url");
}

export function getProjectionStatus(): Promise<ProjectionStatus> {
  return invoke<ProjectionStatus>("cmd_get_projection_status");
}

export function openProjection(): Promise<ProjectionStatus> {
  return invoke<ProjectionStatus>("cmd_open_projection");
}

export function closeProjection(): Promise<ProjectionStatus> {
  return invoke<ProjectionStatus>("cmd_close_projection");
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
      case "window":
      case "internal":
        return typed.message;
    }
  }
  return error instanceof Error ? error.message : String(error);
}
