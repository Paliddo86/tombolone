# Tombolone

Tabellone di tombola **offline** (numeri 1–90) per macOS e Windows: una finestra di **controllo** per
estrarre i numeri e una finestra di **proiezione** a schermo pieno per il secondo monitor o il
proiettore.

Stack: **Tauri v2 (Rust) + React 19 + TypeScript + Vite + Tailwind CSS 4**.
Piano completo e decisioni di progetto: [`PLAN.md`](./PLAN.md).

Stato: fasi 0–7 completate (scaffold, due finestre, stato e IPC, UI controllo, proiezione, logo/tema,
icona, packaging/CI). QA finale in Fase 8.

## Prerequisiti

macOS:

- Xcode Command Line Tools — `xcode-select --install` (verifica: `xcode-select -p`)
- Rust stabile ≥ 1.77 — `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y`,
  poi `source "$HOME/.cargo/env"`
- Node 22 + npm 10

Windows (build nativa o CI):

- Rust MSVC (`rustup` con target `x86_64-pc-windows-msvc`)
- Build Tools for Visual Studio con workload "Desktop development with C++" (linker MSVC)
- WebView2 Runtime (preinstallato su Windows 10 aggiornato / 11)
- Node 22 + npm

## Sviluppo

```bash
npm install            # dipendenze frontend (include sharp per l'icona)
npm run tauri dev      # app desktop con hot reload (Vite su http://localhost:1420)
npm run dev            # solo frontend nel browser (senza IPC Tauri)
npm run build          # tsc + vite build -> dist/
```

## Build locale (macOS)

Questa macchina di sviluppo è **Intel**: il target corretto è `x86_64-apple-darwin`.

```bash
npm run tauri build -- --target x86_64-apple-darwin --bundles dmg
```

- Solo `.app` (più rapido, senza creare il dmg): `npm run tauri build -- --bundles app`
- Su Apple Silicon usare `aarch64-apple-darwin` (o `universal-apple-darwin`, che richiede entrambi
  i target installati con `rustup target add`).

Artefatti (percorsi relativi al repo):

| Artefatto | Percorso |
|---|---|
| App macOS | `src-tauri/target/<target>/release/bundle/macos/Tombolone.app` |
| DMG macOS | `src-tauri/target/<target>/release/bundle/dmg/*.dmg` |
| Installer Windows (NSIS) | `src-tauri/target/<target>/release/bundle/nsis/*.exe` |
| Installer Windows (MSI) | `src-tauri/target/<target>/release/bundle/msi/*.msi` |

Senza `--target` gli artefatti finiscono in `src-tauri/target/release/bundle/`.

Nota: la creazione del **DMG** usa AppleScript per impaginare la finestra del Finder. In una sessione
senza Finder interattivo (agente/CI locale, permessi automazione negati) può fallire con
`execution error: Finder ha trovato un errore: Tempo di attesa AppleEvent scaduto. (-1712)`:
in quel caso usare `--bundles app` in locale e lasciare il DMG alla CI.

Workaround locale senza Finder (DMG non impaginato, ma valido e distribuibile):

```bash
APP=src-tauri/target/x86_64-apple-darwin/release/bundle/macos/Tombolone.app
STAGE=$(mktemp -d) && cp -R "$APP" "$STAGE/" && ln -s /Applications "$STAGE/Applications"
hdiutil create -volname "Tombolone" -srcfolder "$STAGE" -ov -format UDZO \
  src-tauri/target/x86_64-apple-darwin/release/bundle/dmg/Tombolone_0.1.0_x64.dmg
rm -rf "$STAGE"
```

L'app prodotta non è firmata: per l'uso locale si può applicare una firma ad-hoc
`codesign --force --deep -s - <app>`; per distribuirla serve firma Developer ID + notarizzazione.

## Build Windows

Non si fa cross-compile da macOS: la build Windows gira in CI
([`.github/workflows/build.yml`](./.github/workflows/build.yml), runner `windows-latest`) e produce
`nsis` + `msi`. Trigger: push di un tag `v*` (crea una release draft) oppure avvio manuale
(`workflow_dispatch`, solo artifact).

