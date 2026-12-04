// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_SETTINGS } from "../../shared/settings";
import { SettingsDrawer } from "./SettingsDrawer";

// L'opener parla col backend Tauri: nel test jsdom non serve.
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

// Vitest non abilita i globali: il cleanup di Testing Library va registrato a mano.
afterEach(cleanup);

function Harness() {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Apri impostazioni
      </button>
      <SettingsDrawer
        open={open}
        settings={DEFAULT_SETTINGS}
        appVersion="0.1.0"
        saving={false}
        savingLogo={false}
        logoPreviewUrl={null}
        logoError={null}
        onClose={() => setOpen(false)}
        onSave={() => {}}
        onChooseLogo={() => {}}
        onClearLogo={() => {}}
        onNotifyError={() => {}}
      />
    </div>
  );
}

describe("SettingsDrawer focus management", () => {
  it("porta il focus sul titolo all'apertura e lo restituisce al trigger alla chiusura", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Apri impostazioni" });

    await user.click(trigger);

    const titleField = screen.getByLabelText("Titolo");
    expect(document.activeElement).toBe(titleField);

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("Tab resta dentro il drawer (ciclo chiuso)", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Apri impostazioni" }));

    const dialog = screen.getByRole("dialog");

    for (let step = 0; step < 12; step += 1) {
      await user.keyboard("{Tab}");
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it("Shift+Tab resta dentro il drawer", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Apri impostazioni" }));

    const dialog = screen.getByRole("dialog");

    for (let step = 0; step < 6; step += 1) {
      await user.keyboard("{Shift>}{Tab}{/Shift}");
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });
});
