import { describe, expect, it } from "vitest";

import {
  creditValue,
  DEFAULT_SETTINGS,
  emailHref,
  isSameSettings,
  websiteHref,
} from "./settings";

describe("emailHref", () => {
  it("costruisce mailto per email valide", () => {
    expect(emailHref("paliddo@example.com")).toBe("mailto:paliddo@example.com");
    expect(emailHref("  nome.cognome+tombola@example.co.uk  ")).toBe(
      "mailto:nome.cognome+tombola@example.co.uk",
    );
  });

  it("non produce link per valori vuoti o non validi", () => {
    expect(emailHref(null)).toBeNull();
    expect(emailHref("")).toBeNull();
    expect(emailHref("   ")).toBeNull();
    expect(emailHref("senza-chiocciola")).toBeNull();
    expect(emailHref("a@b")).toBeNull();
  });

  it("rifiuta spazi, newline e caratteri di controllo (header injection)", () => {
    expect(emailHref("a b@example.com")).toBeNull();
    expect(emailHref("a@example.com\nBcc: x@example.com")).toBeNull();
    expect(emailHref("a@example.com\r\nBcc: x@example.com")).toBeNull();
    expect(emailHref("a\u0000@example.com")).toBeNull();
  });
});

describe("websiteHref", () => {
  it("accetta solo https", () => {
    expect(websiteHref("https://github.com/paliddo86")).toBe("https://github.com/paliddo86");
    expect(websiteHref("HTTPS://example.com")).toBe("HTTPS://example.com");
  });

  it("rifiuta http, schemi diversi e testo libero", () => {
    expect(websiteHref("http://example.com")).toBeNull();
    expect(websiteHref("javascript:alert(1)")).toBeNull();
    expect(websiteHref("example.com")).toBeNull();
    expect(websiteHref("https://example.com è")).toBeNull();
    expect(websiteHref(null)).toBeNull();
  });
});

describe("creditValue", () => {
  it("usa un trattino quando il dato manca", () => {
    expect(creditValue(null)).toBe("—");
    expect(creditValue("  ")).toBe("—");
    expect(creditValue("Paliddo86")).toBe("Paliddo86");
  });
});

describe("visibility flag della proiezione", () => {
  it("titolo e logo sono visibili di default", () => {
    expect(DEFAULT_SETTINGS.show_title).toBe(true);
    expect(DEFAULT_SETTINGS.show_logo).toBe(true);
  });

  it("isSameSettings considera i due flag", () => {
    expect(isSameSettings(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS })).toBe(true);
    expect(isSameSettings(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, show_title: false })).toBe(false);
    expect(isSameSettings(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, show_logo: false })).toBe(false);
  });
});
