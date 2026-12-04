import { useCallback, useEffect, useState } from "react";

import { getSettings } from "../../lib/commands";
import { listenSettings } from "../../lib/events";
import { DEFAULT_SETTINGS, isSameSettings, type Settings } from "../../shared/settings";

/**
 * Impostazioni condivise con il backend.
 *
 * Il backend resta l'autorità: qui si applica ciò che risponde `cmd_set_settings` o che arriva
 * dall'evento `settings:changed`, senza dedurre stato locale.
 */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  const applySettings = useCallback((next: Settings) => {
    setSettings((current) => (isSameSettings(current, next) ? current : next));
  }, []);

  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;

    void listenSettings((next) => {
      if (!disposed) applySettings(next);
    }).then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    });

    void getSettings()
      .then((next) => {
        if (!disposed) applySettings(next);
      })
      .catch((error: unknown) => {
        console.error("get_settings fallita", error);
      });

    return () => {
      disposed = true;
      stop?.();
    };
  }, [applySettings]);

  return { settings, applySettings };
}
