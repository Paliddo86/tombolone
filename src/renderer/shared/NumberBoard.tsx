import { useEffect, useRef, useState, type CSSProperties } from "react";

import {
  BOARD_COLUMNS,
  BOARD_NUMBERS,
  BOARD_ROWS,
  isDrawn,
} from "../../shared/game";

interface NumberBoardProps {
  drawn: readonly number[];
  /** Se presente la cella diventa un bottone; assente = tabellone di sola lettura. */
  onSelect?: (n: number) => void;
}

/**
 * Tabellone 10 × 9 con celle quadrate.
 *
 * La cella è calcolata in px da `ResizeObserver` (formula di PLAN §6.1): `floor(min(w/10, h/9))`.
 * Così le celle restano quadrate e il tabellone non produce mai scroll, invece di affidarsi a
 * `vh`/`aspect-ratio` che divergono tra WebKit e WebView2.
 */
export function NumberBoard({ drawn, onSelect }: NumberBoardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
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

  const boardStyle = {
    "--cell": `${cell}px`,
    "--digit": `${Math.round(cell * 0.46)}px`,
  } as CSSProperties;

  return (
    <div
      ref={containerRef}
      className="grid h-full w-full place-items-center overflow-hidden"
    >
      {cell > 0 ? (
        <div className="board" style={boardStyle}>
          {BOARD_NUMBERS.map((n) => {
            const cellIsDrawn = isDrawn(drawn, n);
            const label = cellIsDrawn ? `${n}, estratto` : `${n}`;

            if (onSelect) {
              return (
                <button
                  key={n}
                  type="button"
                  className="cell"
                  data-drawn={cellIsDrawn}
                  aria-pressed={cellIsDrawn}
                  aria-label={label}
                  onClick={() => onSelect(n)}
                >
                  <span>{n}</span>
                </button>
              );
            }

            return (
              <div key={n} className="cell" data-drawn={cellIsDrawn} aria-label={label}>
                <span>{n}</span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
