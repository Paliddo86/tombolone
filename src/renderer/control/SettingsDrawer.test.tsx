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
        saveError={null}
        onClose={() => setOpen(false)}
        onSave={() => {}}
        onChooseLogo={() => {}}
        onClearLogo={() => {}}
        onDismissSaveError={() => {}}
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

function OpenDrawer({
  settings = DEFAULT_SETTINGS,
  onSave = () => {},
  saving = false,
  saveError = null,
}: {
  settings?: typeof DEFAULT_SETTINGS;
  onSave?: (next: typeof DEFAULT_SETTINGS) => void;
  saving?: boolean;
  saveError?: string | null;
}) {
  return (
    <SettingsDrawer
      open
      settings={settings}
      appVersion="0.1.0"
      saving={saving}
      savingLogo={false}
      logoPreviewUrl={null}
      logoError={null}
      saveError={saveError}
      onClose={() => {}}
      onSave={onSave}
      onChooseLogo={() => {}}
      onClearLogo={() => {}}
      onDismissSaveError={() => {}}
      onNotifyError={() => {}}
    />
  );
}

describe("SettingsDrawer modalità proiezione", () => {
  it("mostra le due modalità con il testo di aiuto e seleziona quella corrente", () => {
    render(<OpenDrawer />);

    const fullscreen = screen.getByRole<HTMLInputElement>("radio", { name: /Schermo intero/ });
    const windowed = screen.getByRole<HTMLInputElement>("radio", {
      name: /Finestra ridimensionabile/,
    });

    expect(fullscreen.checked).toBe(true);
    expect(windowed.checked).toBe(false);
    // getByText lancia se il testo non esiste: presenza del testo di aiuto.
    screen.getByText(/Decorazioni di sistema: il tabellone si ricalcola e resta quadrato/);
    screen.getByText(/se la proiezione è aperta viene riaperta nella modalità scelta/);
  });

  it("salva la modalità finestra scegliendola", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<OpenDrawer onSave={onSave} />);

    await user.click(screen.getByRole("radio", { name: /Finestra ridimensionabile/ }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toMatchObject({ projection_mode: "windowed" });
  });

  it("riflette la modalità persistita", () => {
    render(
      <OpenDrawer settings={{ ...DEFAULT_SETTINGS, projection_mode: "windowed" }} />,
    );

    const windowed = screen.getByRole<HTMLInputElement>("radio", {
      name: /Finestra ridimensionabile/,
    });
    const fullscreen = screen.getByRole<HTMLInputElement>("radio", { name: /Schermo intero/ });

    expect(windowed.checked).toBe(true);
    expect(fullscreen.checked).toBe(false);
  });

  it("mostra l'errore di salvataggio con role=alert e mantiene la selezione del backend", () => {
    render(<OpenDrawer saveError="Il salvataggio non ha risposto entro 15 secondi" />);

    // Un solo posto per l'errore: il banner in cima al pannello (nessun blocco inline duplicato).
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].textContent).toContain("Il salvataggio non ha risposto entro 15 secondi");
    // Nessuno stato ottimistico: la selezione resta quella persistita.
    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: /Schermo intero/ }).checked,
    ).toBe(true);
    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: /Finestra ridimensionabile/ }).checked,
    ).toBe(false);
  });

  it("con il salvataggio in corso disabilita i radio e mostra Salvataggio…", () => {
    render(<OpenDrawer saving />);

    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: /Schermo intero/ }).disabled,
    ).toBe(true);
    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: /Finestra ridimensionabile/ }).disabled,
    ).toBe(true);
    screen.getByText("Salvataggio…");
  });
});

describe("SettingsDrawer visibilità titolo/logo", () => {
  it("mostra le due caselle con il testo di aiuto", () => {
    render(<OpenDrawer />);

    const titleToggle = screen.getByRole<HTMLInputElement>("checkbox", {
      name: /Mostra titolo nella proiezione/,
    });
    const logoToggle = screen.getByRole<HTMLInputElement>("checkbox", {
      name: /Mostra logo nella proiezione/,
    });

    expect(titleToggle.checked).toBe(true);
    expect(logoToggle.checked).toBe(true);
    screen.getByText(/Se disattivi entrambi, il tabellone occupa tutto lo schermo/);
  });

  it("salva la disattivazione del logo lasciando il titolo attivo", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<OpenDrawer onSave={onSave} />);

    await user.click(screen.getByRole("checkbox", { name: /Mostra logo nella proiezione/ }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toMatchObject({ show_logo: false, show_title: true });
  });

  it("riflette i flag persistiti", () => {
    render(
      <OpenDrawer settings={{ ...DEFAULT_SETTINGS, show_title: false, show_logo: false }} />,
    );

    expect(
      screen.getByRole<HTMLInputElement>("checkbox", { name: /Mostra titolo nella proiezione/ })
        .checked,
    ).toBe(false);
    expect(
      screen.getByRole<HTMLInputElement>("checkbox", { name: /Mostra logo nella proiezione/ })
        .checked,
    ).toBe(false);
  });
});

describe("SettingsDrawer crediti e licenza", () => {
  it("mostra licenza PolyForm Noncommercial con nota d'uso non commerciale", async () => {
    const user = userEvent.setup();
    render(<OpenDrawer />);

    await user.click(screen.getByRole("tab", { name: "Informazioni" }));

    const license = screen.getByText(/PolyForm Noncommercial 1\.0\.0/);
    expect(license.textContent).toContain("uso non commerciale");
    // Niente più "tutti i diritti riservati" né "Da definire".
    expect(screen.queryByText(/Tutti i diritti riservati/i)).toBeNull();
    expect(screen.queryByText(/^Da definire$/)).toBeNull();
  });
});
