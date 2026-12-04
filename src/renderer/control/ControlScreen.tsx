import { useCallback, useEffect, useState } from "react";

import {
  commandErrorMessage,
  draw,
  openProjection,
  reset,
  undo,
  type ProjectionStatus,
} from "../../lib/commands";
import { listenProjectionStatus } from "../../lib/events";
import type { GameSnapshot } from "../../shared/game";
import { NumberBoard } from "../shared/NumberBoard";
import { useGameState } from "../shared/useGameState";
import { ActionBar } from "./ActionBar";

export function ControlScreen() {
  const { state, applySnapshot } = useGameState();
  const [projection, setProjection] = useState<ProjectionStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;

    void listenProjectionStatus((status) => {
      if (!disposed) setProjection(status);
    }).then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    });

    return () => {
      disposed = true;
      stop?.();
    };
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [message]);

  const run = useCallback(
    async (action: () => Promise<GameSnapshot>) => {
      if (busy) return;
      setBusy(true);
      try {
        applySnapshot(await action());
      } catch (error) {
        setMessage(commandErrorMessage(error));
      } finally {
        setBusy(false);
      }
    },
    [applySnapshot, busy],
  );

  const handleOpenProjection = useCallback(async () => {
    try {
      setProjection(await openProjection());
    } catch (error) {
      setMessage(commandErrorMessage(error));
    }
  }, []);

  return (
    <div
      className="flex h-full flex-col"
      style={{ background: "var(--control-bg)", color: "var(--surface)" }}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-4 px-6 py-4">
        <div className="mr-auto">
          <h1 className="text-2xl font-extrabold tracking-tight">Tombolone</h1>
          <p className="text-sm opacity-70">
            {state.drawn.length} / {state.total} estratti
          </p>
        </div>
        <ActionBar
          onOpenProjection={() => void handleOpenProjection()}
          onUndo={() => void run(undo)}
          onReset={() => void run(reset)}
          canUndo={state.drawn.length > 0}
          canReset={state.drawn.length > 0}
          busy={busy}
        />
      </header>

      <main className="min-h-0 flex-1 px-6 pb-4">
        <NumberBoard drawn={state.drawn} onSelect={(n) => void run(() => draw(n))} />
      </main>

      <footer className="flex shrink-0 items-center gap-4 px-6 py-3 text-sm">
        <span className="opacity-70">
          {projection?.open
            ? projection.fallback
              ? "Proiezione aperta in finestra (nessun secondo monitor)"
              : `Proiezione aperta${projection.monitor ? ` su ${projection.monitor}` : ""}`
            : "Proiezione chiusa"}
        </span>
        <span className="ml-auto font-semibold" role="status" aria-live="polite">
          {message ?? ""}
        </span>
      </footer>
    </div>
  );
}
