import { HISTORY_LIMIT } from "../../shared/game";

interface LastSixProps {
  last6: readonly number[];
}

/**
 * Storico ultimi 6 in ordine di uscita (dal più vecchio al più recente).
 * Gli slot non ancora riempiti restano visibili con placeholder `—`.
 */
export function LastSix({ last6 }: LastSixProps) {
  const slots = Array.from({ length: HISTORY_LIMIT }, (_, index) => last6[index] ?? null);
  const lastFilledIndex = last6.length - 1;

  return (
    <section className="rounded-[18px] border border-[var(--control-border)] bg-[var(--control-panel)] p-4">
      <header className="mb-3 flex items-baseline justify-between">
        <h2 className="text-sm font-bold tracking-wide uppercase">Ultimi 6</h2>
        <span className="text-xs text-[var(--control-muted)]">uscita →</span>
      </header>
      <ol className="grid grid-cols-3 gap-3">
        {slots.map((value, index) => {
          const isLast = index === lastFilledIndex;
          return (
            <li key={index}>
              <div
                className="last-six-slot"
                data-filled={value !== null}
                data-last={isLast}
                aria-label={
                  value === null
                    ? `Slot ${index + 1} vuoto`
                    : isLast
                      ? `Ultimo estratto: ${value}`
                      : `Uscita ${index + 1}: ${value}`
                }
              >
                <span className="last-six-value">{value ?? "—"}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
