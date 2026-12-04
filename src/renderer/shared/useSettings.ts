import { useCallback, useEffect, useState } from "react";

import { getSettings } from "../../lib/commands";
import { listenSettings } from "../../lib/events";
import { DEFAULT_SETTINGS, isSameSettings, type Settings } from "../../shared/settings";

/**
 * Impostazioni condivise con il backend.
 *
 * Il backend resta l'autorità: qui si applica ciò che risponde `cmd_set_settings` o che arriva
 * dall'evento `settings:changed`, senza dedurre stato locale. Listener registrato **prima** della
 * prima lettura, così nessun cambiamento cade nel buco tra mount e `get_settings`.
 */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  const applySettings = useCallback((next: Settings) => {
    setSettings((current) => (isSameSettings(current, next) ? current : next));
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    async function start() {
      unlisten = await listenSettings((next) => {
        if (!disposed) applySettings(next);
      });
      if (disposed) {
        unlisten();
        return;
      }

      const next = await getSettings();
      if (!disposed) applySettings(next);
    }

    void start().catch((error: unknown) => {
      console.error("sottoscrizione settings:changed/get_settings fallita", error);
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [applySettings]);

  return { settings, applySettings };
}
