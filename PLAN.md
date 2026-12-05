# Piano di implementazione — Tombolone (macOS + Windows, Tauri v2)

> Documento di piano: decisioni, architettura, struttura, fasi, criteri di accettazione.
> Nessun codice di prodotto, solo snippet minimi illustrativi. Prosa in italiano; identificatori,
> comandi e path restano in lingua originale.

**Revisione 3** — decisione chiusa: **Tauri v2**. Electron scartato (bundle Chromium ~120 MB).
Rust sul Mac di sviluppo è accettato dall'utente come costo di setup.

---

## 0. Sintesi esecutiva

App desktop **offline**, nessun server, due finestre:

1. **Controllo** (monitor principale): tabellone 1–90 cliccabile, numeri estratti evidenziati in modo
   permanente, storico **ultimi 6**, undo, reset con conferma, impostazioni. Bottoni grandi
   (hit target ≥ 56 px).
2. **Proiezione** (secondo monitor/proiettore): banda intestazione con **titolo personalizzabile +
   logo a destra** e tabellone gigante **10 colonne × 9 righe, celle quadrate**, numeri centrati.
   Nessuno scroll, nessuna sovrapposizione, sola lettura.

Stack: **Tauri v2 (core Rust) + React 19 + TypeScript + Vite + Tailwind CSS 4**.
Frontend React scelto per ecosistema/documentazione e riuso banale dello stesso componente tabellone
nelle due finestre: il peso del framework è irrilevante perché non viene imbarcato alcun browser
(webview di sistema), quindi non vale il risparmio di ~100 KB di Svelte 5.

Artefatto atteso: **8–15 MB**. Stima MVP: **28–34 h**, 9 fasi.

---

## 1. Decisione tecnologica

### 1.1 Confronto sintetico (macchina: macOS 14.7, Node 22, Go 1.27, Python 3.15; Rust assente ma installabile)

| Criterio | **Tauri v2** | Wails v3 (Go) | egui/iced (Rust puro) | Flutter |
|---|---|---|---|---|
| Peso artefatto | **8–15 MB** | ~10–20 MB | ~5–12 MB | ~30–40 MB + runtime |
| Due finestre native | ✅ `WebviewWindowBuilder` | ⚠️ solo **v3 alpha** | ✅ multi-viewport | ❌ plugin di terze parti |
| Fullscreen monitor 2 | ✅ monitor API + posizione | ✅ | ✅ | ⚠️ |
| Fedeltà rendering Mac/Win | ⚠️ WebKit vs WebView2 (gestibile) | ⚠️ come Tauri | ✅ identico (no webview) | ✅ Skia |
| Velocità sviluppo UI | ✅ altissima (CSS) | ✅ alta | ❌ bassa: UI da disegnare a mano | media |
| Packaging/CI Mac+Win | ✅ dmg/nsis/msi + `tauri-action` | ✅ | ✅ | ✅ |

### 1.2 Scelta

**Tauri v2** è la raccomandazione primaria: è l'unica opzione web-based che elimina il browser
imbarcato, ha API di primo livello per seconda finestra/monitor/fullscreen e packaging maturo su
entrambi gli OS. Il costo (rustup ~1,5 GB di disco, solo dev) è accettato.

Fallback ammessi, in ordine, se Tauri si rivelasse impraticabile:
1. **Wails v3 (Go)** — Go è già installato, artefatto ~10–20 MB; **nota vincolante: è alpha**, quindi
   API multi-finestra instabili e possibili breaking change. Da usare solo se Tauri fallisce davvero.
2. **Rust puro con egui/iced** — binario ~5–12 MB e rendering identico sui due OS, ma la UI (griglia
   cliccabile, form impostazioni, picker logo) va costruita a mano: più lavoro, meno "moderna" gratis.
3. **Flutter** — solo se strettamente necessario: multi-finestra desktop non ufficiale, quindi il
   requisito della seconda finestra su monitor 2 diventa fragile.

Per rendere economico l'eventuale passaggio, la logica di gioco resta in un modulo puro (§4)
riutilizzabile da qualsiasi stack. Esclusi per scelta: Electron (pesante), .NET, Java/JVM.

---

## 2. Prerequisiti e setup toolchain

macOS (su questa macchina Xcode CLT **già presenti**: `/Library/Developer/CommandLineTools`):

```bash
xcode-select -p                      # deve stampare un path, non un errore
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"            # zsh: ~/.zshrc lo carica al prossimo login
rustc -V && cargo -V
rustup target add aarch64-apple-darwin x86_64-apple-darwin   # per build universal
npm i -g @tauri-apps/cli             # oppure devDependency: npm i -D @tauri-apps/cli
```

Windows (build nativa o CI):
- Rust MSVC: `rustup` con target `x86_64-pc-windows-msvc`.
- **Build Tools for Visual Studio** con workload "Desktop development with C++" (linker MSVC).
- **WebView2 Runtime**: preinstallato su Windows 10 aggiornato/11; l'installer NSIS include il
  bootstrapper (`bundle.windows.webviewInstallMode = { "type": "downloadBootstrapper" }`).
- Node 22 + npm.

Gate di verifica (Fase 0): `npm run tauri dev` deve aprire una finestra vuota. Se fallisce, si
risolve **subito** (max 1 h) prima di scrivere una riga di UI.

---

## 3. Architettura

```
┌──────────────────────────── Tauri process (Rust) ────────────────────────────┐
│  tauri::State<Mutex<GameState>>        Settings (JSON)                        │
│  ├─ drawn: Vec<u8> (ordine di uscita)  ├─ title, theme, logo_path             │
│  ├─ rev: u64 (monotona)                └─ logo normalizzato in app_config_dir │
│  └─ salvataggio atomico su disco                                              │
│                                                                               │
│  comandi: extract/undo/reset/get_state/get_settings/set_title/set_theme/       │
│           pick_logo/clear_logo/get_logo_data_url                              │
│  eventi:  "game://state" (broadcast)   "settings://changed"                   │
│           "projection://status" ({open, monitor})                             │
└──────────────┬────────────────────────────────────────────┬───────────────────┘
               │ webview "main"                             │ webview "projection"
      ┌────────▼─────────┐                        ┌─────────▼──────────┐
      │ CONTROLLO         │  scrive                │ PROIEZIONE          │  legge
      │ griglia + storico │  (invoke)              │ header + tabellone  │  (listen)
      └───────────────────┘                        └────────────────────┘
```

