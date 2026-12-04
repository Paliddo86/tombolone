import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { GameSnapshot } from "../shared/game";
import type { Settings } from "../shared/settings";
import type { ProjectionStatus } from "./commands";

export const GAME_STATE_EVENT = "game:state";
export const PROJECTION_STATUS_EVENT = "projection:status";
export const SETTINGS_CHANGED_EVENT = "settings:changed";
export const PERSIST_ERROR_EVENT = "persist:error";

export function listenGameState(
  handler: (snapshot: GameSnapshot) => void,
): Promise<UnlistenFn> {
  return listen<GameSnapshot>(GAME_STATE_EVENT, (event) => handler(event.payload));
}

export function listenProjectionStatus(
  handler: (status: ProjectionStatus) => void,
): Promise<UnlistenFn> {
  return listen<ProjectionStatus>(PROJECTION_STATUS_EVENT, (event) =>
    handler(event.payload),
  );
}

export function listenSettings(handler: (settings: Settings) => void): Promise<UnlistenFn> {
  return listen<Settings>(SETTINGS_CHANGED_EVENT, (event) => handler(event.payload));
}

/** Errore di scrittura su disco della partita: da mostrare come toast persistente. */
export function listenPersistError(handler: (message: string) => void): Promise<UnlistenFn> {
  return listen<{ message: string }>(PERSIST_ERROR_EVENT, (event) =>
    handler(event.payload.message),
  );
}
