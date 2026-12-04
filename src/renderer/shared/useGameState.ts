import { useCallback, useEffect, useRef, useState } from "react";

import { getState } from "../../lib/commands";
import { listenGameState } from "../../lib/events";
import { EMPTY_SNAPSHOT, isStale, type GameSnapshot } from "../../shared/game";

/**
 * Stato di gioco condiviso con il backend.
 *
 * Ordine di sottoscrizione: listener registrato **prima** della prima `getState`, così nessun
 * evento può cadere nel vuoto. `applySnapshot` scarta le revisioni già viste.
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

    void listenGameState((snapshot) => {
      if (!disposed) applySnapshot(snapshot);
    }).then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
    });

    void getState()
      .then((snapshot) => {
        if (!disposed) applySnapshot(snapshot);
      })
      .catch((error: unknown) => {
        console.error("get_state fallita", error);
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [applySnapshot]);

  return { state, applySnapshot };
}
