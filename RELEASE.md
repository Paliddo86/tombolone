# Piano release GitHub — Tombolone

> Documento di piano **e stato di implementazione**. Prosa italiana, identificatori, comandi e YAML
> in lingua originale.

## Stato al commit `ci: release workflow consolidato su tag, versioning e release notes`

| Elemento | Stato |
|---|---|
| `scripts/bump-version.mjs` (`npm run version:set`) | **implementato** — aggiorna package.json, tauri.conf.json, Cargo.toml e Cargo.lock; `--dry-run`; idempotente; nessuna azione git |
| `scripts/check-version.sh` (`npm run version:check`) | **implementato** — usato dal `gate`, bloccante, usabile in locale |
| Workflow unico `.github/workflows/release.yml` | **implementato** — `build.yml` rinominato; stadi `gate` → `build` → `release`, un solo job che crea la release |
| `build` senza release (solo artifact, retention 7 giorni) | **implementato** |
| `release` con `gh release create` e 4 artefatti | **implementato** — verifica nomi, tag esistente su origin, rifiuto se una release per quel tag esiste già; **pubblicata** di default, `--draft` solo su richiesta (§2.5) |
| Note di release | **implementato** — `docs/release-notes-template.md` + `scripts/release-notes.mjs` (commit raggruppati per prefisso, avviso automatico build non firmata) |
| Prova a secco via `workflow_dispatch` (`tag`, `dry_run`, `draft`) | **implementato** — con `dry_run: true` nessuna release, solo artifact |
| Secret di firma `APPLE_*` | **manuale** — vanno creati in Settings → Secrets; senza di essi la build resta non firmata (le note lo dichiarano) |
| Tag `v1.0.0` | **manuale** — non esiste e non va creato da un agente: solo su decisione dell'utente |
| Verifica locale degli artefatti e degli installer | **manuale** — `npm run build:mac`, apertura dell'app, prova su macchina pulita |
| Revisione e pubblicazione della draft | **manuale, solo se `RELEASE_DRAFT=true` o `draft=true`** — `gh release edit v1.0.0 --draft=false` |
| Firma Windows (Azure Trusted Signing / EV) | **futura**, non blocca la 1.0.0 |

---

## 0. Stato di partenza (verificato)

| Elemento | Stato reale |
|---|---|
| Repository | `origin` = `https://github.com/Paliddo86/tombolone.git` |
| Branch | `main` |
| Versioni | `package.json` 0.1.0, `src-tauri/tauri.conf.json` 0.1.0, `src-tauri/Cargo.toml` 0.1.0 |
| Tag esistenti | nessuno |
| CI attuale | `.github/workflows/build.yml`: trigger `push: tags: v*` + `workflow_dispatch`, matrix `macos-latest` (aarch64, x86_64) e `windows-latest` (nsis, msi) |
| Release | `tauri-action` con `tagName`/`releaseName` da `github.ref_name`, `releaseDraft: true`, `prerelease: false` |
| Gating | test frontend, `cargo test`, `clippy -D warnings` eseguiti **dentro ogni job della matrix** |
| Firma | non configurata; env `APPLE_*` già predisposti come no-op |
| Test | 76 Rust + 21 frontend, clippy pulito |
| Build locali | `npm run build:mac` → `build/mac/Tombolone.app` + `Tombolone_<version>_<arch>.dmg`; `npm run build:win` (solo Windows) → `build/windows/` |

**Conseguenza importante**: il repo **ha già** un workflow che, al push di un tag `v*`, crea una
release draft e vi allega gli artefatti. Il piano quindi non parte da zero: deve **consolidare** e
**irrobustire** quel comportamento, non aggiungere un secondo workflow che crei una seconda draft
per lo stesso tag.

---

## 1. Strategia di versioning

### 1.1 Regola

- **Semver** `MAJOR.MINOR.PATCH`.
- **Fonte di verità**: `src-tauri/tauri.conf.json` → campo `version` (è il valore che finisce nel
  bundle e in `Info.plist`/installer). Gli altri file sono **derivati**.
- Il tag è `v<version>` (es. `v1.0.0`), **annotato**, non lightweight.
- Regola dura: *tag == versione in tutti e tre i file*. La CI la verifica, non la assume.

