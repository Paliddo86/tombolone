import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useRef, useState } from "react";

import { useFocusTrap } from "../shared/useFocusTrap";

import {
  creditValue,
  emailHref,
  MAX_TITLE_LENGTH,
  PROJECTION_MODE_OPTIONS,
  THEME_OPTIONS,
  websiteHref,
  type ProjectionMode,
  type Settings,
  type Theme,
} from "../../shared/settings";

const STACK_LABEL = "Tauri v2 + React";
const LICENSE_LABEL = "PolyForm Noncommercial 1.0.0 (uso non commerciale)";

type DrawerTab = "settings" | "info";

interface SettingsDrawerProps {
  open: boolean;
  settings: Settings;
  appVersion: string;
  saving: boolean;
  savingLogo: boolean;
  logoPreviewUrl: string | null;
  logoError: string | null;
  /** Errore dell'ultimo salvataggio impostazioni: mostrato solo nel banner in cima al pannello. */
  saveError: string | null;
  onClose: () => void;
  onSave: (next: Settings) => void;
  onChooseLogo: () => void;
  onClearLogo: () => void;
  onDismissSaveError: () => void;
  onNotifyError: (message: string) => void;
}

/**
 * Pannello impostazioni con due schede: impostazioni (titolo, tema, logo) e Informazioni/Crediti
 * in sola lettura (PLAN §6.4.1).
 */