Regole:
1. **Autorità unica nel backend Rust** (`Mutex<GameState>` gestito con `app.manage`). Nessun renderer
   è fonte di verità.
2. Ogni mutazione incrementa `rev` e fa **broadcast dello stato completo** con `app.emit(...)`.
   Payload piccolo (≤ 90 numeri + last6 ≈ pochi byte), quindi niente delta e niente desync.
3. La proiezione **non invoca comandi di mutazione**: solo `listen` + `get_state` all'avvio. Motivo:
   un tap accidentale sul proiettore non altera la partita e la superficie di bug si riduce.
4. `rev` monotona: il renderer scarta eventi con `rev <= revLocale`.
5. **Perché non `localStorage`/`BroadcastChannel`**: in Tauri le due finestre sono webview distinte
   con storage potenzialmente separato e senza garanzia di ordine degli eventi; `BroadcastChannel`
   funziona solo per origine e non è progettato per essere autorità, inoltre aggirerebbe il backend
   (persistenza e validazione duplicate in JS). Lo stato vive in Rust, punto.

### 3.1 Modello dati

```ts
// src/shared/types.ts — puro, nessun import Tauri
export type Theme = 'dark' | 'light';
export interface GameState {
  drawn: number[];   // ordine di estrazione, 1..90, no duplicati
  last6: number[];   // = drawn.slice(-6), dal più vecchio al più recente
  rev: number;
  total: number;     // 90
}
export interface AppSettings {
  title: string;                 // default "Tombolone", max 48
  theme: Theme;                  // default 'dark'
  hasCustomLogo: boolean;
  showLast6OnProjection: boolean; // default false (P2)
}
```

Invarianti testati: `1 <= n <= 90`; nessun duplicato; `drawn.length <= 90`; `last6 === drawn.slice(-6)`;
`undo` toglie solo l'ultimo; `reset` svuota e incrementa `rev`.

### 3.2 Comandi IPC (contratto)

| Comando | Input | Output | Chi può chiamarlo |
|---|---|---|---|
| `get_state` | — | `GameState` | main + projection |
| `extract` | `{ n: number }` | `GameState` | main |
| `undo` | — | `GameState` | main |
| `reset` | — | `GameState` | main |
| `get_settings` | — | `AppSettings` | main + projection |
| `set_title` | `{ title: string }` | `AppSettings` | main |
| `set_theme` | `{ theme: Theme }` | `AppSettings` | main |
| `pick_logo` | — | `AppSettings` | main |
| `clear_logo` | — | `AppSettings` | main |
| `get_logo_data_url` | — | `string` (PNG base64) | main + projection |
| `open_projection` / `close_projection` | — | `void` | main |

I comandi di mutazione rivalidano **lato Rust** (duplicati, range, lunghezza titolo): il confine IPC
è input non fidato, anche se la UI è nostra.

---

## 4. Logica di gioco pura

`src/shared/game.ts` — nessun import di Tauri/React, testabile con Vitest:

```ts
export function extract(drawn: readonly number[], n: number): number[]
export function undo(drawn: readonly number[]): number[]
export function reset(): number[]
export function last6(drawn: readonly number[]): number[]
export function isDrawn(drawn: readonly number[], n: number): boolean
```

Le stesse invarianti sono implementate (duplicate, volutamente) in `src-tauri/src/state.rs` con test.
Costo minimo, beneficio: la UI può calcolare l'anteprima immediata senza round-trip, mentre la verità
resta validata dal backend.

---

## 5. Punti critici Tauri v2 (concreto)

### 5.1 Seconda finestra su monitor secondario

```rust
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

pub fn open_projection(app: &tauri::AppHandle) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window("projection") {
        w.set_focus()?;                         // idempotente: niente duplicati
        return Ok(());
    }
    let main = app.get_webview_window("main").unwrap();
    let primary = main.primary_monitor()?;      // Option<Monitor>
    let monitors = main.available_monitors()?;  // Vec<Monitor>

    // target: primo monitor che non è il primario; None => fallback single-monitor
    let target = monitors.iter().find(|m| match &primary {
        Some(p) => m.position() != p.position(),   // confronto su PhysicalPosition
        None => false,
    });

    let (pos, size, sf) = match target {
        Some(m) => (*m.position(), *m.size(), m.scale_factor()),
        None => (tauri::PhysicalPosition::new(80, 80),
                 tauri::PhysicalSize::new(1280, 800), 1.0),
    };

    let win = WebviewWindowBuilder::new(app, "projection",
            WebviewUrl::App("projection.html".into()))
        .title("Tombolone — Proiezione")
        .decorations(false)          // nessun bordo/titolo
        .resizable(false)
        .always_on_top(false)
        .skip_taskbar(true)
        .visible(false)              // evita flash bianco: mostro dopo il primo paint
        .position(pos.x as f64 / sf, pos.y as f64 / sf)   // il builder usa unità LOGICHE
        .inner_size(size.width as f64 / sf, size.height as f64 / sf)
        .build()?;

    win.set_fullscreen(false)?;      // Windows: niente fullscreen nativo
    win.set_always_on_top(true)?;    // ...ma sopra la taskbar, che è always-on-top
    win.show()?;                     // macOS: vedi 5.2, si usa il "cover"
    app.emit("projection://status", serde_json::json!({ "open": true }))?;
    Ok(())
}
```

Note operative:
- `WebviewUrl::App(PathBuf)` è **relativo a `frontendDist`**: serve un secondo entry Vite
  (`projection.html`) oltre a `index.html`; niente routing runtime, così la UI di controllo non può
  comparire per errore sul proiettore.
- Il builder accetta posizioni/dimensioni in **unità logiche**: vanno divise per `scale_factor()`,
  altrimenti a DPI 150% la finestra sborda. In alternativa `set_position(PhysicalPosition)` e
  `set_size(PhysicalSize)` su una finestra già creata.
