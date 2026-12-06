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
import { useUpdateCheck } from "../shared/useUpdateCheck";
import { ActionBar } from "./ActionBar";
import { LastSix } from "./LastSix";
import { ResetDialog } from "./ResetDialog";
import { SettingsDrawer } from "./SettingsDrawer";
import { UpdateBanner } from "./UpdateBanner";

export function ControlScreen() {
  const { state, applySnapshot } = useGameState();
  const { settings, applySettings } = useSettings();
  const { toasts, pushToast, dismissToast } = useToasts();
  const logoPreviewUrl = useLogo();
  const { update, dismiss: dismissUpdate, skipVersion } = useUpdateCheck();

  const [projection, setProjection] = useState<ProjectionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingLogo, setSavingLogo] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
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
      const status = await openProjection();
      setProjection(status);
      // Il toast conferma che il comando ha funzionato: senza, un fallimento silenzioso di
      // `show()` lasciava l'utente senza feedback.
      if (status.open) pushToast("Proiezione aperta");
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

  const handleResetConfirm = useCallback(async () => {
    setResetOpen(false);
    await mutate(reset, "Partita azzerata");
  }, [mutate]);

  const handleSaveSettings = useCallback(
    async (next: Settings) => {
      if (savingSettings) return;
      setSavingSettings(true);
      // Ogni tentativo riparte senza errore: un vecchio messaggio non deve sovrapporsi al nuovo.
      setSaveError(null);
      try {
        applySettings(await setSettings(next));
        pushToast("Impostazioni salvate");
      } catch (error) {
        const message = commandErrorMessage(error);
        setSaveError(message);
        pushToast(message, "error");
      } finally {
        setSavingSettings(false);
      }
    },
    [applySettings, pushToast, savingSettings],
  );

  useTheme(settings.theme);

  // Errore fantasma: un timeout seguito da un salvataggio riuscito (o la chiusura del pannello)
  // non deve lasciare in cima al drawer un messaggio che non vale più.
  useEffect(() => {
    if (!settingsOpen) setSaveError(null);
  }, [settingsOpen]);

  useEffect(() => {
    setSaveError(null);
  }, [settings]);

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
      <header className="flex shrink-0 items-center gap-4 border-b border-[var(--panel-border)] px-6 py-2">
        <h1 className="mr-auto text-2xl leading-tight font-extrabold tracking-tight">
          Tombolone{" "}
          <span className="app-version">v{appVersion}</span>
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

      {update && (
        <UpdateBanner update={update} onDismiss={dismissUpdate} onSkipVersion={skipVersion} />
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
        {/* Comandi e storico in una sola fascia: il tabellone prende tutta l'altezza che resta. */}
        <div className="flex shrink-0 flex-wrap items-center gap-4">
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
          <LastSix last6={state.last6} />
        </div>

        <main className="min-h-0 flex-1 rounded-[18px] border border-[var(--panel-border)] bg-[var(--panel-bg)] p-2">
          <NumberBoard
            drawn={state.drawn}
            lastDrawn={lastDrawn}
            variant="control"
            onSelect={(n) => void mutate(() => draw(n))}
          />
        </main>
      </div>

      <footer className="flex shrink-0 items-center gap-4 border-t border-[var(--panel-border)] px-6 py-2 text-xs text-[var(--text-muted)]">
        <span>{projectionLabel(projection)}</span>
        <span className="ml-auto">Clicca un numero del tabellone per estrarlo</span>
      </footer>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismissToast} drawerOpen={settingsOpen} />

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
        saveError={saveError}
        onClose={() => setSettingsOpen(false)}
        onSave={(next) => void handleSaveSettings(next)}
        onChooseLogo={() => void handleChooseLogo()}
        onClearLogo={() => void handleClearLogo()}
        onDismissSaveError={() => setSaveError(null)}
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