### 1.2 Perché non usare il path dinamico

Tauri v2 permette `"version": "../package.json"`, ma renderebbe la versione del bundle dipendente
da un file JS e complicherebbe il bump di `Cargo.toml`. Meglio esplicito + validazione in CI:
un errore di allineamento diventa un job rosso, non una release con versione sbagliata.

### 1.3 Script `scripts/bump-version.mjs`

Comportamento atteso (non implementato in questo piano):

1. Legge la nuova versione da `process.argv[2]`, la valida con `/^\d+\.\d+\.\d+$/`.
2. Aggiorna `package.json` (campo `version`), `src-tauri/tauri.conf.json` (`version`),
   `src-tauri/Cargo.toml` (prima occorrenza di `version = "..."` nella sezione `[package]`, **non**
   le versioni delle dipendenze).
3. Aggiorna `src-tauri/Cargo.lock` in modo deterministico: `cargo check --manifest-path
   src-tauri/Cargo.toml` (rigenera la entry `name = "tombolone"`) oppure
   `cargo update -p tombolone --precise <version>`.
4. Non tocca git: stampa il diff dei quattro file e i comandi successivi da eseguire a mano.
5. Script npm: `"version:bump": "node scripts/bump-version.mjs"`.

Uso: `npm run version:bump -- 1.0.0`.

### 1.4 Validazione in CI

Job dedicato (eseguito **solo** su tag) che fallisce se:

```bash
TAG="${GITHUB_REF_NAME#v}"
PKG=$(node -p "require('./package.json').version")
CONF=$(node -p "require('./src-tauri/tauri.conf.json').version")
CARGO=$(grep -m1 '^version' src-tauri/Cargo.toml | sed -E 's/.*"(.*)".*/\1/')
test "$TAG" = "$PKG" && test "$TAG" = "$CONF" && test "$TAG" = "$CARGO" \
  || { echo "Versione disallineata: tag=$TAG pkg=$PKG conf=$CONF cargo=$CARGO"; exit 1; }
```

---

## 2. Workflow release

### 2.1 Decisione: un solo workflow, tre stadi

Due workflow che reagiscono allo stesso tag creerebbero **due release draft** per lo stesso
`v1.0.0` (o una gara su quale arriva prima). Si tiene **un solo file**: o si rinomina
`build.yml` → `release.yml`, o si mantiene il nome e si aggiungono gli stadi. Raccomandato:
rinominare in `release.yml`, perché il file fa ormai due cose (validazione PR + release su tag).

Stadi:

1. **`gate`** — gira su PR/push main/tag: test, clippy, build frontend, controllo versione (solo
   tag), controllo che il tag punti a un commit contenuto in `main`.
2. **`build`** — matrix (macOS x86_64, macOS aarch64, Windows x64), `needs: gate`,
   `fail-fast: false`. **Non** crea release: produce solo artifact.
3. **`release`** — `needs: build`, `if: startsWith(github.ref, 'refs/tags/v')`, scarica tutti gli
   artifact e crea **una** draft release con `gh`.

Questa separazione elimina la race fra i tre job della matrix e rende la release un evento unico
e ispezionabile.

### 2.2 Perché non far creare la release a `tauri-action` in ogni job

Con `tagName` impostato, ogni job della matrix tenta di creare/trovare la release. Funziona
finché non cambia l'ordine di arrivo o la versione dell'action: è un comportamento implicito.
Pre-creare la draft in un job unico e caricarci gli artefatti è deterministico e consente il
`releaseBody` da file.

`tauri-action` resta utile per il **build** (`args: --target ... --bundles ...`) e per la firma,
ma senza `tagName`/`releaseName`.

### 2.3 Scheletro YAML