- `skip_taskbar` evita l'icona nella barra applicazioni durante la proiezione (Windows).
- Fallback single-monitor: finestra 1280×800 **non** fullscreen + evento `projection://status`
  con `{ open: true, fallback: true }` → banner nel controllo "Nessun secondo monitor rilevato".
- Monitor scollegato: listener `WindowEvent::ScaleFactorChanged` + polling leggero di
  `available_monitors` (o evento `monitor` se disponibile nella versione usata) → riposiziona su
  primario in finestra e avvisa.

### 5.2 macOS: evitare il fullscreen nativo (Space)

Il fullscreen nativo su macOS crea uno **Space** separato con animazione: su un proiettore produce
schermo nero di transizione e rischio di finire sullo Space sbagliato. Strategia:

| OS | Comportamento |
|---|---|
| Windows | `decorations(false)` + `set_always_on_top(true)` senza fullscreen nativo (il fullscreen nativo su una finestra borderless nata nascosta la rendeva invisibile o la collocava sul monitor sbagliato); copertura del rect monitor in unità fisiche |
| macOS | `decorations(false)` + finestra posizionata/dimensionata **esattamente** al rect del monitor (`set_position`/`set_size` fisici), **senza** `set_fullscreen` |

Alternativa macOS disponibile ma non default: `set_simple_fullscreen(true)` (non crea Space).
Va provata sul campo: se il cover del rect non copre la menu bar in qualche configurazione, si passa
a `set_simple_fullscreen`. Il "kiosk" in stile Electron non esiste come API dedicata in Tauri v2:
l'equivalente si ottiene con borderless + cover/fullscreen + `skip_taskbar` + nessuna scorciatoia di
chiusura esposta nella UI (va verificato caso per caso nella versione stabile usata).

`titleBarStyle` (`TitleBarStyle::Overlay` + `hidden_title(true)`) serve solo se in futuro si vuole una
titlebar brandizzata nella finestra di controllo: **non in v1**, si tengono le decorazioni native.

### 5.3 Sincronizzazione

- `use tauri::Emitter;` → `app.emit("game://state", &state)` manda l'evento a **tutte** le webview.
- `emit_to("projection", ...)` esiste ed è utile per messaggi mirati (es. `projection://status`),
  ma per lo stato di gioco il broadcast è più semplice e non lascia finestre stantie.
- Lato JS: `import { listen } from '@tauri-apps/api/event'` + `invoke` da `@tauri-apps/api/core`.
- Il listener viene registrato **prima** della prima `get_state()`; poi si applica solo se `rev` cresce.
- Latenza attesa < 16 ms (stesso processo, IPC locale): la proiezione è indistinguibile dal click.

### 5.4 Persistenza: JSON manuale, non `tauri-plugin-store`

Consigliato **fs manuale** in Rust:
- `app.path().app_config_dir()` → macOS `~/Library/Application Support/it.tombolone.app`,
  Windows `%APPDATA%\it.tombolone.app` (creare la directory se assente).
- File `state.json` e `settings.json`; scrittura **atomica** (`*.tmp` + `fs::rename`), debounce 200 ms,
  flush sincrono su `WindowEvent::CloseRequested`.
- `tauri-plugin-store` è pensato per accesso dal frontend, aggiunge permessi e una seconda autorità:
  qui lo stato è già in Rust, quindi il plugin non porta valore. Si evita.

Recovery: JSON corrotto → rinomina in `.bak`, stato vuoto, avviso non bloccante. Il logo viene
copiato e normalizzato in `app_config_dir/logo.png` (max lato 1024 px) così non dipende dal file
originale dell'utente.

### 5.5 Logo: picker, normalizzazione, serving

1. **Picker**: `tauri-plugin-dialog` (Rust `tauri_plugin_dialog::init()`, JS
   `@tauri-apps/plugin-dialog`), `open({ multiple: false, filters: [{ name: 'Immagini',
   extensions: ['png','jpg','jpeg','webp'] }] })`.
2. **Lettura e conversione**: comando Rust `pick_logo` che riceve il path, legge con `std::fs`,
   decodifica con la crate `image`, ridimensiona (max 1024 px), salva PNG in `app_config_dir/logo.png`.
   Non serve `tauri-plugin-fs` né scope fs: il filesystem resta confinato al backend.
3. **Serving**: comando `get_logo_data_url()` che restituisce `data:image/png;base64,...` (cache in
   `State`, invalidata al cambio logo). Vantaggi: nessun `assetProtocol.scope` da configurare, nessun
   problema `http://asset.localhost` su Windows, CSP semplice (`img-src 'self' data:`).
   Alternativa documentata ma non scelta: `convertFileSrc` + `asset:` protocol con
   `app.security.assetProtocol = { enable: true, scope: ["$APPDATA/**"] }` e relativo permesso.
