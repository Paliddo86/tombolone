import { useEffect, useState } from "react";

import { getProjectionStatus, type ProjectionStatus } from "../../lib/commands";
import { listenProjectionStatus } from "../../lib/events";
import { mostRecent } from "../../shared/game";
import { useGameState } from "../shared/useGameState";
import { useLogo } from "../shared/useLogo";
import { useSettings } from "../shared/useSettings";
import { useTheme } from "../shared/useTheme";
import { NumberBoard } from "../shared/NumberBoard";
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
    <div
      className="grid h-full grid-rows-[auto_auto_minmax(0,1fr)] overflow-hidden"
      style={{ background: "var(--projection-bg)", color: "var(--text)" }}
    >
      <ProjectionHeader title={settings.title} logoSrc={logoSrc} />

      {status?.fallback ? (
        <p className="projection-banner" role="status">
          Nessun secondo monitor rilevato — modalità finestra
        </p>
      ) : null}

      <main className="projection-stage">
        <NumberBoard
          drawn={state.drawn}
          lastDrawn={mostRecent(state.last6)}
          variant="projection"
        />
      </main>
    </div>
  );
}
