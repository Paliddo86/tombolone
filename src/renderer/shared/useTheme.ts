import { useEffect } from "react";

import type { Theme } from "../../shared/settings";

/**
 * Applica il tema salvato a `<html data-theme>`.
 *
 * I token CSS cambiano a livello di radice, così controllo e proiezione condividono gli stessi
 * valori (colori, bordi, celle) senza duplicare palette nei componenti.
 */
export function useTheme(theme: Theme) {
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
}
