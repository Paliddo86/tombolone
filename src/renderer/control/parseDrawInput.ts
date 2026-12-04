import { TOTAL_NUMBERS } from "../../shared/game";

/**
 * Interpreta il campo "Estrai un numero": solo cifre e solo 1..90.
 *
 * La validazione autorevole resta nel backend (range, duplicati); qui si scarta l'input che non
 * può essere un numero valido, così l'errore arriva subito senza un round-trip IPC.
 */
export function parseDrawInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return null;

  const parsed = Number.parseInt(trimmed, 10);
  return parsed >= 1 && parsed <= TOTAL_NUMBERS ? parsed : null;
}
