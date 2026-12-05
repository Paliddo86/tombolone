import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useState } from "react";

import { version as appVersion } from "../../../package.json";
import {
  clearLogo,
  closeProjection,
  commandErrorMessage,
  getProjectionStatus,
  draw,
  openProjection,
  reset,
  setLogo,
  setSettings,
  undo,
  type ProjectionStatus,
} from "../../lib/commands";
import { listenPersistError, listenProjectionStatus } from "../../lib/events";
import { mostRecent, type GameSnapshot } from "../../shared/game";
import type { Settings } from "../../shared/settings";
import { NumberBoard } from "../shared/NumberBoard";
import { ToastStack } from "../shared/ToastStack";
import { useGameState } from "../shared/useGameState";
import { useLogo } from "../shared/useLogo";
import { useSettings } from "../shared/useSettings";
import { useTheme } from "../shared/useTheme";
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
  const logoPreviewUrl = useLogo();

  const [projection, setProjection] = useState<ProjectionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingLogo, setSavingLogo] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    async function start() {
      // Listener prima del getter: nessun cambio di stato perso nel buco di avvio.
      unlisten = await listenProjectionStatus((status) => {
        if (!disposed) setProjection(status);
      });
      if (disposed) {
        unlisten();
        return;
      }

      // Dopo un reload della webview la proiezione può essere già aperta: lo stato va riletto,
      // altrimenti il footer direbbe "chiusa" e mancherebbe "Chiudi proiezione".
      const status = await getProjectionStatus();
      if (!disposed) setProjection(status);
    }

    void start().catch((error: unknown) => {
      console.error("sottoscrizione projection:status/get_projection_status fallita", error);
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // Errore di persistenza: toast persistente e deduplicato (il backend emette una volta per
  // messaggio distinto).
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    void listenPersistError((message) => {
      if (!disposed) {
        pushToast(message || "Impossibile salvare la partita su disco", "error", {
          sticky: true,
        });
      }
    }).then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [pushToast]);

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

  const handleCloseProjection = useCallback(async () => {
    try {
      setProjection(await closeProjection());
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

  useTheme(settings.theme);

  const handleChooseLogo = useCallback(async () => {
    if (savingLogo) return;
    try {
      const picked = await openFileDialog({
        multiple: false,
        directory: false,
        title: "Scegli il logo della proiezione",
        filters: [
          { name: "Immagini", extensions: ["png", "jpg", "jpeg", "webp"] },
        ],
      });
      if (typeof picked !== "string") return;

      setSavingLogo(true);
      setLogoError(null);
      applySettings(await setLogo(picked));
      pushToast("Logo aggiornato");
    } catch (error) {
      const message = commandErrorMessage(error);
      setLogoError(message);
      pushToast(message, "error");
    } finally {
      setSavingLogo(false);
    }
  }, [applySettings, pushToast, savingLogo]);

  const handleClearLogo = useCallback(async () => {
    if (savingLogo) return;
    setSavingLogo(true);
    setLogoError(null);
    try {
      applySettings(await clearLogo());
      pushToast("Logo applicazione ripristinato");
    } catch (error) {
      const message = commandErrorMessage(error);
      setLogoError(message);
      pushToast(message, "error");
    } finally {
      setSavingLogo(false);
    }
  }, [applySettings, pushToast, savingLogo]);

  const lastDrawn = mostRecent(state.last6);
  const hasDrawnNumbers = state.drawn.length > 0;
  // Con un overlay aperto il contenuto sottostante è inerte: niente Tab che esce dal modale.
  const overlayOpen = resetOpen || settingsOpen;

  return (
    <div className="h-full bg-[var(--app-bg)] text-[var(--text)]">
      <div className="flex h-full flex-col" inert={overlayOpen}>
      <header className="flex shrink-0 items-center gap-4 border-b border-[var(--panel-border)] px-6 py-3">
        <h1 className="mr-auto text-2xl leading-tight font-extrabold tracking-tight">
          Tombolone
        </h1>
        <p className="text-sm font-semibold text-[var(--text-muted)]" aria-live="polite">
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
        <main className="min-h-0 rounded-[18px] border border-[var(--panel-border)] bg-[var(--panel-bg)] p-3">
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
            onCloseProjection={() => void handleCloseProjection()}
            projectionOpen={projection?.open ?? false}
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

      <footer className="flex shrink-0 items-center gap-4 border-t border-[var(--panel-border)] px-6 py-2 text-xs text-[var(--text-muted)]">
        <span>{projectionLabel(projection)}</span>
        <span className="ml-auto">Digita un numero e premi Invio per estrarre</span>
      </footer>
      </div>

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
        savingLogo={savingLogo}
        logoPreviewUrl={logoPreviewUrl}
        logoError={logoError}
        onClose={() => setSettingsOpen(false)}
        onSave={(next) => void handleSaveSettings(next)}
        onChooseLogo={() => void handleChooseLogo()}
        onClearLogo={() => void handleClearLogo()}
        onNotifyError={(message) => pushToast(message, "error")}
      />
    </div>
  );
}

function projectionLabel(projection: ProjectionStatus | null): string {
  const mode = projection?.mode === "windowed" ? "finestra ridimensionabile" : "schermo intero";

  if (!projection?.open) return `Proiezione chiusa · modalità ${mode}`;
  if (projection.fallback) {
    return `Proiezione aperta in finestra (nessun secondo monitor) · modalità ${mode}`;
  }
  return `Proiezione aperta${projection.monitor ? ` su ${projection.monitor}` : ""} · modalità ${mode}`;
}
