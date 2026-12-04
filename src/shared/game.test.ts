import { describe, expect, it } from "vitest";

import { isStale, lastSix, mostRecent } from "./game";

describe("isStale", () => {
  it("scarta revisioni vecchie o uguali", () => {
    expect(isStale(3, 3)).toBe(true);
    expect(isStale(3, 2)).toBe(true);
  });

  it("accetta revisioni più nuove", () => {
    expect(isStale(3, 4)).toBe(false);
    expect(isStale(-1, 0)).toBe(false);
  });
});

describe("mostRecent", () => {
  it("restituisce l'ultimo estratto", () => {
    expect(mostRecent([4, 21, 90])).toBe(90);
  });

  it("null su partita vuota", () => {
    expect(mostRecent([])).toBeNull();
  });
});

describe("lastSix", () => {
  it("taglia agli ultimi sei mantenendo l'ordine di uscita", () => {
    expect(lastSix([1, 2, 3, 4, 5, 6, 7, 8])).toEqual([3, 4, 5, 6, 7, 8]);
  });

  it("non inventa numeri quando ce ne sono meno di sei", () => {
    expect(lastSix([9, 10])).toEqual([9, 10]);
    expect(lastSix([])).toEqual([]);
  });
});
