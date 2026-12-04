import { useCallback, useEffect, useState } from "react";

import { version as appVersion } from "../../../package.json";
import {
  commandErrorMessage,
  draw,
  openProjection,
  reset,
  setSettings,
  undo,
  type ProjectionStatus,
} from "../../lib/commands";
import { listenProjectionStatus } from "../../lib/events";
import { mostRecent, type GameSnapshot } from "../../shared/game";
import type { Settings } from "../../shared/settings";
import { NumberBoard } from "../shared/NumberBoard";
import { ToastStack } from "../shared/ToastStack";
import { useGameState } from "../shared/useGameState";
import { useSettings } from "../shared/useSettings";
import { useToasts } from "../shared/useToasts";
import { ActionBar } from "./ActionBar";
import { DrawForm } from "./DrawForm";
import { LastSix } from "./LastSix";
import { ResetDialog } from "./ResetDialog";
import { SettingsDrawer } from "./SettingsDrawer";

export function ControlScreen() {
  const { state, applySnapshot } = useGameState();
  const { settings, applySettings } = useSettings();
  const { toasts, pushToast, dismissToast } = useToasts();

  const [projection, setProjection] = useState<ProjectionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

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

  const mutate = useCallback(
    async (action: () => Promise<GameSnapshot>, successMessage?: string) => {
      if (busy) return;
      setBusy(true);
      try {
        applySnapshot(await action());
        if (successMessage) pushToast(successMessage);
      } catch (error) {
        pushToast(commandErrorMessage(error), "error");
      } finally {
        setBusy(false);
      }
    },
    [applySnapshot, busy, pushToast],
  );

  const handleOpenProjection = useCallback(async () => {
    try {
      setProjection(await openProjection());
    } catch (error) {
      pushToast(commandErrorMessage(error), "error");
    }
  }, [pushToast]);

  const handleDrawSubmit = useCallback(
    (n: number | null) => {
      if (n === null) {
        pushToast("Digita un numero da 1 a 90", "error");
        return;
      }
      void mutate(() => draw(n));
    },
    [mutate, pushToast],
  );

  const handleResetConfirm = useCallback(async () => {
    setResetOpen(false);
    await mutate(reset, "Partita azzerata");
  }, [mutate]);

  const handleSaveSettings = useCallback(
    async (next: Settings) => {
      if (savingSettings) return;
      setSavingSettings(true);
      try {
        applySettings(await setSettings(next));
        pushToast("Impostazioni salvate");
      } catch (error) {
        pushToast(commandErrorMessage(error), "error");
      } finally {
        setSavingSettings(false);
      }
    },
    [applySettings, pushToast, savingSettings],
  );

  const lastDrawn = mostRecent(state.last6);
  const hasDrawnNumbers = state.drawn.length > 0;

  return (
    <div className="flex h-full flex-col bg-[var(--control-bg)] text-[var(--control-ink)]">
      <header className="flex shrink-0 items-center gap-4 border-b border-[var(--control-border)] px-6 py-3">
        <h1 className="mr-auto text-2xl leading-tight font-extrabold tracking-tight">
          Tombolone
        </h1>
        <p className="text-sm font-semibold text-[var(--control-muted)]" aria-live="polite">
          {state.drawn.length} / {state.total} estratti
        </p>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setSettingsOpen(true)}
        >
          Impostazioni
        </button>
      </header>

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-1">
        <main className="min-h-0 rounded-[18px] border border-[var(--control-border)] bg-[var(--control-panel)] p-3">
          <NumberBoard
            drawn={state.drawn}
            lastDrawn={lastDrawn}
            variant="control"
            onSelect={(n) => void mutate(() => draw(n))}
          />
        </main>

        <aside className="flex min-h-0 flex-col gap-4">
          <ActionBar
            onOpenProjection={() => void handleOpenProjection()}
            onUndo={() => void mutate(undo, "Ultimo numero annullato")}
            onReset={() => setResetOpen(true)}
            canUndo={hasDrawnNumbers}
            canReset={hasDrawnNumbers}
            busy={busy}
          />
          <DrawForm onSubmit={handleDrawSubmit} disabled={busy} />
          <LastSix last6={state.last6} />
        </aside>
      </div>

      <footer className="flex shrink-0 items-center gap-4 border-t border-[var(--control-border)] px-6 py-2 text-xs text-[var(--control-muted)]">
        <span>{projectionLabel(projection)}</span>
        <span className="ml-auto">Digita un numero e premi Invio per estrarre</span>
      </footer>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <ResetDialog
        open={resetOpen}
        onCancel={() => setResetOpen(false)}
        onConfirm={() => void handleResetConfirm()}
      />

      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        appVersion={appVersion}
        saving={savingSettings}
        onClose={() => setSettingsOpen(false)}
        onSave={(next) => void handleSaveSettings(next)}
        onNotifyError={(message) => pushToast(message, "error")}
      />
    </div>
  );
}

function projectionLabel(projection: ProjectionStatus | null): string {
  if (!projection?.open) return "Proiezione chiusa";
  if (projection.fallback) return "Proiezione aperta in finestra (nessun secondo monitor)";
  return `Proiezione aperta${projection.monitor ? ` su ${projection.monitor}` : ""}`;
}
