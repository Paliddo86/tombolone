// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { COMMAND_TIMEOUT_MS, withTimeout } from "./commands";

afterEach(() => {
  vi.useRealTimers();
});

describe("withTimeout", () => {
  it("risolve con il valore quando la promise risponde in tempo", async () => {
    vi.useFakeTimers();

    await expect(withTimeout(Promise.resolve("ok"), 1_000)).resolves.toBe("ok");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rigetta col messaggio italiano quando la promise non risponde entro il timeout", async () => {
    vi.useFakeTimers();
    const pending = withTimeout(new Promise<string>(() => {}));

    // L'asserzione va agganciata subito: la rejection arriva quando i timer avanzano.
    const assertion = expect(pending).rejects.toThrow(
      "L'operazione non ha risposto entro 15 secondi",
    );
    await vi.advanceTimersByTimeAsync(COMMAND_TIMEOUT_MS);
    await assertion;
  });

  it("non lascia timer pendenti dopo il timeout", async () => {
    vi.useFakeTimers();
    const pending = withTimeout(new Promise<string>(() => {}));
    const assertion = expect(pending).rejects.toThrow(Error);

    await vi.advanceTimersByTimeAsync(COMMAND_TIMEOUT_MS);
    await assertion;

    expect(vi.getTimerCount()).toBe(0);
  });

  it("propaga l'errore originale invece di sostituirlo col timeout", async () => {
    vi.useFakeTimers();
    const failure = new Error("IPC rotto");
    const pending = withTimeout(Promise.reject(failure), COMMAND_TIMEOUT_MS);

    await expect(pending).rejects.toBe(failure);
    // Il timer del timeout è stato annullato: nessun secondo rigetto in coda.
    expect(vi.getTimerCount()).toBe(0);
  });
});
