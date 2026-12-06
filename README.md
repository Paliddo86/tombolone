# Tombolone

Tabellone di tombola **desktop e offline** (numeri 1–90) con doppia finestra: **controllo** per
estrarre i numeri e **proiezione** a schermo pieno su secondo monitor o proiettore.

![versione](https://img.shields.io/badge/versione-1.0.1-C2410C)
![piattaforme](https://img.shields.io/badge/piattaforme-macOS%20%7C%20Windows-18241F)
![licenza](https://img.shields.io/badge/licenza-PolyForm%20Noncommercial%201.0.0-C2410C)
![rete](https://img.shields.io/badge/rete-solo%20controllo%20aggiornamenti-E8B33A)

> Stato: **v1.0.1**. Funziona su macOS (Intel e Apple Silicon) e Windows; l'app non è firmata né
> notarizzata.

## A cosa serve

Una sala parrocchiale, una festa, una tombolata di paese: serve un tabellone leggibile da lontano,
un modo rapido per estrarre i numeri, e la certezza che nessuno debba ricominciare perché il
computer si è chiuso per sbaglio. Tombolone fa questo e nient'altro: nessun account, nessuna rete,
nessun dato che esce dal computer.

## Come funziona

Due finestre, un solo stato:

1. **Controllo** (monitor principale): il tabellone 1–90 su cui fai click o digiti il numero,
   i comandi (`Annulla ultima`, `Reset partita`), gli **ultimi 6** estratti e le impostazioni.
2. **Proiezione** (secondo monitor o proiettore): banda in alto con titolo personalizzato e logo,
   sotto il tabellone gigante. È di **sola lettura**: un tocco accidentale sul proiettore non cambia
   nulla. Ogni estrazione compare su entrambe le finestre in tempo reale.

## Funzionalità

- **Tabellone 1–90** in griglia 10×9 con **celle quadrate** che si ridimensionano insieme alla
  finestra: nessuno scroll, numeri centrati, cifre grandi.
- **Estrazione** con click sulla cella del tabellone (i numeri sono bottoni, quindi raggiungibili
  anche da tastiera con Tab + Invio).
- **Numeri estratti evidenziati in modo permanente**: cella piena arancio chiaro con numero quasi
  nero (contrasto 8.19:1) e stato leggibile anche senza distinguere i colori grazie a due segnali
  non cromatici (numero in grassetto 900 e bordo interno spesso, senza trame né barre); l'ultimo
  estratto ha un anello luminoso.
- **Annulla ultima** estrazione e **Reset partita** con conferma in-app (niente `confirm()` del
  browser), con focus trap e chiusura con Esc.
- **Storico ultimi 6** numeri in ordine di uscita, con il più recente evidenziato e placeholder per
  gli slot vuoti.
- **Finestra di proiezione** su monitor secondario in modalità borderless a copertura totale,
  oppure in **modalità finestra ridimensionabile** (decorazioni di sistema, minimo 800×600):
  la scelta si fa dalle impostazioni e si applica subito.
- **Titolo centrato e logo custom** nella banda in alto della proiezione: titolo al centro della
  finestra (ellipsis se troppo lungo), logo a destra e sempre dentro la banda; la banda è una riga
  dedicata **sopra** il tabellone e nulla sta dietro al tabellone. **Titolo e logo si possono
  nascondere singolarmente**: se disattivi entrambi la banda collassa e il tabellone occupa tutto lo
  schermo.
- **Tre temi** (Classica arancio, Scura, Alto contrasto) applicati in modo coerente a controllo e
  proiezione; il tema chiaro usa un arancio `#C2410C` scelto per rispettare il contrasto AA con il
  testo chiaro.
- **Persistenza automatica della partita**: chiudendo l'app e riaprendola i numeri estratti sono
  ancora lì (salvataggio con debounce 200 ms, flush su chiusura).
- **Impostazioni persistenti**: titolo, logo, tema, modalità proiezione, visibilità di titolo/logo
  nella proiezione.
- **Scheda Informazioni / Crediti** in sola lettura (autore, versione, stack, licenza).
- **Tutto offline per giocare**: nessuna richiesta di rete, nessun servizio esterno, nessuna
  telemetria.
- **Avviso di aggiornamento** (solo se c'è rete): all'avvio l'app chiede a GitHub l'ultima release
  pubblicata e, se è più nuova, mostra un banner con le note e un pulsante che scarica l'installer
  per il proprio OS/architettura. Nessuna installazione automatica e nessun dato inviato; il banner
  si può chiudere (*Più tardi*) o saltare per quella versione.

## Installazione (utente finale)

### macOS

1. Scarica `Tombolone_<versione>_x64.dmg` (Intel) o `..._aarch64.dmg` (Apple Silicon).
2. Apri il `.dmg` e trascina **Tombolone** in *Applicazioni*.
3. Al primo avvio macOS può bloccare l'app perché **non è firmata né notarizzata**:
   - `clic destro sull'app → Apri → Apri`, oppure
   - da Terminale: `xattr -dr com.apple.quarantine /Applications/Tombolone.app`

### Windows

1. Scarica l'installer **NSIS** (`.exe`) o **MSI** (`.msi`) prodotto dalla CI.
2. Esegui l'installer: installazione per utente corrente, nessun privilegio di amministratore.
3. Richiede **WebView2 Runtime**, già presente su Windows 10 aggiornato e Windows 11; se manca,
   l'installer NSIS lo scarica.
4. Se SmartScreen avvisa (build non firmata): *Ulteriori informazioni → Esegui comunque*.

## Sviluppo

Prerequisiti:

- **Node 22+** e npm
- **Rust stable** (`rustup`), con `cargo` nel PATH
- **macOS**: Xcode Command Line Tools (`xcode-select --install`)
- **Windows**: Build Tools for Visual Studio con workload *Desktop development with C++* (linker
  MSVC) e WebView2 Runtime

```bash
npm install            # dipendenze frontend (include sharp per rigenerare l'icona)
npm run tauri dev      # app desktop con hot reload
npm run test:run       # test frontend (Vitest)
cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings
npm run build          # type-check + build del frontend (dist/)
```

Comandi utili:

| Comando | Cosa fa |
|---|---|
| `npm run dev` | solo frontend nel browser, senza IPC Tauri |
| `npm run make-icon` | rigenera `assets/icon/app-icon.png` dall'SVG |
| `npm run tauri icon assets/icon/app-icon.png` | rigenera `src-tauri/icons/*` |
| `npm run build:mac` | build macOS completa (`.app` + `.dmg`) in `build/mac/` |
| `npm run build:win` | build Windows completa (NSIS + MSI) in `build/windows/` — **solo su Windows** |
| `npm run version:set -- 1.0.0` | allinea la versione in package.json, tauri.conf.json, Cargo.toml e Cargo.lock |
| `npm run version:check -- v1.0.0` | verifica che il tag coincida con la versione dei file |

## Build e artefatti

### macOS (`npm run build:mac`)

Lo script `scripts/build-mac.sh` fa tutto: rileva l'architettura (`uname -m` →
`x86_64-apple-darwin` o `aarch64-apple-darwin`), compila il frontend, compila l'app release,
applica una **firma ad-hoc**, crea il **DMG senza Finder** (`hdiutil` con staging e symlink
`/Applications`) e copia gli artefatti con nomi stabili in `build/mac/` (cartella **ignorata da git**).

```bash
npm run build:mac
```

| Artefatto | Percorso | Note |
|---|---|---|
| App macOS | `build/mac/Tombolone.app` | copia dell'app firmata ad-hoc |
| DMG macOS | `build/mac/Tombolone_<versione>_<arch>.dmg` | `arch` = `x64` o `aarch64` |

I bundle grezzi restano anche in `src-tauri/target/<target>/release/bundle/`:

| Artefatto | Percorso |
|---|---|
| App macOS | `src-tauri/target/<target>/release/bundle/macos/Tombolone.app` |
| DMG macOS (creato da Tauri) | `src-tauri/target/<target>/release/bundle/dmg/*.dmg` |
| Installer Windows (NSIS) | `src-tauri/target/<target>/release/bundle/nsis/*.exe` |
| Installer Windows (MSI) | `src-tauri/target/<target>/release/bundle/msi/*.msi` |

Comandi manuali equivalenti (senza script):

```bash
npm run tauri build -- --target x86_64-apple-darwin --bundles app   # .app (veloce)
npm run tauri build -- --target aarch64-apple-darwin --bundles app  # Apple Silicon
```

`--bundles dmg` di Tauri usa AppleScript per impaginare la finestra del Finder e fallisce in sessioni
senza Finder interattivo (`AppleEvent timeout -1712`): per questo lo script `build:mac` crea il DMG
con `hdiutil` e produce un'immagine valida (senza sfondo personalizzato).

### Windows (`npm run build:win` oppure CI)

Non c'è cross-compile: la build Windows richiede la toolchain MSVC nativa, quindi va eseguita **su
Windows** (o lasciata alla CI). Due modi:

1. **Script locale su Windows** — `scripts/build-windows.ps1` (doppio click su
   `scripts/build-windows.bat` se preferisci):

   ```powershell
   npm run build:win
   # equivalente: powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1
   ```

   Lo script verifica Node 22+, `cargo`/`rustc` e `node_modules` (esegue `npm ci` se manca), lancia
   `npm run build` e `npm run tauri build -- --bundles nsis,msi`, poi copia gli artefatti prodotti
   dal bundler in `build/windows/` (ignorata da git) e stampa percorsi e dimensioni.

   Requisiti: **Visual Studio Build Tools** con workload *Desktop development with C++* (linker
   MSVC), Rust con target `x86_64-pc-windows-msvc`, **WebView2 Runtime** per eseguire l'app.

2. **CI** — GitHub Actions ([`.github/workflows/release.yml`](./.github/workflows/release.yml),
   runner `windows-latest`) produce gli stessi `nsis` + `msi` e li allega alla release draft. Firma e
   notarizzazione sono opzionali e si attivano con i secret documentati nel workflow.

| Artefatto | Percorso |
|---|---|
| Installer NSIS | `build/windows/<nome prodotto dal bundler>.exe` |
| Installer MSI | `build/windows/<nome prodotto dal bundler>.msi` |

I nomi non sono inventati: lo script prende i file reali da
`src-tauri/target/.../release/bundle/nsis` e `.../msi` e li copia così come sono (tipicamente
`Tombolone_<versione>_x64-setup.exe` per NSIS e `Tombolone_<versione>_x64_<lingua>.msi` per WiX,
dove la lingua segue `bundle.windows.wix.language` in `tauri.conf.json`).

## Release (manutentore)

Il ciclo di release è nel workflow unico [`.github/workflows/release.yml`](./.github/workflows/release.yml):
`gate` (test, lint, controllo versione/tag) → `build` (macOS x64, macOS Apple Silicon, Windows x64,
**solo artifact**) → `release` (**una sola** release con i 4 artefatti, **pubblicata di default**).
La release non viene creata dai job di build, quindi non possono duplicarsi.

### Preparare una versione

```bash
# 1. allinea la versione in package.json, tauri.conf.json, Cargo.toml e Cargo.lock
npm run version:set -- 1.0.0          # --dry-run per vedere solo il diff
npm run version:check -- v1.0.0       # verifica che tag e file coincidano

# 2. commit e push
git commit -am "chore(release): 1.0.0"
git push origin main

# 3. tag annotato (dopo il push del commit) e trigger della release
git tag -a v1.0.0 -m "Tombolone 1.0.0"
git push origin v1.0.0
```

Il tag **deve** puntare a un commit presente in `main` e deve essere `v<versione>` esatto (niente
suffissi: i prefissi tipo `-rc.1` non passano il controllo versione). Il workflow:

- blocca la release se tag e versione dei file non coincidono (`scripts/check-version.sh`);
- blocca la release se il tag non è raggiungibile da `main`;
- pubblica gli artefatti con nomi stabili: `Tombolone-<versione>-macos-x64.dmg`,
  `…-macos-aarch64.dmg`, `…-windows-x64-setup.exe`, `…-windows-x64.msi`;
- crea **una** release (pubblicata, salvo draft richiesta) con note generate da
  `docs/release-notes-template.md` + `scripts/release-notes.mjs` (commit raggruppati per
  `feat:`/`fix:`/`docs:`/…, avviso automatico se la build non è firmata).

### Release pubblicata o draft

Di default il push del tag **pubblica subito** la release: nessuna modifica al codice, gli utenti
ricevono il banner di aggiornamento. Per una bozza si interviene fuori dal codice:

| Come | Ambito |
|---|---|
| `gh variable set RELEASE_DRAFT --body true` (o Settings → Actions → Variables) | tutte le release successive, finché non la si toglie con `gh variable delete RELEASE_DRAFT` |
| *Actions → release → Run workflow* con `tag: v1.0.0`, `dry_run: false`, `draft: true` | solo quel run: l'input manuale **vince** sulla variabile |

Il valore effettivo e il motivo (input, variabile o default) sono riassunti nel riepilogo del run
(`GITHUB_STEP_SUMMARY`) e nel log dello step `Determina il tipo di release`.

### Prova a secco (senza tag)

Da GitHub: *Actions → release → Run workflow* con `dry_run: true` e, se vuoi, `tag: v1.0.0` per
verificare il controllo versione. Con `dry_run` il job `release` non gira: restano solo gli artifact
(scaricabili per 7 giorni). Senza input `tag` non viene creata alcuna release.

### Cosa resta manuale

- **Il tag:** `v1.0.0` è stato creato e pushato; una nuova release parte solo con un nuovo tag
  (es. `v1.0.1`), dopo aver verificato l'app buildata in locale.
- **Secret di firma** (`APPLE_*`, e in futuro il code signing Windows): senza secret la release è
  non firmata e le note lo dichiarano.
- **Revisione della release solo se draft:** con `RELEASE_DRAFT` assente o `false` la CI pubblica
  subito. Se la release è draft, titolo, note e allegati vanno controllati e si pubblica con
  `gh release edit v1.0.0 --draft=false` (o dal pulsante GitHub). Finché resta **draft**, GitHub non
  la mostra come *Latest*: la dicitura *Latest* viene assegnata al momento della pubblicazione (ed è
  la release non-draft più recente).
- **Test degli installer su macchina pulita** (macOS e Windows) prima di pubblicare.

## Uso rapido

1. Apri **Tombolone**.
2. Click su un numero del tabellone per estrarlo (i numeri si raggiungono anche con Tab + Invio).
3. Premi **Apri proiezione** e trascina la finestra sul proiettore/secondo monitor.
4. Le impostazioni (titolo, logo, tema, modalità, visibilità titolo/logo) stanno dietro il bottone
   **Impostazioni**.
5. A fine partita **Reset partita** (chiede conferma); alla riapertura la partita è ancora lì.

## Dove sono i dati

Tutto in locale, nella directory di configurazione dell'app:

| File | Contenuto |
|---|---|
| `settings.json` | titolo, logo, tema, modalità proiezione, visibilità titolo/logo, dati autore |
| `state.json` | partita corrente (numeri estratti in ordine, revisione) |
| `state.json.bak` | copia di sicurezza della partita precedente |
| `logo.png` | logo normalizzato (max 1024 px lato lungo) |

- macOS: `~/Library/Application Support/it.tombolone.app/`
- Windows: `%APPDATA%\it.tombolone.app\`

Per ripartire da zero basta chiudere l'app e cancellare `state.json` (la partita) o l'intera
cartella (anche le impostazioni).

## Architettura in breve

- **Tauri v2 + React 19 + TypeScript + Vite + Tailwind CSS 4**; nessun browser imbarcato, si usa la
  webview di sistema (WebKit su macOS, WebView2 su Windows).
- Lo **stato autoritativo vive in Rust** (`Mutex<GameState>` gestito da Tauri): i renderer non sono
  mai fonte di verità. Ogni mutazione incrementa una revisione monotona e viene trasmessa con
  l'evento `game:state` a tutte le webview.
- La **proiezione è di sola lettura**: il backend rifiuta i comandi di mutazione che arrivano da una
  finestra diversa da `main`.
- Comandi IPC tipizzati: `cmd_get_state`, `cmd_draw`, `cmd_undo`, `cmd_reset`, `cmd_get_settings`,
  `cmd_set_settings`, `cmd_set_logo`, `cmd_clear_logo`, `cmd_read_logo_data_url`,
  `cmd_get_projection_status`, `cmd_open_projection`, `cmd_close_projection`.
- Persistenza: JSON con **scrittura atomica** (`*.tmp` + `rename`), backup `.bak` per la partita,
  lettura tollerante (file corrotto → default, mai panic).
- Il piano completo (decisioni, rischi, fasi) è in [`PLAN.md`](./PLAN.md).

## Test e qualità

| Suite | Comando | Stato |
|---|---|---|
| Rust (unit) | `cd src-tauri && cargo test` | **99** test verdi |
| Rust (lint) | `cargo clippy --all-targets -- -D warnings` | pulito |
| Frontend (unit) | `npm run test:run` | **57** test verdi (9 file) |
| Build frontend | `npm run build` | ok, `dist/index.html` + `dist/projection.html` |

Copertura: invarianti di gioco e revisione, persistenza partita (roundtrip, corruzione, backup,
debounce, nessun `.tmp` residuo), impostazioni (validazione, retrocompatibilità, modalità
proiezione, visibilità titolo/logo), logo (validazione, resize, data URL, orfani, rollback),
selezione monitor e geometria della finestra, comandi IPC; lato frontend tipi/helper di gioco,
validazione `mailto:`/`https:`, focus trap del drawer (jsdom), header di proiezione condizionale e
form impostazioni.

## Limiti noti

- **App non firmata né notarizzata**: Gatekeeper/SmartScreen mostrano l'avviso standard al primo
  avvio (istruzioni sopra).
- **macOS fullscreen**: la proiezione è una finestra borderless a copertura del monitor, quindi la
  **menu bar resta visibile**. È una scelta: il fullscreen nativo crea un nuovo *Space* e sul
  proiettore può causare schermo nero. Con un solo monitor la modalità schermo intero ripiega su una
  finestra 1280×720 e la proiezione mostra una nota discreta in basso ("Nessun secondo monitor
  rilevato"), senza rubare spazio al tabellone.
- **Windows proiezione**: la finestra è **borderless always-on-top** (niente fullscreen nativo); in
  alcune configurazioni la taskbar può comunque comparire sopra la proiezione.
- **DMG**: in automazione (senza Finder interattivo) il bundler di Tauri non riesce a impaginare
  l'immagine (`AppleEvent timeout -1712`); `npm run build:mac` lo crea comunque con `hdiutil`
  (immagine valida, senza sfondo personalizzato).
- **Salvataggio con debounce 200 ms**: una chiusura normale non perde nulla, ma un `kill -9`/crash
  può perdere l'ultima estrazione (o le ultime, se ravvicinate entro 200 ms).
- **Nessuna sincronizzazione multi-posto**: due computer non condividono la partita.
- **Windows non testato manualmente** su hardware reale: build e installer sono validati dalla CI.
- Secondo monitor reale e scaling DPI 125/150% non testati in sviluppo.
- Nessun test end-to-end del webview: la UI è verificata a mano.

## Screenshot

**Schermata di controllo** — tabellone 10×9 con i numeri estratti evidenziati, storico *ultimi 6*
completo (l'ultimo estratto, 72, ha l'anello) e i comandi principali.

![Schermata di controllo](docs/screenshots/control.png)

**Finestra di proiezione** — sfondo nero, titolo centrato, logo in alto a destra e tabellone bianco
con l'ultimo estratto evidenziato; nessuno scroll, sola lettura.

![Finestra di proiezione](docs/screenshots/projection.png)

Le immagini sono generate dall'app in sviluppo con stato dimostrativo (`?mock=1`): nessun dato
reale e nessuna modifica al comportamento in produzione.

## Crediti

- **Sviluppatore**: Paliddo86
- **Anno**: 2026
- **Email**: _da aggiungere_
- **Sito / GitHub**: _da aggiungere_

I campi vuoti restano tali (nessun link rotto) e sono mostrati come `—` nella scheda
*Informazioni* dell'app; si compilano in `src-tauri/src/settings.rs` (`AuthorInfo::default`).

## Licenza

**PolyForm Noncommercial License 1.0.0** — SPDX: `PolyForm-Noncommercial-1.0.0`
(© 2026 Paliddo86). Testo integrale in [`LICENSE`](./LICENSE); descrizione ufficiale su
[polyformproject.org](https://polyformproject.org/licenses/noncommercial/1.0.0).

**Cosa puoi fare**

- usare l'app **gratuitamente** per tombolate personali, familiari, di associazioni, parrocchie,
  scuole, oratori e in generale per eventi gratuiti e attività senza scopo di lucro;
- modificare il codice e ridistribuire le tue versioni, sempre **a scopo non commerciale**;
- usarla per studio, ricerca, sperimentazione e progetti hobbistici.

**Cosa non puoi fare**

- **uso commerciale**: vendita dell'app (anche come parte di un pacchetto), serate o eventi a
  pagamento, uso all'interno di un'attività d'impresa o come servizio offerto a terzi;
- concedere sublicenze commerciali o trasferire i diritti a chi ne fa un uso commerciale;
- rimuovere o alterare gli avvisi di copyright e questo file di licenza.

**Avvertenze**

- Non è una licenza **open source** secondo la definizione OSI (la restrizione sull'uso commerciale
  la esclude). Il codice è pubblico e leggibile, ma non è "open source".
- Il significato di "non commerciale" è quello definito dalla licenza stessa (sezione
  *Noncommercial Purposes* e *Personal Uses*): in caso di dubbio vale il testo di `LICENSE`.
- Le associazioni, le scuole e gli enti senza scopo di lucro rientrano esplicitamente tra gli usi
  consentiti (*Noncommercial Organizations*), anche quando ricevono finanziamenti pubblici.

**Licenza commerciale**

Per un uso commerciale è possibile ottenere una licenza separata (doppia licenza): contatto
**—** (da definire).
