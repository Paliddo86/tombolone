/** Tipi delle impostazioni persistite, speculari a `src-tauri/src/settings.rs`. */

export type Theme = "classic" | "dark" | "high_contrast";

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

/** Default identici a `Settings::default()` lato Rust (unica autorità: il backend). */
export const DEFAULT_SETTINGS: Settings = {
  title: "Tombolone",
  logo_path: null,
  theme: "classic",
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

/** Solo link espliciti e sicuri: `mailto:` per l'email, `http(s):` per il sito. */
export function emailHref(email: string | null): string | null {
  const value = email?.trim() ?? "";
  return value.length > 0 ? `mailto:${value}` : null;
}

export function websiteHref(website: string | null): string | null {
  const value = website?.trim() ?? "";
  if (!value) return null;
  return /^https?:\/\//i.test(value) ? value : null;
}

export function isSameSettings(left: Settings, right: Settings): boolean {
  return (
    left.title === right.title &&
    left.theme === right.theme &&
    left.logo_path === right.logo_path &&
    left.author.name === right.author.name &&
    left.author.email === right.author.email &&
    left.author.website === right.author.website &&
    left.author.location === right.author.location &&
    left.author.year === right.author.year
  );
}
