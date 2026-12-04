import { mostRecent } from "../../shared/game";
import { NumberBoard } from "../shared/NumberBoard";
import { useGameState } from "../shared/useGameState";

/**
 * Proiezione: sola lettura.
 *
 * Nessun comando di mutazione viene invocato da questa finestra; lo stato arriva solo da
 * `get_state` + evento `game:state`. Header e tabellone sono in flow verticale: la banda del
 * titolo riserva spazio reale, non è mai un overlay sul tabellone.
 */
export function ProjectionScreen() {
  const { state } = useGameState();

  return (
    <div
      className="flex h-full flex-col overflow-hidden"
      style={{ background: "var(--bg-projection)", color: "var(--ink)" }}
    >
      <header
        className="flex shrink-0 items-center gap-4 px-6"
        style={{ height: "clamp(72px, 12vh, 168px)" }}
      >
        <h1
          className="min-w-0 flex-1 truncate font-bold leading-none"
          style={{ fontSize: "clamp(24px, 6vh, 96px)" }}
        >
          Tombolone
        </h1>
        {/* Logo di fallback: il logo custom arriva dalle impostazioni in Fase 5. */}
        <div
          className="grid shrink-0 place-items-center rounded-[10px] px-4"
          style={{
            background: "var(--brand)",
            color: "var(--ink)",
            height: "70%",
            fontSize: "clamp(14px, 3vh, 40px)",
          }}
          aria-label="Tombolone"
        >
          <span className="font-extrabold tracking-[0.2em]">TOM</span>
        </div>
      </header>

      <main className="min-h-0 flex-1 px-4 pb-4">
        <NumberBoard drawn={state.drawn} lastDrawn={mostRecent(state.last6)} variant="projection" />
      </main>
    </div>
  );
}
