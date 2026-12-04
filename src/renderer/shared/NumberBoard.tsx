import { useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  BOARD_COLUMNS,
  BOARD_NUMBERS,
  BOARD_ROWS,
  isDrawn,
} from "../../shared/game";

export type BoardVariant = "control" | "projection";

interface NumberBoardProps {
  drawn: readonly number[];
  /** Ultimo numero estratto: riceve un anello di evidenziazione. */
  lastDrawn?: number | null;
  /** Se presente la cella diventa un bottone; assente = tabellone di sola lettura. */
  onSelect?: (n: number) => void;
  variant?: BoardVariant;
}

/**
 * Tabellone 10 × 9 con celle quadrate.
 *
 * La cella è calcolata in px da `ResizeObserver`: `floor(min(w/10, h/9))`. Così le celle restano
 * quadrate e il tabellone non produce mai scroll, invece di affidarsi a `vh`/`aspect-ratio` che
 * divergono tra WebKit e WebView2.
 */
export function NumberBoard({
  drawn,
  lastDrawn = null,
  onSelect,
  variant = "control",
}: NumberBoardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [cell, setCell] = useState(0);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const side = Math.min(rect.width / BOARD_COLUMNS, rect.height / BOARD_ROWS);
      // floor obbligatorio: 1 px di errore su 10 colonne = bordo storto.
      setCell(Math.max(0, Math.floor(side)));
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  // La proiezione usa cifre più grandi (leggibilità a 6–8 m): 0.5 della cella, il controllo 0.46.
  const digitRatio = variant === "projection" ? 0.5 : 0.46;

  // Dimensioni via CSSOM (non attributo `style`): la CSP di produzione non consente stili inline.
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    board.style.setProperty("--cell", `${cell}px`);
    board.style.setProperty("--digit", `${Math.max(16, Math.round(cell * digitRatio))}px`);
  }, [cell, digitRatio]);

  return (
    <div
      ref={containerRef}
      className="grid h-full w-full place-items-center overflow-hidden"
    >
      {cell > 0 ? (
        <div ref={boardRef} className={`board board--${variant}`}>
          {BOARD_NUMBERS.map((n) => {
            const cellIsDrawn = isDrawn(drawn, n);
            const cellIsLast = cellIsDrawn && lastDrawn === n;
            const label = cellIsDrawn
              ? cellIsLast
                ? `${n}, ultimo estratto`
                : `${n}, estratto`
              : `${n}`;
            const stateAttributes = {
              "data-drawn": cellIsDrawn,
              "data-last": cellIsLast,
            };

            if (onSelect) {
              return (
                <button
                  key={n}
                  type="button"
                  className="cell"
                  {...stateAttributes}
                  aria-pressed={cellIsDrawn}
                  aria-label={label}
                  onClick={() => onSelect(n)}
                >
                  <span>{n}</span>
                </button>
              );
            }

            return (
              <div key={n} className="cell" {...stateAttributes} aria-label={label}>
                <span>{n}</span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