Firma e notarizzazione sono **opzionali**: senza secret la build è non firmata (Gatekeeper: click
destro → Apri; SmartScreen: "Ulteriori informazioni"). I secret per firmare sono documentati nel
workflow.

## Personalizzazione

- **Titolo della proiezione**: Impostazioni → tab *Impostazioni* → campo titolo → *Salva titolo*
  (max 80 caratteri, persistito in `settings.json`).
- **Logo**: Impostazioni → *Scegli logo…* (PNG/JPG/WEBP, max 8 MB). Il file viene normalizzato a
  1024 px sul lato lungo e salvato come `logo.png` nella directory di configurazione dell'app;
  *Usa logo applicazione* ripristina l'icona.
- **Tema**: Classica / Scura / Alto contrasto, applicato a controllo e proiezione.
- **Modalità proiezione**: Impostazioni → *Proiezione* → **Schermo intero (copre il monitor)**
  (default: borderless a copertura totale del monitor scelto) oppure **Finestra ridimensionabile**
  (decorazioni di sistema, spostabile e ridimensionabile, si apre al 70% del monitor scelto con
  minimo 800×600). Il cambio si applica subito: se la proiezione è aperta viene riaperta nella nuova
  modalità, senza toccare la partita. In modalità finestra il tabellone si ricalcola restando
  quadrato e leggibile (cifre con floor 16 px, mai scroll).
- **Proiezione**: "Apri proiezione" / "Chiudi proiezione" dal pannello azioni; la chiusura manuale
  della finestra di proiezione aggiorna lo stato nel controllo e il footer mostra la modalità attiva.
- **Informazioni e crediti**: tab *Informazioni* (dati autore in sola lettura).

File di configurazione:

- macOS: `~/Library/Application Support/it.tombolone.app/settings.json`
- Windows: `%APPDATA%\it.tombolone.app\settings.json`

## Icona

Pipeline riproducibile (sorgente SVG → PNG 1024 → set Tauri):

```bash
npm run make-icon                        # assets/icon/app-icon.svg -> assets/icon/app-icon.png
npm run tauri icon assets/icon/app-icon.png   # rigenera src-tauri/icons/*
```

L'icona è usata anche come logo di fallback nella proiezione (`src/assets/app-icon.png`).

## Test e controlli

```bash
cd src-tauri && cargo test          # 58 test: gioco, persistenza, impostazioni, logo, comandi
cd src-tauri && cargo clippy --all-targets -- -D warnings
npm test -- run                     # 15 test frontend (Vitest)
npm run build                       # type-check + build frontend
```

## Stato partita e file locali

La partita è **persistita** in `state.json` (debounce 200 ms) con copia `state.json.bak`: chiudendo
l'app i numeri estratti vengono ripristinati al riavvio; il flush è sincrono su chiusura finestra e
su uscita dall'app. Un `kill -9` può perdere al massimo gli ultimi 200 ms di estrazioni.

Directory di configurazione (titolo, logo, tema, partita):

- macOS: `~/Library/Application Support/it.tombolone.app/`
- Windows: `%APPDATA%\it.tombolone.app\`

## Limiti noti (v1)

- Su macOS la proiezione è una finestra borderless a copertura del monitor: la **menu bar resta
  visibile** (evita di creare un nuovo Space, che su proiettore causa schermo nero).
- In modalità **schermo intero** con un solo monitor la proiezione si apre in finestra 1280×720 e
  mostra un banner informativo; in modalità finestra si apre al 70% del monitor primario.
- In modalità **finestra ridimensionabile** la finestra di proiezione ha le decorazioni di sistema
  (barra del titolo e bordi): non copre la menu bar e non è pensata per il proiettore a schermo pieno.
- Build non firmate: Gatekeeper/SmartScreen mostrano l'avviso standard al primo avvio.
- Windows non è stato eseguito in locale: build e installer sono demandati alla CI.
- Secondo monitor reale e scaling DPI 125/150% non testati (macchina con un solo schermo).
- Creazione del DMG solo da sessione con Finder interattivo (in automazione fallisce con
  AppleEvent timeout); in CI funziona.
- Nessun test end-to-end del browser: la copertura automatica è Rust + unit test frontend (Vitest);
  la UI si verifica a mano.

## Licenza

Tutti i diritti riservati (© 2026 Paliddo86).
