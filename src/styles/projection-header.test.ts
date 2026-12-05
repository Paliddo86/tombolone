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
  it("l'header ha altezza definita e overflow nascosto", () => {
    const header = rule(".projection-header");
    expect(header).toContain("height: clamp(56px, 9vh, 140px)");
    expect(header).toContain("overflow: hidden");
    expect(header).toContain("display: flex");
  });

  it("lo slot del logo prende il 100% dell'altezza della banda (niente 70%)", () => {
    const slot = rule(".projection-logo-slot");
    expect(slot).toContain("height: 100%");
    expect(slot).not.toContain("height: 70%");
  });

  it("il logo usa height 100% e width auto, senza max-height percentuali indefinite", () => {
    const logo = rule(".projection-logo");
    expect(logo).toContain("height: 100%");
    expect(logo).toContain("width: auto");
    expect(logo).toContain("object-fit: contain");
  });

  it("il fallback icona ha un'altezza in clamp, non percentuale", () => {
    const fallback = rule(".projection-logo--app");
    expect(fallback).toContain("height: clamp(28px, 5.2vh, 76px)");
    expect(fallback).toContain("opacity: 0.72");
    expect(fallback).not.toContain("height: 78%");
  });

  it("il titolo può restringersi: flex 1 1 auto con min-width 0 (ellipsis)", () => {
    const title = rule(".projection-title");
    expect(title).toContain("flex: 1 1 auto");
    expect(title).toContain("min-width: 0");
    expect(title).toContain("text-overflow: ellipsis");
  });
});
