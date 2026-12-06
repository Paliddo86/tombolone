// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { version as appVersion } from "../../../package.json";
import {
  checkUpdate,
  getProjectionStatus,
  getSettings,
  getState,
  readLogoDataUrl,
} from "../../lib/commands";
import { EMPTY_SNAPSHOT } from "../../shared/game";
import { DEFAULT_SETTINGS } from "../../shared/settings";
import { ControlScreen } from "./ControlScreen";

// Dialogo file e opener parlano col backend Tauri: nel test jsdom sono mock.
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

// IPC del backend: si tiene il modulo vero (tipi e `commandErrorMessage`) e si mockano i comandi.
vi.mock("../../lib/commands", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/commands")>()),
  getState: vi.fn(),
  getSettings: vi.fn(),
  readLogoDataUrl: vi.fn(),
  getProjectionStatus: vi.fn(),
  checkUpdate: vi.fn(),
}));

// `listen` registra handler sul bus Tauri: qui basta un unlisten inerte.
vi.mock("../../lib/events", () => ({
  listenGameState: vi.fn(async () => () => {}),
  listenProjectionStatus: vi.fn(async () => () => {}),
  listenSettings: vi.fn(async () => () => {}),
  listenPersistError: vi.fn(async () => () => {}),
}));

// jsdom non ha ResizeObserver: il tabellone lo usa per calcolare la cella.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);

  vi.mocked(getState).mockResolvedValue(EMPTY_SNAPSHOT);
  vi.mocked(getSettings).mockResolvedValue(DEFAULT_SETTINGS);
  vi.mocked(readLogoDataUrl).mockResolvedValue(null);
  vi.mocked(getProjectionStatus).mockResolvedValue({
    open: false,
    monitor: null,
    fallback: false,
    mode: "fullscreen",
    resizable: false,
  });
  vi.mocked(checkUpdate).mockResolvedValue({
    current: appVersion,
    latest: appVersion,
    available: false,
    notes: "",
    release_url: "",
    download_url: null,
    download_label: null,
  });
});

// Vitest non abilita i globali: il cleanup di Testing Library va registrato a mano.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ControlScreen header", () => {
  it("mostra la versione dell'app accanto al nome del titolo", async () => {
    render(<ControlScreen />);

    // Il nome accessibile include la versione: nessun testo decorativo nascosto agli screen reader.
    const heading = await screen.findByRole("heading", {
      level: 1,
      name: `Tombolone v${appVersion}`,
    });
    expect(heading.textContent).toBe(`Tombolone v${appVersion}`);
  });
});
