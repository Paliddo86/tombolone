import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// Lettura diretta del sorgente CSS: i plugin Vite trasformano gli import `?raw`, qui serve
// il testo esatto delle regole.
const css = readFileSync(fileURLToPath(new URL("./app.css", import.meta.url)), "utf8");

/**
 * Contratto CSS della banda di proiezione.
 *
 * Non essendoci un browser reale nei test, si verifica il foglio di stile: sono proprio le regole
 * (altezza definita, overflow nascosto, niente percentuali su altezze indefinite) che tenevano
 * titolo e logo fuori dalla banda.
 */
function rule(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`regola non trovata: ${selector}`);
  const end = css.indexOf("}", start);
  return css.slice(start, end);
}

describe("CSS proiezione: banda header e palette", () => {
  it("l'header ha altezza definita, riga esplicita e overflow nascosto", () => {
    const header = rule(".projection-header");
    expect(header).toContain("--header-h: clamp(56px, 9vh, 140px)");
    expect(header).toContain("height: var(--header-h)");
    expect(header).toContain("overflow: hidden");
    expect(header).toContain("display: grid");
    // Senza riga esplicita le percentuali dei figli si risolvevano ad auto (logo gigante).
    expect(header).toContain("grid-template-rows: minmax(0, 1fr)");
    // Tre colonne: spaziatore | titolo | logo → titolo centrato rispetto alla finestra.
    expect(header).toContain("grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr)");
  });

  it("il titolo è centrato nella colonna centrale e il logo resta a destra", () => {
    const title = rule(".projection-title");
    expect(title).toContain("grid-column: 2");
    expect(title).toContain("text-align: center");

    const slot = rule(".projection-logo-slot");
    expect(slot).toContain("grid-column: 3");
    expect(slot).toContain("justify-self: end");
  });

  it("la nota single-monitor è discreta e non intercetta click", () => {
    const note = rule(".projection-banner");
    expect(note).toContain("font-size: clamp(10px, 1.2vmin, 14px)");
    expect(note).toContain("pointer-events: none");
    expect(note).toContain("background: transparent");
    expect(note).toContain("border: 0");
    expect(note).toContain("color: color-mix(in srgb, var(--text) 55%, transparent)");
  });

  it("lo slot del logo è ancorato alla banda con un tetto di larghezza", () => {
    const slot = rule(".projection-logo-slot");
    expect(slot).toContain("height: 100%");
    expect(slot).toContain("min-width: 0");
    expect(slot).toContain("min-height: 0");
    expect(slot).toContain("overflow: hidden");
    expect(slot).toContain("max-width: clamp(96px, 24vw, 360px)");
    expect(slot).not.toContain("height: 70%");
  });

  it("il logo non usa percentuali: limiti in px derivati da --header-h", () => {
    const logo = rule(".projection-logo");
    expect(logo).toContain("height: auto");
    expect(logo).toContain("width: auto");
    expect(logo).toContain("max-height: calc(var(--header-h) * 0.78)");
    expect(logo).toContain("max-width: min(clamp(96px, 24vw, 360px), calc(var(--header-h) * 4))");
    expect(logo).toContain("object-fit: contain");
    expect(logo).not.toContain("height: 100%");
  });

  it("il fallback icona ha un'altezza in clamp, non percentuale", () => {
    const fallback = rule(".projection-logo--app");
    expect(fallback).toContain("height: clamp(28px, 5.2vh, 76px)");
    expect(fallback).toContain("opacity: 0.72");
    expect(fallback).not.toContain("height: 78%");
  });

  it("la proiezione ha palette propria: nero, tabellone bianco, estratte arancio", () => {
    const root = rule(".projection-root");
    expect(root).toContain("--projection-bg: #000000");
    expect(root).toContain("--cell-bg: #ffffff");
    expect(root).toContain("--cell-ink: #12160f");
    expect(root).toContain("--drawn-bg: #fb923c");
    expect(root).toContain("--drawn-ink: #1a1207");
    expect(root).toContain("--ring: #fdba74");
  });

  it("la cella estratta è piena: niente trama, niente sottolineatura", () => {
    const drawn = rule('.cell[data-drawn="true"]');
    expect(drawn).toContain("background-color: var(--drawn-bg)");
    expect(drawn).toContain("box-shadow: inset 0 0 0 4px var(--drawn-ring)");
    expect(drawn).not.toContain("background-image");
    expect(drawn).not.toContain("repeating-linear-gradient");

    const drawnNumber = rule('.cell[data-drawn="true"] > span');
    expect(drawnNumber).toContain("font-weight: 900");
    expect(drawnNumber).not.toContain("text-decoration");
    expect(drawnNumber).not.toContain("underline");
  });

  it("il foglio di stile non contiene più trame sulle celle", () => {
    // L'unica sottolineatura rimasta è quella dei link nei crediti (.credit-link), non delle celle.
    expect(css).not.toContain("repeating-linear-gradient");
  });

  it("il titolo può restringersi senza uscire: min-width 0 + ellipsis", () => {
    const title = rule(".projection-title");
    expect(title).toContain("min-width: 0");
    expect(title).toContain("text-overflow: ellipsis");
    expect(title).toContain("overflow: hidden");
  });
});
