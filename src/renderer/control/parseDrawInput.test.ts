import { describe, expect, it } from "vitest";

import { parseDrawInput } from "./parseDrawInput";

describe("parseDrawInput", () => {
  it("accetta i numeri del tabellone", () => {
    expect(parseDrawInput("1")).toBe(1);
    expect(parseDrawInput("45")).toBe(45);
    expect(parseDrawInput("90")).toBe(90);
    expect(parseDrawInput("  7  ")).toBe(7);
  });

  it("rifiuta numeri fuori range", () => {
    expect(parseDrawInput("0")).toBeNull();
    expect(parseDrawInput("91")).toBeNull();
    expect(parseDrawInput("999")).toBeNull();
  });

  it("rifiuta input non numerico", () => {
    expect(parseDrawInput("")).toBeNull();
    expect(parseDrawInput("   ")).toBeNull();
    expect(parseDrawInput("abc")).toBeNull();
    expect(parseDrawInput("12a")).toBeNull();
    expect(parseDrawInput("-3")).toBeNull();
    expect(parseDrawInput("1.5")).toBeNull();
  });
});
