// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkUpdate, type UpdateInfo } from "../../lib/commands";
import { SKIPPED_VERSION_KEY, UPDATE_DELAY_MS, useUpdateCheck } from "./useUpdateCheck";

// La rete la fa il backend: qui `checkUpdate` è sempre mock.
vi.mock("../../lib/commands", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/commands")>()),
  checkUpdate: vi.fn(),
}));

const RELEASE: UpdateInfo = {
  current: "1.0.0",
  latest: "1.0.1",
  available: true,
  notes: "Correzioni varie",
  release_url: "https://github.com/Paliddo86/tombolone/releases/tag/v1.0.1",
  download_url: "https://example.test/Tombolone-1.0.1-macos-aarch64.dmg",
  download_label: "Scarica per macOS (Apple Silicon)",
};

/** Monta l'hook e attende il ritardo del controllo con i fake timer. */
async function mountHook() {
  vi.useFakeTimers();
  const hook = renderHook(() => useUpdateCheck());
  await act(async () => {
    await vi.advanceTimersByTimeAsync(UPDATE_DELAY_MS);
  });
  vi.useRealTimers();
  return hook;
}

beforeEach(() => {
  vi.mocked(checkUpdate).mockReset();
  window.localStorage.clear();
  // Il controllo è silenzioso per scelta: l'errore finisce solo in `console.debug`.
  vi.spyOn(console, "debug").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useUpdateCheck", () => {
  it("senza versione nuova non espone alcun aggiornamento", async () => {
    vi.mocked(checkUpdate).mockResolvedValue({ ...RELEASE, available: false });

    const { result } = await mountHook();

    expect(checkUpdate).toHaveBeenCalledTimes(1);
    expect(result.current.update).toBeNull();
  });

  it("un controllo fallito non rompe l'hook e lascia lo stato non disponibile", async () => {
    vi.mocked(checkUpdate).mockRejectedValue(new Error("connessione non disponibile"));

    const { result } = await mountHook();

    expect(result.current.update).toBeNull();
    // Nessun crash: l'hook resta utilizzabile (dismiss/skip non lanciano).
    act(() => result.current.dismiss());
    expect(result.current.update).toBeNull();
  });

  it("non ripropone al remount la versione saltata", async () => {
    vi.mocked(checkUpdate).mockResolvedValue(RELEASE);
    const first = await mountHook();

    act(() => first.result.current.skipVersion());
    expect(first.result.current.update).toBeNull();
    expect(window.localStorage.getItem(SKIPPED_VERSION_KEY)).toBe(RELEASE.latest);
    first.unmount();

    const second = await mountHook();

    expect(second.result.current.update).toBeNull();
  });

  it("mostra una versione più nuova di quella saltata", async () => {
    window.localStorage.setItem(SKIPPED_VERSION_KEY, "1.0.1");
    vi.mocked(checkUpdate).mockResolvedValue({ ...RELEASE, latest: "1.0.2" });

    const { result } = await mountHook();

    expect(result.current.update?.latest).toBe("1.0.2");
  });
});