export function SettingsDrawer({
  open,
  settings,
  appVersion,
  saving,
  savingLogo,
  logoPreviewUrl,
  logoError,
  saveError,
  onClose,
  onSave,
  onChooseLogo,
  onClearLogo,
  onDismissSaveError,
  onNotifyError,
}: SettingsDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>("settings");
  const [title, setTitle] = useState(settings.title);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const drawerRef = useRef<HTMLElement>(null);

  // Solo sincronizzazione del campo: il focus iniziale e il ripristino sono del focus trap.
  // Focalizzare qui (prima dell'effetto del trap) faceva registrare al trap il campo titolo come
  // "elemento precedente", perdendo il ritorno del focus sul bottone che aveva aperto il drawer.
  useEffect(() => {
    if (!open) return;
    setTitle(settings.title);
  }, [open, settings.title]);

  useFocusTrap({ open, containerRef: drawerRef, initialFocusRef: titleInputRef, onEscape: onClose });

  if (!open) return null;

  const trimmedTitle = title.trim();
  const titleChanged = trimmedTitle !== settings.title;
  // Code point, non unità UTF-16: stesso conteggio del backend (`chars().count()`).
  const titleLength = [...trimmedTitle].length;
  const titleTooLong = titleLength > MAX_TITLE_LENGTH;

  function submitTitle() {
    if (saving || titleTooLong) return;
    onSave({ ...settings, title: trimmedTitle });
  }

  function changeTheme(theme: Theme) {
    if (saving || theme === settings.theme) return;
    onSave({ ...settings, theme });
  }

  function changeProjectionMode(mode: ProjectionMode) {
    if (saving || mode === settings.projection_mode) return;
    onSave({ ...settings, projection_mode: mode });
  }

  function changeVisibility(field: "show_title" | "show_logo", visible: boolean) {
    if (saving) return;
    onSave({ ...settings, [field]: visible });
  }

  async function openCreditLink(href: string) {
    try {
      await openUrl(href);
    } catch (error) {
      onNotifyError(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <div className="drawer-backdrop" role="presentation" onClick={onClose}>
      <aside
        ref={drawerRef}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-drawer-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center gap-3 border-b border-[var(--panel-border)] px-6 py-4">
          <h2 id="settings-drawer-title" className="mr-auto text-lg font-extrabold">
            Impostazioni
          </h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Chiudi">
            ✕
          </button>
        </header>

        {saveError && (
          <div
            className="mx-6 mt-4 flex items-start gap-3 rounded-[12px] border border-[var(--danger)] bg-[var(--panel-bg)] px-4 py-3 text-sm font-semibold text-[var(--danger)]"
            role="alert"
          >
            <span className="flex-1">{saveError}</span>
            <button
              type="button"
              className="text-xs underline underline-offset-2"
              onClick={onDismissSaveError}
            >
              Chiudi avviso
            </button>
          </div>
        )}

        <div className="flex gap-2 px-6 pt-4" role="tablist" aria-label="Sezioni">
          <button
            type="button"
            id="settings-tab"
            role="tab"
            className="tab"
            aria-selected={tab === "settings"}
            aria-controls="settings-panel"
            onClick={() => setTab("settings")}
          >
            Impostazioni
          </button>
          <button
            type="button"
            id="info-tab"
            role="tab"
            className="tab"
            aria-selected={tab === "info"}
            aria-controls="info-panel"
            onClick={() => setTab("info")}
          >
            Informazioni
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {tab === "settings" ? (
            <div
              id="settings-panel"
              role="tabpanel"
              aria-labelledby="settings-tab"
              className="space-y-6"
            >
              <section>
                <h3 className="section-title">Titolo della proiezione</h3>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitTitle();
                  }}
                >
                  <label htmlFor="settings-title" className="sr-only">
                    Titolo
                  </label>
                  <input
                    id="settings-title"
                    ref={titleInputRef}
                    className="field-input w-full"
                    value={title}
                    maxLength={MAX_TITLE_LENGTH + 10}
                    disabled={saving}
                    onChange={(event) => setTitle(event.currentTarget.value)}
                  />
                  <div className="mt-2 flex items-center gap-3">
                    <span className="text-xs text-[var(--text-muted)]">
                      {titleLength} / {MAX_TITLE_LENGTH}
                    </span>
                    <button
                      type="submit"
                      className="btn btn-primary ml-auto"
                      disabled={saving || !titleChanged || titleTooLong}
                    >
                      Salva titolo
                    </button>
                  </div>
                  {titleTooLong && (
                    <p className="mt-2 text-sm font-semibold text-[var(--danger)]" role="alert">
                      Il titolo supera {MAX_TITLE_LENGTH} caratteri: accorcialo per salvare.
                    </p>
                  )}
                </form>
              </section>

              <section>
                <h3 className="section-title">Logo proiezione</h3>
                <div className="flex items-start gap-4">
                  <div className="logo-preview">
                    {logoPreviewUrl ? (
                      <img src={logoPreviewUrl} alt="Anteprima logo" />
                    ) : (
                      <span>Nessun logo</span>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={onChooseLogo}
                      disabled={savingLogo}
                    >
                      Scegli logo…
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={onClearLogo}
                      // Dipende dal dato reale servito dal backend, non dal path nelle impostazioni:
                      // un logo orfano/sparito non deve abilitare un pulsante che non ha effetto.
                      disabled={savingLogo || !logoPreviewUrl}
                    >
                      Usa logo applicazione
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  PNG, JPG o WEBP, massimo 8 MB — ridimensionato a 1024 px sul lato lungo.
                </p>
                {logoError && (
                  <p className="mt-2 text-sm font-semibold text-[var(--danger)]" role="alert">
                    {logoError}
                  </p>
                )}
              </section>

              <section>
                <h3 className="section-title">Proiezione</h3>
                <div className="flex flex-col gap-2">
                  {PROJECTION_MODE_OPTIONS.map((option) => (
                    <label
                      key={option.value}
                      className="theme-option"
                      data-selected={settings.projection_mode === option.value}
                    >
                      <input
                        type="radio"
                        name="projection-mode"
                        className="mt-1 accent-[var(--brand)]"
                        value={option.value}
                        checked={settings.projection_mode === option.value}
                        disabled={saving}
                        onChange={() => changeProjectionMode(option.value)}
                      />
                      <span>
                        <span className="block font-semibold">{option.label}</span>
                        <span className="block text-xs text-[var(--text-muted)]">
                          {option.hint}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  Il cambio si applica subito: se la proiezione è aperta viene riaperta nella
                  modalità scelta (la partita non viene toccata).
                </p>
                {saving && (
                  <p className="mt-2 text-xs font-semibold text-[var(--text-muted)]" role="status">
                    Salvataggio…
                  </p>
                )}

                <div className="mt-4 flex flex-col gap-2">
                  <label className="theme-option" data-selected={settings.show_title}>
                    <input
                      type="checkbox"
                      className="mt-1 accent-[var(--brand)]"
                      checked={settings.show_title}
                      disabled={saving}
                      onChange={(event) => changeVisibility("show_title", event.currentTarget.checked)}
                    />
                    <span className="font-semibold">Mostra titolo nella proiezione</span>
                  </label>
                  <label className="theme-option" data-selected={settings.show_logo}>
                    <input
                      type="checkbox"
                      className="mt-1 accent-[var(--brand)]"
                      checked={settings.show_logo}
                      disabled={saving}
                      onChange={(event) => changeVisibility("show_logo", event.currentTarget.checked)}
                    />
                    <span className="font-semibold">Mostra logo nella proiezione</span>
                  </label>
                </div>
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  Se disattivi entrambi, il tabellone occupa tutto lo schermo.
                </p>
              </section>

              <section>
                <h3 className="section-title">Tema</h3>
                <div className="flex flex-col gap-2">
                  {THEME_OPTIONS.map((option) => (
                    <label
                      key={option.value}
                      className="theme-option"
                      data-selected={settings.theme === option.value}
                    >
                      <input
                        type="radio"
                        name="theme"
                        className="mt-1 accent-[var(--brand)]"
                        value={option.value}
                        checked={settings.theme === option.value}
                        disabled={saving}
                        onChange={() => changeTheme(option.value)}
                      />
                      <span>
                        <span className="block font-semibold">{option.label}</span>
                        <span className="block text-xs text-[var(--text-muted)]">
                          {option.hint}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </section>
            </div>
          ) : (
            <div
              id="info-panel"
              role="tabpanel"
              aria-labelledby="info-tab"
              aria-label="Informazioni e crediti"
            >
              <div className="rounded-[14px] border border-[var(--panel-border)] bg-[var(--panel-bg)]">
                <div className="flex items-center gap-3 border-b border-[var(--panel-border)] px-4 py-3">
                  {logoPreviewUrl ? (
                    <img
                      src={logoPreviewUrl}
                      alt=""
                      className="h-10 w-10 rounded-[10px] object-contain"
                    />
                  ) : (
                    <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-[var(--brand)] text-lg font-extrabold text-[var(--on-brand)]">
                      T
                    </span>
                  )}
                  <div>
                    <p className="font-extrabold">Tombolone</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Tabellone tombola offline · v{appVersion}
                    </p>
                  </div>
                </div>
                <dl className="divide-y divide-[var(--panel-border)] text-sm">
                  <CreditRow label="Sviluppatore" value={creditValue(settings.author.name)} />
                  <CreditRow
                    label="Email"
                    value={creditValue(settings.author.email)}
                    href={emailHref(settings.author.email)}
                    onOpen={openCreditLink}
                  />
                  <CreditRow
                    label="Sito / GitHub"
                    value={creditValue(settings.author.website)}
                    href={websiteHref(settings.author.website)}
                    onOpen={openCreditLink}
                  />
                  <CreditRow label="Città" value={creditValue(settings.author.location)} />
                  <CreditRow
                    label="Copyright"
                    value={`© ${settings.author.year} ${creditValue(settings.author.name)}`}
                  />
                  <CreditRow label="Versione" value={appVersion} />
                  <CreditRow label="Stack" value={STACK_LABEL} />
                  <CreditRow label="Licenza" value={LICENSE_LABEL} />
                </dl>
              </div>
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                I dati autore non sono modificabili dall&apos;app: arrivano dal file di
                configurazione.
              </p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

interface CreditRowProps {
  label: string;
  value: string;
  href?: string | null;
  onOpen?: (href: string) => void;
}

function CreditRow({ label, value, href, onOpen }: CreditRowProps) {
  return (
    <div className="flex items-baseline gap-3 px-4 py-2.5">
      <dt className="w-32 shrink-0 text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
        {label}
      </dt>
      <dd className="min-w-0 font-medium break-words">
        {href && onOpen ? (
          <button type="button" className="credit-link" onClick={() => onOpen(href)} title={href}>
            {value}
          </button>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}