```yaml
name: release

on:
  push:
    tags: ["v*.*.*"]
  workflow_dispatch:
    inputs:
      dry_run:
        description: "Solo build, nessuna release"
        type: boolean
        default: true
      draft:
        description: "Crea la release in bozza invece di pubblicarla"
        type: boolean
        default: false

permissions:
  contents: write      # creare la release draft e caricare asset

concurrency:
  group: release-${{ github.ref }}
  cancel-in-progress: false

jobs:
  gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }        # serve la storia per il controllo merge-base
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run test:run
      - run: npm run build
      - name: Versione allineata al tag
        if: startsWith(github.ref, 'refs/tags/v')
        run: ./scripts/check-version.sh "${{ github.ref_name }}"
      - name: Il tag è su un commit di main
        if: startsWith(github.ref, 'refs/tags/v')
        run: git merge-base --is-ancestor "$GITHUB_SHA" origin/main
      - uses: dtolnay/rust-toolchain@stable
      - uses: swatinem/rust-cache@v2
        with: { workspaces: "./src-tauri -> target" }
      - run: cargo test --manifest-path src-tauri/Cargo.toml
      - run: cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings

  build:
    needs: gate
    strategy:
      fail-fast: false
      matrix:
        include:
          - platform: macos-latest
            target: x86_64-apple-darwin
            bundles: dmg
          - platform: macos-latest
            target: aarch64-apple-darwin
            bundles: dmg
          - platform: windows-latest
            target: ""
            bundles: nsis,msi
    runs-on: ${{ matrix.platform }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - uses: dtolnay/rust-toolchain@stable
      - if: matrix.target != ''
        run: rustup target add ${{ matrix.target }}
      - uses: swatinem/rust-cache@v2
        with: { workspaces: "./src-tauri -> target" }
      - run: npm ci
      - run: npm run build
      - uses: tauri-apps/tauri-action@v0
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          APPLE_CERTIFICATE: ${{ secrets.APPLE_CERTIFICATE }}
          APPLE_CERTIFICATE_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}
          APPLE_SIGNING_IDENTITY: ${{ secrets.APPLE_SIGNING_IDENTITY }}
          APPLE_ID: ${{ secrets.APPLE_ID }}
          APPLE_PASSWORD: ${{ secrets.APPLE_PASSWORD }}
          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
        with:
          args: ${{ matrix.target != '' && format('--target {0} --bundles {1}', matrix.target, matrix.bundles) || format('--bundles {0}', matrix.bundles) }}
          # NIENTE tagName/releaseName: la release la crea il job `release`.
      - uses: actions/upload-artifact@v4
        with:
          name: tombolone-${{ matrix.platform }}-${{ matrix.target || 'x64' }}
          if-no-files-found: error
          retention-days: 14
          path: |
            src-tauri/target/**/release/bundle/dmg/*.dmg
            src-tauri/target/**/release/bundle/nsis/*.exe
            src-tauri/target/**/release/bundle/msi/*.msi

  release:
    needs: build
    if: startsWith(github.ref, 'refs/tags/v') && inputs.dry_run != true
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/download-artifact@v4
        with: { path: artifacts, merge-multiple: false }
      - name: Normalizza nomi
        # Nel workflow implementato i nomi sono già canonici (Tombolone-<versione>-macos-<arch>.dmg,
        # …-windows-x64-setup.exe, …-windows-x64.msi) perché ogni job della matrix rinomina in `dist/`
        # prima dell'upload: non serve uno script separato.
        run: ls -la artifacts
      - name: Crea release
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          # `--draft` entra solo se richiesto (§2.5): l'array di argomenti evita `eval`.
          args=(--title "Tombolone ${GITHUB_REF_NAME#v}" --notes-file .github/release-notes.md)
          if [[ "${{ steps.mode.outputs.draft }}" == "true" ]]; then
            args=(--draft "${args[@]}")
          fi
          gh release create "$GITHUB_REF_NAME" "${args[@]}" \
            artifacts/**/*.dmg artifacts/**/*.exe artifacts/**/*.msi
```

### 2.4 Scelte puntuali

- **Architetture macOS separate** (x86_64 + aarch64) invece di `universal-apple-darwin`: il
  pacchetto universale raddoppia il peso (~5,5 MB → ~11 MB) e richiede entrambi i target; l'utente
  finale scarica solo quello che gli serve. Se in futuro si vuole un solo DMG, si aggiunge un job
  con `--target universal-apple-darwin` e si eliminano i due separati.
