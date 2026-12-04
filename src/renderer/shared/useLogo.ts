import { useEffect, useState } from "react";

import { readLogoDataUrl } from "../../lib/commands";
import { listenSettings } from "../../lib/events";

/**
 * Data URL del logo normalizzato dal backend.
 *
 * Il backend ha la cache: qui si rilegge solo all'avvio e a ogni `settings:changed`
 * (import o clear del logo), così la proiezione si aggiorna senza riavvio.
 */
export function useLogo(): string | null {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;

    function load() {
      void readLogoDataUrl()
        .then((url) => {
          if (!disposed) setDataUrl(url);
        })
        .catch((error: unknown) => {
          console.error("read_logo_data_url fallita", error);
        });
    }

    void listenSettings(() => load()).then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    });
    load();

    return () => {
      disposed = true;
      stop?.();
    };
  }, []);

  return dataUrl;
}
