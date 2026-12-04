import { useEffect, useState } from "react";

import { readLogoDataUrl } from "../../lib/commands";
import { listenSettings } from "../../lib/events";

/**
 * Data URL del logo normalizzato dal backend.
 *
 * Listener registrato **prima** della prima lettura: un `settings:changed` immediato (import logo
 * subito dopo l'avvio) non viene perso. Il backend ha la sua cache, quindi la rilettura è cheap.
 */
export function useLogo(): string | null {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    async function load() {
      const url = await readLogoDataUrl();
      if (!disposed) setDataUrl(url);
    }

    async function start() {
      unlisten = await listenSettings(() => {
        void load().catch((error: unknown) => {
          console.error("read_logo_data_url fallita", error);
        });
      });
      if (disposed) {
        unlisten();
        return;
      }
      await load();
    }

    void start().catch((error: unknown) => {
      console.error("sottoscrizione settings:changed/read_logo_data_url fallita", error);
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  return dataUrl;
}