- **`fetch-depth: 0`** solo nel `gate`: serve `origin/main` per il controllo merge-base.
- **`concurrency`** per tag: evita due run sovrapposte sullo stesso tag (re-push forzato).
- **`fail-fast: false`**: se Windows fallisce, i due macOS devono comunque produrre gli artefatti
  per la diagnosi.
- **`retention-days: 14`**: gli artifact sono temporanei, la release è permanente.
- **`permissions: contents: write`** a livello di workflow, non di job, così `release` può
  scrivere; nessun altro permesso.

### 2.5 Draft o pubblicata: default pubblicata

Regola: **al push di un tag `v*.*.*` la release viene pubblicata subito**, senza editare il codice.
Diventa draft solo per una scelta esplicita:

| Meccanismo | Ambito | Valori |
|---|---|---|
| variabile di repository `RELEASE_DRAFT` (Settings → Actions → Variables) | tutte le release successive | `true` = draft; assente, vuota o altro = pubblicata |
| input `draft` di `workflow_dispatch` | solo quel run | default `false`; **prevale** sulla variabile |

Il calcolo sta in uno step dedicato (`id: mode`, env `INPUT_DRAFT` / `REPO_DRAFT`): scrive
`draft=true|false` in `GITHUB_OUTPUT` e riassume tipo e motivo in `GITHUB_STEP_SUMMARY`. Lo step
che crea la release costruisce un array di argomenti e aggiunge `--draft` solo se richiesto: nessuna
espressione inline e nessun `eval`.

```bash
# tutte le release draft, finché la variabile esiste
github_repo=Paliddo86/tombolone
gh variable set RELEASE_DRAFT --body true --repo "$github_repo"
gh variable delete RELEASE_DRAFT --repo "$github_repo"   # torna al default: pubblicata

# una singola release draft, a mano (il tag deve già esistere su origin)
gh workflow run release.yml -f tag=v1.0.0 -f dry_run=false -f draft=true --repo "$github_repo"
```

Conseguenza sul banner di aggiornamento dell'app: l'app confronta la propria versione con l'ultima
release **non-draft**, quindi una bozza non è visibile agli utenti finché non viene pubblicata.

---

## 3. Release notes

### 3.1 Conventional Commits

Adottare il prefisso nei messaggi (`feat:`, `fix:`, `perf:`, `docs:`, `chore:`, `refactor:`,
`test:`). Il changelog si genera raggruppando i subject dei commit fra il tag precedente e quello
nuovo, senza dipendenze pesanti:

```bash
PREV=$(git describe --tags --abbrev=0 "$GITHUB_REF_NAME^" 2>/dev/null || echo "")
RANGE=${PREV:+$PREV..}$GITHUB_REF_NAME
git log --no-merges --pretty='%s' "$RANGE" | grep -E '^(feat|fix|perf)' | sed 's/^/- /'
```

Nessun `standard-version`/`semantic-release`: il progetto ha una release per volta, gestita a mano.

### 3.2 Template `.github/release-notes.md`

```markdown
## Tombolone {{VERSION}}

Tabellone di tombola per macOS e Windows, con finestra di proiezione su secondo monitor.

### Novità
-

### Correzioni
-

### Miglioramenti
-

### Requisiti
- macOS 11 o successivo (Intel o Apple Silicon)
- Windows 10/11 con WebView2 (incluso in Windows 11 e nelle installazioni aggiornate)

### Installazione
- **macOS**: aprire il `.dmg`, trascinare Tombolone in Applicazioni.
  Build non firmata: al primo avvio `clic destro → Apri` (oppure
  `xattr -dr com.apple.quarantine /Applications/Tombolone.app`).
- **Windows**: eseguire `Tombolone_<version>_x64-setup.exe` (installazione per-utente, nessun
  privilegio admin richiesto).

### Note
- Applicazione completamente offline: nessun dato lascia il computer.
- `{{SIGNED}}` (sostituito in automatico con "Build firmata e notarizzata" o "Build non firmata:
  Gatekeeper/SmartScreen possono mostrare un avviso").
```

La draft va **rivista a mano** prima di pubblicare: titolo, sezione Novità, eventuali limiti noti.

---

## 4. Firma e notarizzazione macOS (opzionale ma raccomandata)

### 4.1 Differenza sostanziale

