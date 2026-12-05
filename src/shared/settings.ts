/** Tipi delle impostazioni persistite, speculari a `src-tauri/src/settings.rs`. */

export type Theme = "classic" | "dark" | "high_contrast";

/** Come si presenta la finestra di proiezione (`fullscreen` = borderless a copertura totale). */
export type ProjectionMode = "fullscreen" | "windowed";

export interface AuthorInfo {
  name: string;
  email: string | null;
  website: string | null;
  location: string | null;
  year: number;
}

export interface Settings {
  title: string;
  logo_path: string | null;
  theme: Theme;
  projection_mode: ProjectionMode;
  /** Mostra il titolo nella banda della proiezione (default true). */
  show_title: boolean;
  /** Mostra il logo nella banda della proiezione (default true). */
  show_logo: boolean;
  author: AuthorInfo;
}

export const MAX_TITLE_LENGTH = 80;

export const THEME_OPTIONS: ReadonlyArray<{
  value: Theme;
  label: string;
  hint: string;
}> = [
  { value: "classic", label: "Classica", hint: "Sala illuminata, tabellone chiaro" },
  { value: "dark", label: "Scura", hint: "Sala buia, massimo contrasto" },
  { value: "high_contrast", label: "Alto contrasto", hint: "Leggibilità a distanza" },
];

export const PROJECTION_MODE_OPTIONS: ReadonlyArray<{
  value: ProjectionMode;
  label: string;
  hint: string;
}> = [
  {
    value: "fullscreen",
    label: "Schermo intero (copre il monitor)",
    hint: "Borderless sul monitor scelto, ideale per proiettore o TV.",
  },
  {
    value: "windowed",
    label: "Finestra ridimensionabile",
    hint: "Decorazioni di sistema: il tabellone si ricalcola e resta quadrato.",
  },
];

/** Default identici a `Settings::default()` lato Rust (unica autorità: il backend). */
export const DEFAULT_SETTINGS: Settings = {
  title: "Tombolone",
  logo_path: null,
  theme: "classic",
  projection_mode: "fullscreen",
  show_title: true,
  show_logo: true,
  author: {
    name: "Paliddo86",
    email: null,
    website: null,
    location: null,
    year: 2026,
  },
};

/** Valore credito con fallback: mai link o testo inventati. */
export function creditValue(value: string | null): string {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : "—";
}

/**
 * Email accettabile in un `mailto:`: niente spazi, newline o caratteri di controllo (header
 * injection nel client di posta) e forma `locale@dominio.tld`.
 */
const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** `mailto:` solo per email valide; altrimenti `null` (la riga mostra testo, non un link). */
export function emailHref(email: string | null): string | null {
  const value = email?.trim() ?? "";
  if (!value || /[\s\u0000-\u001f\u007f]/.test(value) || !EMAIL_PATTERN.test(value)) {
    return null;
  }
  return `mailto:${value}`;
}

/** Solo `https://`: la capability `opener:allow-open-url` è limitata a https e mailto. */
export function websiteHref(website: string | null): string | null {
  const value = website?.trim() ?? "";
  if (!value || /[\s\u0000-\u001f\u007f]/.test(value)) return null;
  return /^https:\/\//i.test(value) ? value : null;
}

export function isSameSettings(left: Settings, right: Settings): boolean {
  return (
    left.title === right.title &&
    left.theme === right.theme &&
    left.projection_mode === right.projection_mode &&
    left.show_title === right.show_title &&
    left.show_logo === right.show_logo &&
    left.logo_path === right.logo_path &&
    left.author.name === right.author.name &&
    left.author.email === right.author.email &&
    left.author.website === right.author.website &&
    left.author.location === right.author.location &&
    left.author.year === right.author.year
  );
}
