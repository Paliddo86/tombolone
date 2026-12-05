// @vitest-environment jsdom
import { openUrl } from "@tauri-apps/plugin-opener";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkUpdate, type UpdateInfo } from "../../lib/commands";
import { SKIPPED_VERSION_KEY, UPDATE_DELAY_MS, useUpdateCheck } from "../shared/useUpdateCheck";
import { UpdateBanner } from "./UpdateBanner";

// L'opener e l'IPC parlano col backend Tauri: nel test jsdom sono mock.
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("../../lib/commands", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/commands")>()),
  checkUpdate: vi.fn(),
}));

afterEach(() => {
  // Vitest non abilita i globali: il cleanup di Testing Library va registrato a mano.
  cleanup();
  vi.useRealTimers();
});

beforeEach(() => {
  vi.mocked(openUrl).mockReset().mockResolvedValue(undefined);
  vi.mocked(checkUpdate).mockReset();
  window.localStorage.clear();
});

const RELEASE: UpdateInfo = {
  current: "1.0.0",
  latest: "1.0.1",
  available: true,
  notes: "Correzioni varie\nSeconda riga delle note",
  release_url: "https://github.com/Paliddo86/tombolone/releases/tag/v1.0.1",
  download_url: "https://example.test/Tombolone-1.0.1-macos-aarch64.dmg",
  download_label: "Scarica per macOS (Apple Silicon)",
};

/** Hook + banner montati come in `ControlScreen`, dopo il ritardo del controllo. */
async function renderBanner(update: UpdateInfo = RELEASE) {
  vi.mocked(checkUpdate).mockResolvedValue(update);
  vi.useFakeTimers();
  render(<Harness />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(UPDATE_DELAY_MS);
  });
  vi.useRealTimers();
  return userEvent.setup();
}

function Harness() {
  const { update, dismiss, skipVersion } = useUpdateCheck();
  if (!update) return <p>Nessun banner</p>;
  return <UpdateBanner update={update} onDismiss={dismiss} onSkipVersion={skipVersion} />;
}

describe("UpdateBanner", () => {
  it("mostra versione nuova, versione installata e note della release", async () => {
    await renderBanner();

    const banner = screen.getByRole("region", { name: "Aggiornamento disponibile" });
    expect(banner.getAttribute("aria-live")).toBeNull();
    expect(screen.getByText(/Aggiornamento disponibile: versione 1\.0\.1/)).toBeTruthy();
    expect(screen.getByText(/Versione installata: 1\.0\.0/)).toBeTruthy();
    expect(screen.getByText(/Correzioni varie/)).toBeTruthy();
  });

  it("mostra le versioni senza il prefisso v del tag", async () => {
    await renderBanner({ ...RELEASE, current: "v1.0.0", latest: "v1.0.1" });

    // getByText lancia se il testo non esiste: presenza della versione normalizzata.
    screen.getByText("Aggiornamento disponibile: versione 1.0.1");
    screen.getByText("Versione installata: 1.0.0");
    expect(screen.queryByText(/versione v1\.0\.1/)).toBeNull();
  });

  it("il pulsante primario apre il download dell'asset giusto", async () => {
    const user = await renderBanner();

    await user.click(screen.getByRole("button", { name: /Scarica per macOS/ }));

    expect(openUrl).toHaveBeenCalledWith(RELEASE.download_url);
  });

  it("«Salta questa versione» scrive in localStorage e nasconde il banner", async () => {
    const user = await renderBanner();

    await user.click(screen.getByRole("button", { name: "Salta questa versione" }));

    expect(window.localStorage.getItem(SKIPPED_VERSION_KEY)).toBe(RELEASE.latest);
    expect(screen.queryByRole("region", { name: "Aggiornamento disponibile" })).toBeNull();
  });

  it("senza asset per la piattaforma apre la pagina della release", async () => {
    const user = await renderBanner({
      ...RELEASE,
      download_url: null,
      download_label: null,
    });

    await user.click(screen.getByRole("button", { name: /Apri la pagina della release/ }));

    expect(openUrl).toHaveBeenCalledWith(RELEASE.release_url);
    expect(screen.getByRole("region", { name: "Aggiornamento disponibile" })).toBeTruthy();
  });
});