- **ad-hoc** (`codesign -s -`, quella usata da `build:mac`): serve solo a evitare alcuni errori
  locali; **non** è una firma riconosciuta, **non** va distribuita.
- **Developer ID Application** + notarizzazione: Gatekeeper apre l'app senza avvisi.

### 4.2 Secret necessari (Settings → Secrets and variables → Actions)

| Secret | Contenuto |
|---|---|
| `APPLE_CERTIFICATE` | certificato `.p12` esportato, base64 (`base64 -i cert.p12 \| pbcopy`) |
| `APPLE_CERTIFICATE_PASSWORD` | password del `.p12` |
| `APPLE_SIGNING_IDENTITY` | es. `Developer ID Application: Nome Cognome (TEAMID1234)` |
| `APPLE_ID` | Apple ID dell'account sviluppatore |
| `APPLE_PASSWORD` | **app-specific password**, non la password dell'account |
| `APPLE_TEAM_ID` | Team ID di 10 caratteri |

Tutti e sei devono essere presenti: se ne manca uno, la notarizzazione fallisce. Per questo la
pipeline deve restare **condizionale**: i secret sono già passati come env a `tauri-action` e, se
assenti, Tauri produce semplicemente una build non firmata (comportamento attuale, corretto).

### 4.3 Verifica dopo il download

```bash
codesign -dv --verbose=2 /Applications/Tombolone.app      # Authority = Developer ID Application
spctl -a -vv /Applications/Tombolone.app                  # accepted, source=Notarized Developer ID
xcrun stapler validate /Applications/Tombolone.app        # The validate action worked
```

Se `spctl` dice `rejected`, la release non è pronta per il pubblico: si tiene in draft.

---

## 5. Firma Windows (estensione futura, non blocca la 1.0.0)

- Opzioni: **Azure Trusted Signing** (economico, richiede account Azure e verifica identità) o
  certificato **EV** su token/HSM.
