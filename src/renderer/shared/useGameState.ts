import { useCallback, useEffect, useRef, useState } from "react";

import { getState } from "../../lib/commands";
import { listenGameState } from "../../lib/events";
import { EMPTY_SNAPSHOT, isStale, type GameSnapshot } from "../../shared/game";

/**
 * Stato di gioco condiviso con il backend.
 *
 * Ordine rigoroso: `await listen(...)` **poi** `getState()`. Così un evento emesso tra il mount e
 * la prima lettura non cade nel vuoto; `applySnapshot` scarta comunque le revisioni già viste.
 */
export function useGameState() {
  const [state, setState] = useState<GameSnapshot>(EMPTY_SNAPSHOT);
  const latestRev = useRef(-1);

  const applySnapshot = useCallback((snapshot: GameSnapshot) => {
    if (isStale(latestRev.current, snapshot.rev)) return;
    latestRev.current = snapshot.rev;
    setState(snapshot);
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    async function start() {
      unlisten = await listenGameState((snapshot) => {
        if (!disposed) applySnapshot(snapshot);
      });
      if (disposed) {
        unlisten();
        return;
      }

      const snapshot = await getState();
      if (!disposed) applySnapshot(snapshot);
    }

    void start().catch((error: unknown) => {
      console.error("sottoscrizione game:state/get_state fallita", error);
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [applySnapshot]);

  return { state, applySnapshot };
}
