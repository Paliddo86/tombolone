import { useCallback, useEffect, useState } from "react";

import { checkUpdate, type UpdateInfo } from "../../lib/commands";

/** Attesa prima del controllo: l'avvio dell'app ha la priorità, il banner arriva dopo. */
export const UPDATE_DELAY_MS = 3000;

/** Versione che l'utente ha scelto di non vedere più per questa installazione. */
export const SKIPPED_VERSION_KEY = "tombolone.update.skipped";

// `localStorage` può non esserci (SSR) o lanciare (storage disabilitato nei test jsdom): un
// controllo aggiornamenti non deve mai rompere l'avvio dell'app.
function readSkippedVersion(): string | null {
  try {
    return window.localStorage.getItem(SKIPPED_VERSION_KEY);
  } catch {
    return null;
  }
}

function writeSkippedVersion(version: string): void {
  try {
    window.localStorage.setItem(SKIPPED_VERSION_KEY, version);
  } catch (error: unknown) {
    console.debug("versione saltata non salvata", error);
  }
}

/**
 * Controllo aggiornamenti all'avvio, senza installazione in-app.
 *
 * Dopo `UPDATE_DELAY_MS` chiede l'ultima release al backend e espone `update` solo se c'è una
 * versione nuova e non è quella che l'utente ha saltato. Errori e assenza di rete restano
 * silenziosi (un solo `console.debug`): il controllo è un extra, non un requisito d'avvio, e non
 * c'è alcun retry automatico.
 */
export function useUpdateCheck() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);

  useEffect(() => {
    let disposed = false;

    const timer = window.setTimeout(() => {
      void checkUpdate()
        .then((info) => {
          if (disposed || !info.available) return;
          if (readSkippedVersion() === info.latest) return;
          setUpdate(info);
        })
        .catch((error: unknown) => {
          console.debug("controllo aggiornamenti non disponibile", error);
        });
    }, UPDATE_DELAY_MS);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, []);

  /** Nasconde il banner fino al prossimo avvio (nessuna versione memorizzata). */
  const dismiss = useCallback(() => setUpdate(null), []);

  /** Nasconde il banner e non lo ripropone più per questa versione. */
  const skipVersion = useCallback(() => {
    if (update) writeSkippedVersion(update.latest);
    setUpdate(null);
  }, [update]);

  return { update, dismiss, skipVersion };
}
