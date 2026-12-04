export const TOTAL_NUMBERS = 90;
export const HISTORY_LIMIT = 6;
export const BOARD_COLUMNS = 10;
export const BOARD_ROWS = 9;

/** Copia dello stato prodotta dal backend (comando `cmd_get_state` o evento `game:state`). */
export interface GameSnapshot {
  /** Ordine di estrazione, 1..90, senza duplicati. */
  drawn: number[];
  /** Ultimi 6 estratti, dal più vecchio al più recente (`= drawn.slice(-6)`). */
  last6: number[];
  /** Versione monotona dello stato: gli eventi con rev <= revLocale vanno scartati. */
  rev: number;
  total: number;
}

export const EMPTY_SNAPSHOT: GameSnapshot = {
  drawn: [],
  last6: [],
  rev: 0,
  total: TOTAL_NUMBERS,
};

/** Numeri del tabellone in ordine row-major (riga 1: 1–10 … riga 9: 81–90). */
export const BOARD_NUMBERS: readonly number[] = Array.from(
  { length: TOTAL_NUMBERS },
  (_, index) => index + 1,
);

export function isDrawn(drawn: readonly number[], n: number): boolean {
  return drawn.includes(n);
}

export function lastSix(drawn: readonly number[]): number[] {
  return drawn.slice(-HISTORY_LIMIT);
}

/** Ultimo numero estratto (quello più recente), `null` se la partita è vuota. */
export function mostRecent(last6: readonly number[]): number | null {
  return last6.length > 0 ? last6[last6.length - 1] : null;
}

/** `true` se l'evento è vecchio o duplicato rispetto alla revisione locale. */
export function isStale(localRev: number, incomingRev: number): boolean {
  return incomingRev <= localRev;
}