4. **Fallback**: se `hasCustomLogo === false`, la proiezione usa il logo applicativo (stesso file
   dell'icona, importato da `src/assets/logo.svg` o PNG).

### 5.6 Capabilities e CSP (Tauri v2)

Permessi per finestra, minimo privilegio. `src-tauri/capabilities/main.json`:

```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "main-window",
  "description": "Finestra di controllo: stato, dialog, impostazioni",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "core:event:default",
    "core:window:allow-start-dragging",
    "dialog:allow-open"
  ]
}
```

`src-tauri/capabilities/projection.json`: `"windows": ["projection"]` con i soli
`"core:default"` + `"core:event:default"` (niente dialog, niente fs, niente mutazioni).

`tauri.conf.json` (estratto):

```json
{
  "app": {
    "windows": [{ "label": "main", "title": "Tombolone", "width": 1280, "height": 860,
                  "minWidth": 1024, "minHeight": 720 }],
    "security": {
      "csp": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src ipc: http://ipc.localhost"
    }
  },
  "bundle": {
    "active": true,
    "targets": "all",
    "icon": ["icons/32x32.png", "icons/128x128.png", "icons/128x128@2x.png",
             "icons/icon.icns", "icons/icon.ico"],
    "windows": { "webviewInstallMode": { "type": "downloadBootstrapper" } }
  }
}
```

`connect-src ipc: http://ipc.localhost` è necessario su Windows (WebView2) per l'IPC: dimenticarlo
produce errori CSP silenziosi in produzione e non in dev.

### 5.7 Comandi e build

```bash
npm create tauri-app@latest . -- --template react-ts   # oppure scaffold manuale + npx tauri init
npm run tauri dev          # app completa, hot reload
npm run tauri build        # macOS: .app + .dmg ; Windows: .exe NSIS + .msi
npm run tauri build -- --target universal-apple-darwin   # Mac Intel+ARM (richiede entrambi i target)
npm test                   # Vitest
cd src-tauri && cargo test && cargo clippy -- -D warnings
```

CI GitHub Actions (matrix, niente cross-compile Mac→Windows):

```yaml
name: build
on: [push, workflow_dispatch]
jobs:
  build:
    strategy:
      fail-fast: false
      matrix:
        include:
          - os: macos-latest
            args: --target aarch64-apple-darwin
          - os: macos-latest
            args: --target x86_64-apple-darwin
          - os: windows-latest
            args: ''
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - uses: dtolnay/rust-toolchain@stable
      - uses: swatinem/rust-cache@v2
        with: { workspaces: src-tauri }
      - run: npm ci
      - uses: tauri-apps/tauri-action@v0
        env: { GITHUB_TOKEN: '${{ secrets.GITHUB_TOKEN }}' }
        with: { args: '${{ matrix.args }}' }
```

Firma/notarizzazione macOS e code signing Windows: **opzionali in v1**, documentare i warning
(Gatekeeper: click destro → Apri; SmartScreen: "Ulteriori informazioni").

### 5.8 Differenze di rendering WebKit vs WebView2 — cosa evitare

| Rischio | Regola |
|---|---|
| `vh`/`vw` disallineati (menu bar, scrollbar) | `vh` **non** è l'unica metrica: dimensioni cella calcolate in px da `window.innerHeight/innerWidth` via `ResizeObserver` |
| Font di sistema diversi | bundle locale `.woff2` (Inter), nessuna CDN, `font-display: block` |
| `aspect-ratio` | supportato (WebKit 15+/Chromium 88+), usarlo solo come **guardia** sulla cella, non come unico calcolo |
| Container queries | WebKit 16+ / Chromium 105+: ok sui runtime attuali, usare per la UI di controllo, **non** per il tabellone proiettato (px espliciti) |
| `backdrop-filter`, blur pesanti | evitare: costosi su webview e resa diversa |
| Bordi sub-pixel / box-shadow multipli | preferire bordi interi e colori pieni |
| Animazioni | `transform`/`opacity` con `prefers-reduced-motion` |
| Font fallback metric mismatch | `size-adjust` non serve: un solo font bundled |
| Scrollbar inattese | `overflow: hidden` su `html, body` nelle due finestre; layout sempre dentro il viewport |
| Frazioni di px | `floor()` sulle dimensioni cella: 1 px di errore su 10 colonne = bordo storto |

Font: **Inter variable** (UI, pesi 500/700/800) con `font-variant-numeric: tabular-nums` per le cifre;
un solo file ~200 KB, cifre più larghe e leggibili a distanza. Nessun font di sistema.

---

## 6. UI e layout

### 6.1 Tabellone 10 × 9, celle quadrate

Numeri 1..90 in ordine **row-major** (riga 1: 1–10 … riga 9: 81–90). Proporzione risultante 10:9.

Dimensionamento deterministico (nessuno scroll, nessuna deformazione):

```text
headerH = clamp(72px, 12vh, 168px)
pad     = clamp(12px, 1.6vmin, 32px)
availW  = innerWidth  - 2*pad
availH  = innerHeight - headerH - 2*pad
cell    = floor( min(availW / 10, availH / 9) )
boardW  = cell * 10 ; boardH = cell * 9
```

`ResizeObserver` su `document.documentElement` aggiorna `--cell` e `--digit`:

```css
.board { display: grid; grid-template-columns: repeat(10, var(--cell));
         grid-auto-rows: var(--cell); gap: 0; }
.cell  { width: var(--cell); height: var(--cell); aspect-ratio: 1; /* guardia */
         display: grid; place-items: center; overflow: hidden; }
.cell span { font-size: clamp(16px, calc(var(--cell) * 0.46), 120px);
             line-height: 1; font-weight: 800; font-variant-numeric: tabular-nums; }
```

Su 1920×1080 con header 130 px → `cell ≈ 100 px`, tabellone 1000×900 centrato. È la geometria
inevitabile di celle quadrate 10×9 su schermo 16:9: **restano ~460 px per lato**; il tabellone sfrutta
tutta l'altezza. P2 (v1.1): colonna laterale con gli ultimi 6 in proiezione, oppure margini ridotti.

Stati cella (leggibili anche senza distinguere i colori):
- **non estratto**: superficie `--surface`, cifra a contrasto pieno, bordo 1 px.
- **estratto**: riempimento `--accent` (oro), cifra scura, **bordo interno 3 px** + badge angolare;
  `aria-pressed="true"`. Lo stato è veicolato da colore **e** forma.
- **ultimo estratto**: pulse 600 ms (`prefers-reduced-motion: reduce` → nessuna animazione).
- **hover/focus** (solo controllo): anello esterno 2 px, `:focus-visible` sempre visibile, cursore pointer.
- Click su numero già estratto: no-op + toast "già estratto" (l'undo è esplicito).

### 6.2 Banda intestazione proiezione (titolo + logo)

```
┌──────────────────────────────────────────────────────────────┐
│  TITOLO (1fr, ellipsis)                            [ LOGO ]  │ headerH = clamp(72px,12vh,168px)
├──────────────────────────────────────────────────────────────┤
│                     TABELLONE 10 × 9                         │ resto dello schermo
└──────────────────────────────────────────────────────────────┘
```

- Griglia header `grid-template-columns: 1fr auto; align-items: center; gap: clamp(8px,1.5vw,32px)`.
- Titolo: `font-size: clamp(24px, calc(headerH * 0.5), 96px)`, peso 700, max 2 righe con ellipsis,
  validazione 1–48 caratteri, reso come **testo** (mai HTML).
- Logo: slot con `height ≤ 0.7 * headerH`, `max-width: 30vw`, `object-fit: contain`,
  `image-rendering: auto`. Se manca il logo custom → logo app.
- **Mai `position: absolute` sopra il tabellone**: la banda riserva spazio reale nel flow; il
  tabellone si dimensiona su ciò che resta. Test obbligatorio con titolo 48 char + logo panoramico.
- Sfondo header leggermente più scuro + filo inferiore 1 px accent per separare le zone.

### 6.3 Schermata di controllo

Tre zone (desktop ≥ 1100 px), stacked sotto:

1. **ActionBar**: `Annulla ultimo`, `Nuova partita` (distruttivo + conferma), `Apri proiezione`,
   `Impostazioni`. Pulsanti **altezza ≥ 56 px**, padding 24–28 px, icona + label, gap ≥ 12 px,
   radius 14 px, `:focus-visible` a 3 px, disabled con contrasto leggibile.
2. **Ultimi 6**: sei riquadri quadrati (~72–88 px), etichetta "uscita →", il più recente con anello
   e label "ultimo", placeholder `—` se meno di 6.
3. **Tabellone**: stesso componente della proiezione, `--cell` più piccolo (~64–84 px su 1440 px).

Reset: modale interno con due bottoni grandi ("Annulla" / "Azzera partita"), **non** `confirm()` del
webview. Toast non bloccanti per undo/reset/salvataggio impostazioni.

### 6.4 Impostazioni

Drawer laterale, salvataggio immediato:
- **Titolo** (input grande, max 48, contatore, anteprima live).
- **Logo**: "Scegli immagine…" (dialog nativo, png/jpg/jpeg/webp), anteprima, "Usa logo applicazione",
  nota "PNG con sfondo trasparente, orizzontale, max 1024 px".
- **Tema proiezione**: Scuro (default, sale buie) / Chiaro (sale illuminate).
- (P2) "Mostra ultimi 6 anche in proiezione".
- **Informazioni / Crediti** (sola lettura, non modificabile in app): logo/nome app, nome
  sviluppatore, email, sito/GitHub, città, anno di copyright, versione app, stack, licenza.
- Nessun font/colore libero, nessun campo numerico: evita scope creep.

#### 6.4.1 Scheda "Informazioni / Crediti"

Ultima scheda del drawer, contenuto statico dal config di build:

| Riga | Sorgente | Rendering |
|---|---|---|
| Logo + nome app | icona app + `productName` | immagine + testo, non cliccabile |
| Sviluppatore | `author.name` | testo |
| Email | `author.email` | `mailto:` → browser di sistema; vuoto → `—` senza link |
| Sito / GitHub | `author.website` | `https:` → browser di sistema; vuoto → `—` senza link |
| Città | `author.location` | testo; vuoto → `—` |
| Copyright | `author.year` | `© <anno> <nome>`; anno assente → `—` |
| Versione app | `version` di `tauri.conf.json` (allineata a `package.json`) | testo, es. `0.1.0` |
| Stack | costante | `Tauri v2 + React` |
| Licenza | costante nel config (`license`) | testo |

Regole:
- Link aperti con il browser di sistema (`tauri-plugin-opener`, `openUrl`), **mai** navigazione nella
  webview; se il valore è vuoto la riga mostra `—` e **nessun** `<a>`: niente link rotti.
- Nessun dato inventato: i campi non ancora forniti restano vuoti (`"// TODO: fornire in seguito"`).

**Chiavi di configurazione autore** (persistite nel config JSON dell'app, lette a build time o da file
`src-tauri/author.config.json`; **non** editabili dalla UI):

| Chiave | Stato attuale | Note |
|---|---|---|
| `author.name` | `Paliddo86` | nome sviluppatore mostrato nei crediti |
| `author.email` | vuoto — `// TODO: fornire in seguito` | se vuoto → `—` |
| `author.website` | vuoto — `// TODO: fornire in seguito` | sito **o** URL GitHub; se vuoto → `—` |
| `author.location` | vuoto — `// TODO: fornire in seguito` | città |
| `author.year` | `2026` | anno di sviluppo, usato nel copyright |

### 6.5 Design tokens

| Token | Valore | Uso |
|---|---|---|
| `--bg-projection` | `#0E1512` | canvas proiezione |
| `--surface` | `#18241F` | celle non estratte |
| `--accent` | `#E8B33A` | estratto, focus |
| `--accent-ink` | `#12160F` | cifra su accent |
| `--brand` | `#0E6B46` | header, primari (controllo) |
| `--danger` | `#C0392B` | reset |
| `--ink` | `#F7F3E8` | testo su scuro |
| `--control-bg` | `#FAF7F0` | canvas controllo |
| `--radius` | `14px` bottoni / `10px` celle | |

Contrasto cifre ≥ 7:1 sulle superfici principali, `prefers-reduced-motion` rispettato, nessuno stato
affidato al solo colore.

---

## 7. Struttura del repository

```
tombolone/
├─ .gitignore
├─ README.md
├─ PLAN.md
├─ package.json
├─ vite.config.ts              # multi-entry: index.html + projection.html
├─ tsconfig.json
├─ index.html                  # controllo
├─ projection.html             # proiezione
├─ src/
│  ├─ main.tsx                 # bootstrap: window label -> App
│  ├─ shared/{types,game,ipc}.ts
│  ├─ control/{ControlScreen,ActionBar,LastSix,SettingsDrawer,ConfirmReset}.tsx
│  ├─ projection/{ProjectionScreen,ProjectionHeader}.tsx
│  ├─ components/{NumberBoard,NumberCell,Button,Toast}.tsx
│  ├─ styles/{tokens,app}.css
│  └─ assets/{logo.svg, Inter.woff2}
├─ src-tauri/
│  ├─ Cargo.toml · build.rs · tauri.conf.json
│  ├─ capabilities/{main,projection}.json
│  ├─ icons/                    # generati da `tauri icon`
│  └─ src/{main,lib,state,config,windows,commands}.rs
├─ assets/icon/{icon.svg,icon-1024.png}
├─ scripts/make-icon.mjs
├─ tests/                       # Vitest
└─ .github/workflows/build.yml
```

---

## 8. Fasi di implementazione

Ogni fase chiude con build + test verdi e un commit.

### Fase 0 — Git e ossatura (1–1,5 h)

```bash
cd /Users/paliddo/Hack/PROGRAMMAZIONE/GIT/tombolone
git init -b main
# .gitignore: node_modules/ dist/ src-tauri/target/ .DS_Store *.log .env*
npm create tauri-app@latest . -- --template react-ts
npm i
npm i -D vitest @tailwindcss/vite tailwindcss
npx tauri init    # identifier: it.tombolone.app
```

Accettazione:
- [x] primo commit "chore: scaffold progetto e piano"; `PLAN.md` versionato
- [x] `.gitignore` esclude `node_modules`, `dist`, `src-tauri/target`, `.DS_Store`
- [x] `npm run tauri dev` apre una finestra
- [x] README con prerequisiti macOS/Windows

### Fase 1 — Due finestre + multi-monitor (4 h) ← rischio massimo

- `projection.html` come secondo entry Vite; bootstrap per label.
- `windows.rs`: `open_projection`/`close_projection`, selezione monitor, cover macOS/fullscreen Windows,
  fallback single-monitor, evento `projection://status`, gestione `Destroyed`.
- `tauri.conf.json`: finestra main 1280×860, min 1024×720; CSP con `ipc:`.

Accettazione:
- [x] proiezione su singolo monitor: finestra 1280×720 + banner "nessun secondo monitor" (verificato a runtime)
- [ ] proiezione su secondo monitor reale: logica pronta, manca hardware di test
- [x] nessuna decorazione, nessuno scroll, nessun flash bianco (`visible(false)` + `show()`)
- [x] secondo click non duplica (focus) — verificato
- [x] chiusura a mano rilevata: `WindowEvent::Destroyed` → `projection:status {open:false}` — verificato
- [x] macOS senza animazione Space (cover borderless, niente `set_fullscreen`)
- [ ] Windows senza taskbar: non verificato (nessuna macchina Windows)
- [ ] test a DPI 100/125/150%: non eseguito (serve un secondo schermo)

### Fase 2 — Stato Rust, IPC, persistenza (3–4 h)

- `Mutex<GameState>` + comandi + broadcast `game://state`; `ipc.ts` tipizzato.
- Salvataggio atomico debounce + flush su chiusura; recovery `.bak`.
- Test Rust su invarianti e JSON corrotto.

Accettazione:
- [x] click in controllo → proiezione aggiornata: visivamente immediata (non strumentata)
- [x] stato e ultimi 6 sopravvivono al riavvio (`state.json` + `.bak`, verificato)
- [x] `extract` duplicato rifiutato lato Rust
- [x] `cargo test`, `npm test`, `clippy` verdi
- [x] riaprendo la proiezione mostra lo stato corrente

### Fase 3 — UI controllo (5–6 h)

- `NumberBoard`/`NumberCell` condivisi, ActionBar grande, LastSix, conferma reset, toast.
- `ResizeObserver` per `--cell`; layout responsive (container queries solo qui).

Accettazione:
- [x] celle quadrate: misurate via accessibility 74×74 px a 1280×860 (−1 px di arrotondamento)
- [x] nessuno scroll a 1280×720, 1280×860, 1600×816 (misurato)
- [ ] 1440×900 e 1920×1080 nativi: non misurati (schermo di sviluppo più piccolo)
- [x] cifre ≥ 28 px a 1280 (≈34 px); centratura perfetta
- [x] bottoni ≥ 56 px, gap ≥ 12 px, hover/active/focus visibili
- [x] storico in ordine, "ultimo" evidenziato, undo coerente
- [x] reset con conferma (dialog con focus trap); tastiera completa (Tab, Invio/Spazio, Esc)

### Fase 4 — UI proiezione (4–5 h)

- Header a due aree, tabellone a piena altezza, temi, pulse ultimo estratto.

Accettazione:
- [ ] a 1920×1080 celle ≥ 95 px, cifre ≥ 44 px: calcolato (96 px / 48 px) ma non misurato
- [x] header mai sovrapposto (righe di griglia, nessun overlay), titolo lungo con ellipsis — verificato
- [x] logo custom (`object-fit: contain`) e fallback icona app — verificato
- [x] nessuno scroll/overflow alle risoluzioni misurate (1280×720, 1600×816)
- [ ] leggibilità reale a 6–8 m: da verificare sul campo (proiettore/TV)

### Fase 5 — Impostazioni e logo (3 h)

- `tauri-plugin-dialog`, `pick_logo` con normalizzazione `image`, `get_logo_data_url`,
  `clear_logo`, titolo/tema persistiti, evento `settings://changed`.
- Scheda **Informazioni / Crediti** ("§6.4.1"): lettura delle chiavi `author.*` dal config di build,
  versione app da `tauri.conf.json`, link esterni via `tauri-plugin-opener`.

Accettazione:
- [x] PNG scelto → header aggiornato senza riavvio (`settings:changed` → data URL)
- [x] riavvio → titolo e logo persistono
- [x] resize verificato (2000×500 → 1024×256) e limite 8 MB; file non immagine → errore tipizzato
- [ ] caso 20 MB / 6000 px: coperto dai limiti ma non testato con quel file
- [x] "Usa logo applicazione" ripristina il default (abilita solo con logo reale servito dal backend)
- [x] proiezione in sola lettura (comandi mutanti rifiutati per label)
- [x] scheda Informazioni/Crediti presente: nome `Paliddo86`, anno `2026`, versione `0.1.0`,
      stack `Tauri v2 + React`, licenza; campi vuoti mostrano `—` senza link rotti; email/sito
      aperti nel browser di sistema

### Fase 6 — Icona e branding (2 h)

- `assets/icon/icon.svg` → `icon-1024.png` → `npx tauri icon assets/icon/icon-1024.png`.
- `productName: Tombolone`, `identifier: it.tombolone.app`, versione `0.1.0`.

Accettazione:
- [x] `icons/` con `icon.icns`, `icon.ico`, `32x32.png`, `128x128.png`, `128x128@2x.png` (+ Square*/StoreLogo)
- [ ] icona in Dock/Finder: bundle contiene `icon.icns`, verifica visiva non fatta; Windows non testato
- [x] riconoscibile a 16–32 px (verificata sul rendering 32 px)

### Fase 7 — Packaging e CI (3–4 h)

- Build locale `.dmg`/`.app`; CI matrix `macos-latest` + `windows-latest` con `tauri-action`.
- README con istruzioni Gatekeeper/SmartScreen.

Accettazione:
- [ ] artefatti CI su entrambi gli OS: workflow pronto, mai eseguito su GitHub
- [ ] installer macOS su account pulito; NSIS su VM Windows 11 con WebView2: non eseguiti
- [x] artefatto macOS ≤ 20 MB: `Tombolone.app` 5,50 MiB (DMG non producibile in sessione automatica)
- [ ] tag `v0.1.0` con release draft: da creare

### Fase 8 — QA e rifinitura (3 h)

- Checklist multi-monitor, tastiera, reduced motion, contrasto, empty state, errori, versione in UI.
- Screenshot README: **fatti** (`docs/screenshots/control.png`, `docs/screenshots/projection.png`,
  generati in dev con `?mock=1`); restano CHANGELOG e tag `v1.0.0`.

Accettazione:
- [ ] tutti i criteri 0–7 riverificati in un giro: parziale (vedi voci non spuntate)
- [ ] nessun `console.error`: non strumentato nel webview
- [ ] app avviabile offline: nessuna richiesta di rete nel codice, verifica dedicata non fatta
- [x] README con limiti noti

**Totale: 28–34 h.**

---

## 9. Icona: brief e pipeline

**Brief**: quadrato angoli arrotondati (~22%), fondo verde `#0E6B46`, griglia 3×3 crema `#F7F3E8`
con **una cella oro `#E8B33A`** contenente un cerchio pieno (pallina). Niente testo né numeri reali
(illeggibili a 16 px), forme piene, margine di sicurezza 10%, nessun gradiente complesso.

```bash
# assets/icon/icon.svg (1024×1024) -> PNG
node scripts/make-icon.mjs                 # sharp: SVG -> assets/icon/icon-1024.png
npx tauri icon assets/icon/icon-1024.png   # genera src-tauri/icons/*
```

`tauri icon` produce `32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.icns`, `icon.ico`, `icon.png`
e le varianti Windows Store. L'icona viene riusata come **logo di fallback** nell'header di proiezione.
Il tray non serve in v1.

---

## 10. Strategia di test

| Livello | Cosa | Dove |
|---|---|---|
| Unit TS | `game.ts`: extract/undo/reset/last6, duplicati, limiti | Vitest |
| Unit Rust | invarianti stato, serde, JSON corrotto, normalizzazione logo | `cargo test` |
| Integrazione | comandi: stato dopo extract/undo/reset, `rev` monotona | test Rust |
| Manuale UI | quadratura (w==h), no scroll, bottoni ≥56 px, focus | checklist per fase |
| Manuale multi-monitor | monitor 2, cover, chiusura, disconnessione, DPI 125/150% | checklist §5.1 |
| Manuale distanza | leggibilità 6–8 m | Fase 4 e 8 |
| Packaging | install pulita macOS + VM Windows | Fase 7 |

Nessun E2E browser automation in v1: costo alto, valore basso su una UI così piccola.

---

## 11. Rischi e mitigazioni

| Rischio | Impatto | Mitigazione |
|---|---|---|
| Setup Rust fallisce | alto | gate in Fase 0 (max 1 h), poi si valuta Wails v3 (Go, alpha) o egui/iced |
| Fullscreen macOS crea Space | alto | cover borderless; alternativa `set_simple_fullscreen` |
| DPI: finestra proiezione sborda | medio | posizioni fisiche ÷ `scale_factor`; test 125/150% |
| Differenze WebKit/WebView2 | medio | px calcolati in JS, font bundled, niente blur, test CI Windows |
| Logo copre il tabellone | alto | header a griglia con altezza riservata, `contain`, test titolo 48 char |
| Tabellone "piccolo" su 16:9 | medio | altezza massimizzata, header compatto; P2 colonna ultimi 6 |
| Desync tra finestre | alto | autorità Rust + broadcast completo + `rev` |
| JSON corrotto/crash | medio | scrittura atomica, `.bak`, fallback vuoto + avviso |
| CSP dimenticata in produzione | medio | `connect-src ipc: http://ipc.localhost`; test build, non solo dev |
| Peso > 20 MB | basso | verifica Fase 7 (atteso 8–15 MB) |
| Gatekeeper/SmartScreen | basso | README; firma solo se necessaria |

---

## 12. Cosa NON fare in v1

- Estrazione casuale automatica con animazione/voce/audio.
- Cartelle, giocatori, premi, verifica ambo/terno/tombola, più partite in parallelo.
- Rete/multiplayer/telecomando da smartphone, cloud, telemetria, account.
- Database, auto-update, i18n, supporto Linux, upload logo multipli.
- Undo multiplo (stack > 1) o cronologia completa.
- Firma/notarizzazione obbligatoria.

Tutto questo va in `BACKLOG.md`, da rivalutare dopo `v1.0.0`.

---

## 13. Definition of Done (v1.0.0)

1. Installabile e avviabile su macOS (arm64/x64) e Windows 11 (x64), completamente offline.
2. Controllo: griglia 10×9 quadrata, estrazione con evidenziazione permanente, undo, reset con conferma,
   ultimi 6 in ordine, bottoni ≥ 56 px, uso completo da tastiera.
3. Proiezione: seconda finestra a schermo pieno sul monitor scelto, header titolo+logo, tabellone
   massimizzato senza scroll, sync < 50 ms, sola lettura.
4. Impostazioni persistite (titolo, logo, tema) con fallback al logo app.
5. Icona corretta sui due OS.
6. `npm test` + `cargo test` + `clippy` verdi; CI verde su entrambi gli OS.
7. README completo di setup, comandi, limiti noti, installazione.
8. Tag `v1.0.0` con release draft (`.dmg`, `.exe`).

---

## 14. Prossimi passi immediati

1. `git init -b main` + `.gitignore` + commit del piano.
2. Scaffold Tauri + React TS; verifica `npm run tauri dev` (gate toolchain).
3. Fase 1: seconda finestra + monitor + cover fullscreen. **Non** partire dalla grafica.
4. Poi stato Rust/IPC, UI controllo, proiezione, impostazioni.
5. Icona e packaging alla fine, a UI stabile.

---

## 15. Stato implementazione

Aggiornato alla Fase 8 (fix dei findings della review indipendente su `a04c246`) e alla feature
successiva **modalità finestra ridimensionabile** per la proiezione.

**Commit**: `7ca82fb` (0) → `f885f56` (1) → `9600f23` (2) → `075771b` (3) → `ac91885` (4) →
`a04c246` (5) → `ab731ca` (6) → `b149958` (7) → Fase 8 (questo commit).

**Test**

| Suite | Comando | Risultato |
|---|---|---|
| Rust (unit) | `cd src-tauri && cargo test` | **99** test verdi |
| Rust (lint) | `cargo clippy --all-targets -- -D warnings` | pulito |
| Frontend (unit) | `npm test -- run` | **57** test verdi (9 file) |
| Build frontend | `npm run build` | ok, `dist/index.html` + `dist/projection.html` |

Copertura Rust: invarianti di gioco, restore/persistenza partita (`state.json` + `.bak`, debounce,
flush, nessun `.tmp`), impostazioni (validazione, roundtrip, corruzione), logo (validazione, resize,
data URL, orfani, clear), scrittura atomica, selezione monitor, comandi (set/clear logo).
Copertura frontend: `isStale`, `mostRecent`, `lastSix`, parsing input estrazione, validazione
`mailto:`/`https:` e fallback credito, focus trap del drawer (jsdom: Tab/Shift+Tab/Esc/ripristino) e
modalità proiezione nel form impostazioni.

### Modalità finestra della proiezione

`Settings.projection_mode` (`fullscreen` default | `windowed`) guida `windows::open_projection`:
in `fullscreen` resta la finestra borderless a copertura del monitor; in `windowed` la finestra ha
`decorations(true)`, `resizable(true)`, minimo 800×600 e si apre al 70% del monitor scelto, centrata
su quel monitor (`windows::windowed_geometry`, funzione pura testata). Cambiando modalità con la
proiezione aperta, `cmd_set_settings` chiude e riapre la finestra (`windows::reopen_projection`,
attesa del rilascio del label) senza toccare lo stato della partita. `ProjectionStatus` espone
`mode` e `resizable`, mostrati nel footer del controllo.

Limite noto: in modalità finestra la proiezione ha le decorazioni di sistema (barra del titolo e
bordi) e non copre la menu bar; il tabellone resta quadrato e senza scroll, con floor delle cifre a
16 px (sotto quella soglia il testo verrebbe tagliato dalla cella, non scrollato).

**Build locali**

- macOS: `npm run build:mac` → `scripts/build-mac.sh` (architettura rilevata da `uname -m`, frontend,
  app release, firma ad-hoc `codesign -s -`, DMG con `hdiutil` e symlink `/Applications`, senza
  AppleScript/Finder). Artefatti stabili in **`build/mac/`** (`Tombolone.app`,
  `Tombolone_<versione>_<arch>.dmg`) — cartella ignorata da git.
- Windows: `npm run build:win` → `scripts/build-windows.ps1` (solo Windows, nessun cross-compile;
  verifica Node 22+/cargo/rustc e `node_modules`, `npm run build` + `tauri build --bundles nsis,msi`,
  copia gli artefatti reali del bundler in **`build/windows/`**). Su macOS la build Windows resta
  demandata alla CI.

**Artefatti**

| Artefatto | Percorso | Peso |
|---|---|---|
| App macOS (x86_64) | `src-tauri/target/x86_64-apple-darwin/release/bundle/macos/Tombolone.app` | 5,53 MiB |
| App + DMG pronti | `build/mac/Tombolone.app`, `build/mac/Tombolone_0.1.0_x64.dmg` | 5,6 MB / 3,0 MB |
| Windows (CI o `build:win`) | `build/windows/*.exe`, `build/windows/*.msi` | — |
| Icone | `src-tauri/icons/` (17 file, `icon.icns` 108 KB, `icon.ico` 6 risoluzioni) | 264 KB |
| Icona sorgente | `assets/icon/app-icon.svg` + `app-icon.png` (1024×1024) | — |

Comandi di build: `npm run make-icon` → `npm run tauri icon assets/icon/app-icon.png` →
`npm run tauri build -- --target x86_64-apple-darwin --bundles app` (usare `--bundles dmg` solo da
Terminal: in sessione senza Finder la creazione del DMG fallisce con AppleEvent timeout -1712).

**Limiti noti**

- **Windows** mai eseguito: build, NSIS/MSI e WebView2 sono coperti solo dal workflow CI.
- **Secondo monitor reale** e DPI 125/150% non testati (macchina con un solo schermo).
- **DMG** non producibile in sessione automatica (Finder AppleScript); il `.app` sì.
- Build **non firmate**: Gatekeeper/SmartScreen avvisano al primo avvio.
- Su macOS la proiezione borderless lascia visibile la **menu bar** (scelta per non creare uno Space).
- Nessun test E2E del webview: la UI è verificata manualmente via accessibility scripting.
- `console.error` nel webview non strumentato (nessun aggregatore di log lato frontend).
- Licenza: **PolyForm Noncommercial 1.0.0** (`LICENSE` nella root, SPDX in `package.json` e
  `Cargo.toml`, etichetta "uso non commerciale" nella scheda Informazioni).
- Persistenza: `state.json` con debounce 200 ms + flush su `CloseRequested`/`RunEvent::Exit`; un
  `kill -9` può perdere fino agli ultimi 200 ms di estrazioni.