- Secret indicativi: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`,
  `AZURE_CODE_SIGNING_ACCOUNT`, `AZURE_CERTIFICATE_PROFILE`.
- Impatto: senza firma, SmartScreen mostra "Windows ha protetto il PC" → l'utente deve scegliere
  "Ulteriori informazioni → Esegui comunque". Va scritto esplicitamente nelle note di release.
- Non inserire questa parte nel primo tag: aggiunge superficie di errore senza bloccare nulla.

---

## 6. Prima release 1.0.0 — procedura passo-passo

> **Vincolo esplicito**: il tag `v1.0.0` **non** va creato finché l'utente non verifica l'app
> buildata in locale e dà il via. Nessun agente deve creare il tag.

1. **Verifica locale** (macOS): `npm run build:mac`, aprire `build/mac/Tombolone.app`, provare
   estrazione, undo, reset, storico 6, apertura proiezione su secondo monitor, logo, temi.
2. **Screenshot** per il README: **fatto** — `docs/screenshots/control.png` e
   `docs/screenshots/projection.png` (stato dimostrativo dev `?mock=1`); da rifare solo se cambia la UI.
3. **Chiusura documentazione**: `README.md` con screenshot, `LICENSE` (**fatto**: PolyForm
   Noncommercial 1.0.0), `CHANGELOG.md` con la sezione `1.0.0`.
4. **Bump versione**: `npm run version:bump -- 1.0.0` → verifica diff dei 4 file.
5. **Commit**: `chore(release): 1.0.0`.
6. **Verifica finale in locale**: `cargo test`, `npm run test:run`, `cargo clippy -- -D warnings`,
   `npm run build`.
7. **Push del commit** su main: `git push origin main`.
8. **Tag annotato** (dopo il push del commit, non prima):
   ```bash
   git tag -a v1.0.0 -m "Tombolone 1.0.0"
   git push origin v1.0.0
   ```
9. **CI**: attendere `gate` → `build` (2 macOS + 1 Windows) → `release`.
10. **Revisione della release solo se è draft**: aprire la release (*Draft*) su GitHub, controllare
    note, nomi file, dimensioni. Con `RELEASE_DRAFT` assente o `false` la release è già pubblicata:
    in quel caso la revisione va fatta **prima** del push del tag.
11. **Test degli artefatti su macchina pulita** (o almeno su un secondo profilo utente):
    installazione, primo avvio, persistenza dopo riavvio.
12. **Pubblicazione (solo se draft)**: `gh release edit v1.0.0 --draft=false` (o pulsante "Publish
    release"). Con il default attuale questo passo non serve: la release è già pubblicata.
13. **Post-release**: `git describe --tags` deve dare `v1.0.0`; il README può rimandare all'ultima
    release.

Rollback: se la release è draft, `gh release delete v1.0.0 --yes` la rimuove; poi correggere,
cancellare il tag locale e remoto, rifare. Se è già **pubblicata** vale §7.4 (patch, non storia
riscritta).

---

## 7. Release successive e rollback

### 7.1 Patch (1.0.1), minor (1.1.0), major (2.0.0)

Identico alla procedura §6, con `npm run version:bump -- <versione>` e tag corrispondente. Per le
patch: si parte da `main` aggiornato, si aggiunge la voce in `CHANGELOG.md`, si ripete 4→12.

### 7.2 Tag sbagliato, non ancora pushato

```bash
git tag -d v1.0.0            # locale
# correggere, poi ricreare
```

### 7.3 Tag pushato ma release ancora draft

```bash
gh release delete v1.0.0 --yes
git push origin :refs/tags/v1.0.0     # rimuove il tag remoto
git tag -d v1.0.0
# correggere, ricreare tag e push
```

### 7.4 Release pubblicata

Non si riscrive la storia: si pubblica una **patch** (1.0.1) e si marca la precedente come
"deprecata" nelle note. Cancellare un tag già pubblico rompe i download esistenti e i riferimenti
nei link.

---

## 8. Rischi e mitigazioni

| Rischio | Mitigazione |
|---|---|
| Il tag punta a un commit non presente in `main` | `git merge-base --is-ancestor "$GITHUB_SHA" origin/main` nel `gate` |
| Versioni disallineate fra i tre file | step di confronto tag↔file (§1.4), bloccante |
| Due workflow creano due draft per lo stesso tag | un solo workflow con job `release` unico (§2.1) |
| Race fra i tre job della matrix sulla release | la release la crea solo il job `release` dopo `needs: build` |
| Artifact non riproducibili (build diverse a parità di commit) | nota esplicita; per la 1.0.0 si pubblica un solo build per piattaforma, non si confrontano hash |
| Secret mancanti | tutti `APPLE_*` opzionali: la build resta non firmata, la note di release lo dichiara |
| DMG macOS che richiede Finder/AppleScript in CI | se `bundle_dmg.sh` fallisce con `-1712`, fallback documentato: `--bundles app` + `hdiutil` in uno step successivo, oppure pubblicare lo `.app` in `.zip` |
| Cache Rust corrotta | `swatinem/rust-cache` con chiave per target; in caso di errori strani, cancellare la cache da Actions |
| Universal binary raddoppia il peso | si usano due build separate per architettura |
| Release draft pubblicata per errore | `gh release edit <tag> --draft=true` la riporta in draft |
| Release pubblicata per errore (default) | `gh release edit <tag> --draft=true` la nasconde di nuovo; se era già visibile, gli utenti che hanno aggiornato restano aggiornati (accettabile per patch) |

---

## 9. Cosa fa chi

| Attività | Automatizzabile | Chi |
|---|---|---|
| Test, clippy, build frontend | sì | CI (`gate`) |
| Controllo tag == versione | sì | CI |
| Build .dmg / .exe / .msi | sì | CI (`build`) |
| Firma/notarizzazione macOS | sì, se i secret esistono | CI |
| Creazione release + upload artefatti | sì | CI (`release`) |
| Scrittura note di release | parziale (changelog automatico) | umano rivede |
| Decisione "questo è 1.0.0" | no | utente |
| Creazione e push del tag | no | utente (o su sua istruzione esplicita) |
| Test dell'installer su macchina pulita | no | umano |
| Pubblicazione della release (solo se draft) | no | umano |
| Firma Windows | futura | umano configura i secret |

---

## 10. Prerequisiti GitHub

1. **Remote**: `git remote -v` deve mostrare
   `origin https://github.com/Paliddo86/tombolone.git` (fetch e push). Nessuna modifica necessaria.
