import { useEffect, useState } from "react";

import { getProjectionStatus, type ProjectionStatus } from "../../lib/commands";
import { listenProjectionStatus } from "../../lib/events";
import { mostRecent } from "../../shared/game";
import { useGameState } from "../shared/useGameState";
import { useLogo } from "../shared/useLogo";
import { useSettings } from "../shared/useSettings";
import { useTheme } from "../shared/useTheme";
import { NumberBoard } from "../shared/NumberBoard";
import { ProjectionFallbackNote } from "./ProjectionFallbackNote";
import { ProjectionHeader } from "./ProjectionHeader";

/**
 * Proiezione: sola lettura, nessun comando di mutazione.
 *
 * Griglia verticale a tre righe: banda header (`clamp`), eventuale banner di fallback, tabellone
 * che occupa il resto (`minmax(0, 1fr)`). Il tabellone è l'unico elemento che si ridimensiona,
 * quindi non produce mai scroll né overflow.
 */
export function ProjectionScreen() {
  const { state } = useGameState();
  const { settings } = useSettings();
  const logoSrc = useLogo();
  const [status, setStatus] = useState<ProjectionStatus | null>(null);

  useTheme(settings.theme);

  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;

    void listenProjectionStatus((next) => {
      if (!disposed) setStatus(next);
    }).then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    });

    // L'evento emesso all'apertura può precedere il montaggio della webview: si chiede lo stato.
    void getProjectionStatus()
      .then((current) => {
        if (!disposed) setStatus(current);
      })
      .catch((error: unknown) => {
        console.error("get_projection_status fallita", error);
      });

    return () => {
      disposed = true;
      stop?.();
    };
  }, []);

  return (
    <div className="projection-root">
      <ProjectionHeader
        title={settings.title}
        logoSrc={logoSrc}
        showTitle={settings.show_title}
        showLogo={settings.show_logo}
      />

      <main className="projection-stage">
        <NumberBoard
          drawn={state.drawn}
          lastDrawn={mostRecent(state.last6)}
          variant="projection"
        />
      </main>

      {/* Nota in fondo, sotto il tabellone: una riga sottile, nessuna banda. */}
      {status?.fallback ? <ProjectionFallbackNote /> : null}
    </div>
  );
}
