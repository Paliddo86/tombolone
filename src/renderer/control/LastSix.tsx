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
    <section className="min-w-0 flex-1 rounded-[18px] border border-[var(--panel-border)] bg-[var(--panel-bg)] px-3 py-2">
      <header className="mb-1.5 flex items-baseline justify-between">
        <h2 className="text-sm font-bold tracking-wide uppercase">Ultimi 6</h2>
        <span className="text-xs text-[var(--text-muted)]">uscita →</span>
      </header>
      <ol className="flex flex-wrap gap-2">
        {slots.map((value, index) => {
          const isLast = index === lastFilledIndex;
          return (
            <li key={index} className="w-[68px]">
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
