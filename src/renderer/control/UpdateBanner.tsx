import { openUrl } from "@tauri-apps/plugin-opener";
import { useState } from "react";

import type { UpdateInfo } from "../../lib/commands";

interface UpdateBannerProps {
  update: UpdateInfo;
  /** Nasconde il banner fino al prossimo avvio. */
  onDismiss: () => void;
  /** Nasconde il banner e non lo ripropone per questa versione. */
  onSkipVersion: () => void;
}

/**
 * Banner di notifica aggiornamento: nessuna installazione in-app, solo note della release e
 * apertura del browser sull'eseguibile giusto (scelto dal backend in base a OS e CPU).
 *
 * Il banner vive solo nella finestra di controllo e non ruba il focus: la partita resta la
 * priorità, l'aggiornamento è un'informazione. È una `region` e non uno `status`: l'annuncio
 * live resta sul solo testo della versione, non sull'intero blocco con le note.
 */
export function UpdateBanner({ update, onDismiss, onSkipVersion }: UpdateBannerProps) {
  const [openError, setOpenError] = useState<string | null>(null);

  // Il tag della release arriva come `v1.2.3`: in UI la versione si mostra senza prefisso.
  const latestVersion = displayVersion(update.latest);
  const currentVersion = displayVersion(update.current);

  // Piattaforma senza asset dedicato: il pulsante porta alla pagina della release.
  const targetUrl = update.download_url ?? update.release_url;
  const targetLabel = update.download_url
    ? (update.download_label ?? "Scarica l'aggiornamento")
    : "Apri la pagina della release";

  async function openTarget(url: string) {
    setOpenError(null);
    try {
      await openUrl(url);
    } catch (error: unknown) {
      setOpenError(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <section
      role="region"
      aria-label="Aggiornamento disponibile"
      className="flex shrink-0 flex-col gap-2 border-b border-[var(--panel-border)] px-6 py-3"
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <p className="text-base font-extrabold" aria-live="polite">
            Aggiornamento disponibile: versione {latestVersion}
          </p>
          <p className="text-xs font-semibold text-[var(--text-muted)]">
            Versione installata: {currentVersion}
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          aria-label={`${targetLabel}, versione ${latestVersion}`}
          onClick={() => void openTarget(targetUrl)}
        >
          {targetLabel}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onDismiss}>
          Più tardi
        </button>
        <button type="button" className="btn btn-ghost" onClick={onSkipVersion}>
          Salta questa versione
        </button>
      </div>

      {update.notes.length > 0 && (
        <details className="update-notes text-sm">
          <summary>Note della release</summary>
          <pre className="mt-2 max-h-48 overflow-auto rounded-[12px] border border-[var(--panel-border)] bg-[var(--app-bg)] p-3 text-xs leading-relaxed whitespace-pre-wrap font-[inherit]">
            {update.notes}
          </pre>
        </details>
      )}

      {openError && (
        <p className="text-xs font-semibold text-[var(--danger)]">
          Impossibile aprire il browser ({openError}). Copia il link e aprilo a mano:{" "}
          <span className="break-all select-all">{update.release_url}</span>
        </p>
      )}
    </section>
  );
}

/** `v1.2.3` → `1.2.3`: in UI la versione si mostra senza il prefisso del tag. */
function displayVersion(version: string): string {
  const trimmed = version.trim();
  const withoutPrefix = trimmed.replace(/^[vV]/, "");
  return withoutPrefix.length > 0 ? withoutPrefix : trimmed;
}