2. **Workflow permissions**: Settings → Actions → General → "Workflow permissions" =
   *Read and write permissions* (oppure lasciare "Read repository contents" e affidarsi al blocco
   `permissions: contents: write` del workflow, che è il minimo privilegio preferibile).
3. **Actions abilitate** sul repo (Settings → Actions → Allow all actions and reusable workflows).
4. **Branch protection su `main`** (consigliata): richiedere il check del workflow `release` /
   `gate` prima del merge; vietare force-push.
5. **Secret**: Settings → Secrets and variables → Actions → *New repository secret* per ogni
   `APPLE_*` (facoltativi). Nessun secret va committato.
6. **Environment `release`** (opzionale): per richiedere approvazione manuale prima del job che
   crea la release pubblica.
7. **Tag protection** (opzionale): Settings → Tags → regola `v*` per impedire cancellazioni
   accidentali.

---

## 11. Stima e ordine di esecuzione

| # | Attività | Stima |
|---|---|---|
| 1 | `scripts/bump-version.mjs` + `scripts/check-version.sh` | 45 min |
| 2 | Refactor `build.yml` → `release.yml` con `gate` / `build` / `release` | 60–90 min |
| 3 | `.github/release-notes.md` + `scripts/normalize-artifacts.sh` | 30 min |
| 4 | Prova a secco via `workflow_dispatch` (`dry_run: true`, `tag: v0.1.0`) | 45 min |
| 5 | Sistemazione README/CHANGELOG/LICENSE | 30 min |
| **Totale** | | **~3–4 ore** |

Ordine consigliato: 1 → 2 → 3 → 4 (con tag di prova **non** definitivo) → 5. Il tag `v1.0.0`
resta l'ultimo atto, su decisione dell'utente.

---

## 12. Checklist finale

Automatizzato (implementato nel workflow):

- [x] `git remote -v` verificato, `origin` corretto (`https://github.com/Paliddo86/tombolone.git`)
- [x] `scripts/bump-version.mjs` allinea package.json, tauri.conf.json, Cargo.toml, Cargo.lock
- [x] `scripts/check-version.sh` usato dal `gate` e bloccante
- [x] workflow unico `release.yml` (nessun secondo workflow che crei release)
- [x] `gate` esegue test frontend, cargo test, clippy, build frontend, versione, merge-base
- [x] `build` matrix: macOS x86_64, macOS aarch64, Windows nsis+msi (`fail-fast` attivo: se una
      piattaforma fallisce la release non sarebbe completa)
- [x] `build` non crea release (nessun `tagName`; DMG creato con `hdiutil`, niente `bundle_dmg.sh`)
- [x] `release` crea **una** release con `gh release create`, nomi artefatti canonici, `--draft`
      solo con `RELEASE_DRAFT=true` o input `draft=true` (default: pubblicata, riepilogo nel run)
- [x] `permissions: contents: write` solo sul job `release`, `concurrency` per ref
- [x] note di release generate da `docs/release-notes-template.md` con avviso firma condizionale
- [x] secret `APPLE_*` documentati e opzionali (no-op se assenti)
- [x] prova a secco senza tag: `workflow_dispatch` con `dry_run: true`

Manuale (resta all'utente):

- [ ] creare il tag `v1.0.0` (dopo aver provato l'app buildata in locale) — **non ancora creato**
- [ ] creare i secret `APPLE_*` se si vuole la firma/notarizzazione
- [ ] lanciare la prova a secco reale con `workflow_dispatch` e controllare gli artifact
- [ ] verificare gli installer (macOS e Windows) su macchina pulita
- [ ] rivedere la release — se draft, pubblicarla con `gh release edit v1.0.0 --draft=false`
- [ ] app 1.0.0 verificata in locale dall'utente
- [x] screenshot nel README (`docs/screenshots/control.png`, `docs/screenshots/projection.png`)
- [ ] `CHANGELOG.md` e `LICENSE` presenti
- [ ] bump a 1.0.0 committato e pushato
- [ ] tag `v1.0.0` creato **solo su via dell'utente**
- [ ] release rivista, installer testato su macchina pulita, release pubblicata (automatico col default)
