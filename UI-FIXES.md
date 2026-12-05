# Piano di modifiche UI — Tombolone

> Documento di piano, nessun codice applicato. Baseline verificata: commit `c52b1b7`, working tree
> pulito, 76 test Rust + 21 test frontend verdi. Prosa in italiano, identificatori/CSS/comandi in
> lingua originale.

---

## 0. Metodo e assunzioni

File letti prima di scrivere il piano: `ControlScreen.tsx`, `ActionBar.tsx`, `DrawForm.tsx`,
`NumberBoard.tsx`, `LastSix.tsx`, `SettingsDrawer.tsx` (+ test), `ProjectionScreen.tsx`,
`ProjectionHeader.tsx`, `src/shared/settings.ts`, `src/styles/app.css`, `src-tauri/src/settings.rs`,
`vite.config.ts`.

Assunzioni dichiarate:

1. **Il form "Estrai il numero" si rimuove del tutto**, non solo nascosto via CSS. L'estrazione
   resta possibile cliccando le celle (sono `<button>`, quindi accessibili anche da tastiera con
   Tab + Invio). Non serve una scorciatoia globale: un `keydown` su `document` entrerebbe in
   conflitto con i campi di testo delle impostazioni (titolo) e richiederebbe guardie fragili.
2. **Non esiste alcun watermark/logo di sfondo** dietro al tabellone: verificato con
   `grep -rn "absolute\|background-image\|opacity"` su `src/renderer/projection` e `src/styles/app.css`.
   L'unico `position: absolute` è il `::after` della spunta. Quindi "il logo come sfondo" che
   l'utente vede è il **logo di fallback (icona app) grande dentro la banda**: va reso più discreto,
   e va garantito che nulla stia dietro al tabellone (già così, si aggiunge solo una nota di verifica).
3. **Tema chiaro = solo `classic`**. `dark` e `high_contrast` restano invariati (tranne l'aggiunta
   del nuovo token `--ring`, necessario perché il focus ring smetta di usare l'accento dorato che
   sul chiaro ha contrasto insufficiente).

---

## 1. Rimuovere la sezione "Estrai il numero"

### Cosa cambia
Sparisce il blocco a destra con input `1–90` e bottone "Estrai". La colonna destra resta composta da
`ActionBar` (Apri/Chiudi proiezione, Annulla ultima, Reset) e `LastSix`. Il footer perde l'hint
"Digita un numero e premi Invio per estrarre".

### File coinvolti
- `src/renderer/control/DrawForm.tsx` → **eliminare**
- `src/renderer/control/parseDrawInput.ts` → **eliminare**
- `src/renderer/control/parseDrawInput.test.ts` → **eliminare** (3 test)
- `src/renderer/control/ControlScreen.tsx` → rimuovere import, `handleDrawSubmit`, `<DrawForm …>`,
  testo dell'hint nel footer

### Dettaglio implementativo
- In `ControlScreen.tsx`: via `import { DrawForm } from "./DrawForm";` (riga 29), via la callback
  `handleDrawSubmit` (righe ~149-160) e il suo uso a riga 254; la callback non è referenziata
  altrove. `mutate` resta usato da `undo`, `reset`, `draw` dal tabellone.
- Footer: sostituire `Digita un numero e premi Invio per estrarre` con
  `Clicca un numero del tabellone per estrarlo` (o rimuovere lo `<span>`: scelta consigliata,
  il footer contiene già lo stato proiezione ed è meno rumoroso).
- Nessuna modifica alla griglia: `NumberBoard` continua a ricevere `onSelect`.
- Nessun listener globale di tastiera: nessuna nuova superficie di bug.

### Test
- `npm run test:run`: il totale scende da **21 a 18** (i 3 test di `parseDrawInput` spariscono con il
  file). Aggiornare eventuali soglie/documentazione che citano 21.
- Manuale: click su cella estrae; Tab fino alla cella + Invio estrae; nessun residuo del form
  (grep `DrawForm` e `parseDrawInput` → 0 occorrenze).

### Rischio
Basso. Unico rischio: perdita della scorciatoia da tastiera "numero + Invio" per chi la usava; è
compensata dai bottoni-cella accessibili. Non introdurre un `document.addEventListener("keydown")`
per recuperarla: sarebbe una cattura globale che intercetta i tasti mentre si scrive il titolo.

---

## 2. Numeri perfettamente centrati nelle celle

### Cosa cambia
Il numero è centrato otticamente e geometricamente in entrambe le viste (controllo e proiezione), a
qualsiasi dimensione.

### File coinvolti
- `src/styles/app.css` → regola `.cell` e `.cell > span`

### Dettaglio implementativo
Oggi `.cell` usa `display: grid; place-items: center` con `line-height: 1` e `padding: 0`: la
centratura è già teorica, ma resta il disallineamento dato da: (a) `border: 1px` che rende il
content box non esattamente quadrato, (b) metrica del font (Inter ha ascendenti/discendenti
asimmetrici) che con `line-height: 1` sposta il blocco di testo di ~1-2 px, (c) `::after` della
spunta che ruba spazio visivo in alto a destra.

Sostituire con una centratura esplicita e stabile:

```css
.cell {
  /* …invariato: aspect-ratio, border, background, color, font-weight… */
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  line-height: 1;
  box-sizing: border-box;
}

.cell > span {
  display: block;
  font-size: var(--digit);
  line-height: 1;              /* il glifo non dipende dall'altezza di riga del contenitore */
  transform: translateY(0.01em); /* compensazione ottica sub-pixel, identica su WebKit/WebView2 */
}
```

Note:
- `transform` solo ottico e sub-pixel (0.01em), non un centraggio "a occhio": **non** usare valori
  come `translateY(-2px)` o `padding-bottom` che divergono con la dimensione della cella.
- `--digit` continua a essere calcolato da `NumberBoard` (`0.5 × cella` proiezione, `0.46 × cella`
  controllo, floor 16 px): nessuna modifica al TSX.
- Rimuovere la spunta (§3) elimina la terza causa di sbilanciamento.

### Test
- Manuale guidato (obbligatorio, jsdom non fa layout): a 1280×720 e 1920×1080, in console:
  `const c=document.querySelector('.cell').getBoundingClientRect(), s=document.querySelector('.cell > span').getBoundingClientRect(); [ (c.top+c.height/2)-(s.top+s.height/2), (c.left+c.width/2)-(s.left+s.width/2) ]`
  → entrambi i valori entro ±1 px. Ripetere su una cella estratta e su `.board--projection`.
- Nessun test automatico affidabile senza browser reale: dichiararlo nel commit.

### Rischio
Basso. Attenzione a non introdurre `overflow: hidden` sul `<span>`: taglierebbe le cifre a font molto
grandi in proiezione.

---

## 3. Rimuovere la spunta (✓) mantenendo lo stato "estratto" inequivocabile

### Cosa cambia
Sparisce il glifo `✓` in alto a destra. Lo stato estratto resta comunicato da **quattro** segnali
ridondanti, di cui due non cromatici.

### File coinvolti
- `src/styles/app.css` → eliminare il blocco `.cell[data-drawn="true"]::after`, aggiungere la marcatura
  sul numero

### Dettaglio implementativo
- Eliminare per intero `.cell[data-drawn="true"]::after { content: "✓"; … }`.
- Mantenere: riempimento pieno invertito (`--drawn-bg` / `--drawn-ink`), bordo interno spesso
  (`box-shadow: inset 0 0 0 3px var(--drawn-ring)`), trama diagonale già presente.
- Aumentare la trama da `rgb(255 255 255 / 7%)` a `rgb(255 255 255 / 12%)` (leggibilità su
  proiettore senza disturbare la cifra).
- Aggiungere un segno non cromatico sotto la cifra, che sostituisce la funzione informativa del ✓:

```css
.cell[data-drawn="true"] > span {
  text-decoration: underline;
  text-decoration-thickness: 0.1em;
  text-underline-offset: 0.22em;
}
```

- `aria-pressed` (controllo) e `aria-label` "estratto"/"ultimo estratto" restano invariati: lo stato
  è già annunciato agli screen reader.
- Contrasto verificato: `#FFF7ED` su `#C2410C` = **4.88:1** (AA testo normale), `#FFF7ED` su
  `#9A3412` = **6.88:1**.

### Test
- Manuale: in scala di grigi (DevTools → Rendering → Emulate vision deficiency / grayscale) le celle
  estratte restano distinguibili dalle vuote per luminanza + sottolineatura + trama.
- jsdom: nessun test utile sul glifo; aggiornare eventuali snapshot/asserzioni che citano `✓`
  (`grep -rn "✓" src` deve restituire 0 dopo la modifica).

### Rischio
Basso. La sottolineatura a celle molto piccole (controllo a 1280×720 ≈ 68 px, cifra ≈ 31 px) è
visibile ma discreta perché in `em`. Se risultasse troppo marcata, ridurre a `0.08em`.

---

## 4. Tema chiaro (`classic`): arancio al posto del verde

### Cosa cambia
Solo il tema `classic`. `dark` e `high_contrast` restano identici, con l'unica aggiunta del token
`--ring` (vedi sotto).

### File coinvolti
- `src/styles/app.css` → blocco `:root, [data-theme="classic"]`, più i selettori che oggi usano
  `var(--accent)` come anello/focus
- `src/assets/app-icon.png` / `assets/icon/app-icon.svg` → **fuori scope** (l'icona resta com'è;
  l'eventuale ri-tinta è una decisione separata)

### Dettaglio implementativo — token proposti

| Token | Attuale (verde) | Nuovo (arancio) | Contrasto verificato |
|---|---|---|---|
| `--brand` | `#0e6b46` | **`#C2410C`** | 5.18:1 su bianco, 4.88:1 su `--on-brand` |
| `--brand-ink` | `#0a5136` | **`#9A3412`** | 7.31:1 su bianco |
| `--on-brand` | `#f7f3e8` | **`#FFF7ED`** | 4.88:1 su `--brand` |
| `--drawn-bg` | `#0e6b46` | **`#C2410C`** | — |
| `--drawn-ink` | `#f7f3e8` | **`#FFF7ED`** | 4.88:1 su `--drawn-bg` |
| `--drawn-ring` | `#0a5136` | **`#7C2D12`** | 8.76:1 su `--app-bg` |
| `--accent` | `#e8b33a` | **invariato** (decorativo: bordo banda, glow) | 9.11:1 su testo scuro |
| `--ring` (nuovo) | — | **`#9A3412`** | 6.83:1 su `--app-bg` |
| `--hover-bg` | `#f1ecdd` | **`#FBEDE2`** (caldo, coerente) | testo invariato |
| `--projection-header-bg` | `#efe7d2` | **`#F7E8D8`** (opzionale, più caldo) | decorativo |

Perché non un arancio più acceso: `#FF7A00` con testo bianco è **≈2.6:1** e `#D9480F` su bianco
**4.3:1**, entrambi sotto AA. `#C2410C` con `#FFF7ED` è **4.88:1** e resta leggibile a distanza.
Non usare `#DE6B12` su bianco (3.38:1).

Modifiche ai selettori che usano l'accento come indicatore di stato (obbligatorie, altrimenti il
focus ring resta dorato su fondo chiaro con contrasto 1.79:1):

- `.btn:focus-visible, .icon-button:focus-visible, .credit-link:focus-visible, .field-input:focus-visible, .tab:focus-visible` → `outline: 3px solid var(--ring)`
- `button.cell:focus-visible` → `outline: 3px solid var(--ring)`
- `.cell[data-last="true"]` → anello esterno `0 0 0 3px var(--ring)` (in proiezione `0 0 0 4px var(--ring)` + glow invariato)
- `.last-six-slot[data-last="true"]` → `box-shadow: 0 0 0 3px var(--ring)`
- Aggiungere `--ring` anche agli altri temi: `dark` → `#E8B33A`, `high_contrast` → `#FFD400`
  (così i selettori restano unici e il comportamento non cambia).

Nota: `accent-[var(--brand)]` sui radio in `SettingsDrawer.tsx` (2 punti) e `.credit-link`,
`.tab[aria-selected]`, `.toast`, `.last-six-slot[data-last]`, `.theme-option[data-selected]`,
`.logo-preview` usano già i token: **nessuna modifica ai TSX**.

### Test
- Contrasto: script già usato in fase di piano (formula WCAG 2.1) sui token; documentare i valori nel
  commit.
- Manuale: controllo e proiezione in tema chiaro; verificare leggibilità del numero bianco su arancio
  a 6-8 m simulando lo zoom del proiettore.
- `npm run test:run` non tocca i token: resta verde.

### Rischio
Medio-basso. Il rischio è "arancio troppo chiaro = testo illeggibile": mitigato dai valori sopra.
Secondo rischio: `--accent` dorato usato in `border-bottom` della banda proiezione resta a basso
contrasto sul chiaro (1.8:1) — è un elemento decorativo, non informativo: **accettato**, ma se si
vuole rigore usare `--brand` per quel bordo.

---

## 5. Proiezione: banda titolo+logo sopra il tabellone, layout robusto

### Cosa cambia
Nessuna sovrapposizione (già così): la banda è una riga reale. Si rende esplicito e si irrobustisce il
layout perché regga le combinazioni "solo titolo", "solo logo", "nessuno dei due" (§6). Il logo di
fallback diventa più discreto.

### File coinvolti
- `src/renderer/projection/ProjectionScreen.tsx`
- `src/renderer/projection/ProjectionHeader.tsx`
- `src/styles/app.css` → `.projection-root`, `.projection-header`, `.projection-logo--app`,
  `.projection-stage`

### Dettaglio implementativo
- `ProjectionScreen`: sostituire la griglia a 3 righe con **flex column** (regge 0, 1 o 2 figli senza
  righe vuote):
  ```css
  .projection-root { display: flex; flex-direction: column; height: 100%; overflow: hidden; }
  .projection-header { flex: 0 0 auto; }
  .projection-banner { flex: 0 0 auto; }
  .projection-stage { flex: 1 1 auto; min-height: 0; overflow: hidden; }
  ```
  Nel TSX rimuovere le classi `grid grid-rows-[auto_auto_minmax(0,1fr)]` e lasciare
  `projection-root` + `h-full overflow-hidden` (le classi Tailwind non servono più).
- `ProjectionHeader`: props `showTitle` e `showLogo`; se entrambe false restituire `null` (nessuna
  banda, nessun bordo: il tabellone prende tutto). Classi condizionali:
  `projection-header--title-only` (una colonna, logo assente) e `projection-header--logo-only`
  (una colonna, `justify-items: end`).
- Logo di fallback più discreto (nessun watermark esiste: questo è il "logo come sfondo" percepito):
  ```css
  .projection-logo--app { height: 78%; opacity: 0.72; }
  ```
  Il logo custom resta a piena opacità (è una scelta esplicita dell'utente).
- Garanzia "nulla dietro al tabellone": `.projection-stage` non deve avere `position: relative` né
  figli assoluti; nessun `::before/::after` nella banda o nello stage. Il piano non introduce
  watermark.

### Test
- jsdom (`// @vitest-environment jsdom` in testa al nuovo file
  `src/renderer/projection/ProjectionHeader.test.tsx`): con `showTitle=false` non esiste l'heading;
  con `showLogo=false` non esiste l'immagine; con entrambe false il componente restituisce `null`
  (container vuoto).
- Manuale: modalità finestra ridimensionabile (800×600, 1280×720), modalità schermo intero,
  1920×1080 e 4K. Verificare che il tabellone sia completo, centrato e senza scroll, e che la banda
  non si sovrapponga mai.

### Rischio
Basso. Il cambio grid→flex è l'unico punto da verificare con attenzione: se il tabellone dovesse
risultare più basso del previsto, il colpevole è `min-height: 0` mancante su `.projection-stage`.

---

## 6. Nuove impostazioni: nascondere titolo e logo in proiezione

### Cosa cambia
Due interruttori indipendenti: `show_title` e `show_logo` (default `true`). Effetto immediato in
proiezione, persistiti come gli altri campi.

### File coinvolti
- `src-tauri/src/settings.rs` → struct, `Default`, `validate`, test
- `src/shared/settings.ts` → `Settings`, `DEFAULT_SETTINGS`, `isSameSettings`
- `src/shared/settings.test.ts` → nuovo test su `isSameSettings`/default
- `src/renderer/control/SettingsDrawer.tsx` → sezione "Proiezione", due checkbox
- `src/renderer/control/SettingsDrawer.test.tsx` → test dei due toggle
- `src/renderer/projection/ProjectionScreen.tsx` + `ProjectionHeader.tsx` → passaggio props
- `README.md`, `PLAN.md` → documentazione

### Dettaglio implementativo
Rust (`settings.rs`):
```rust
pub struct Settings {
    // …campi esistenti…
    /// Mostra il titolo nella banda della proiezione (default: true).
    pub show_title: bool,
    /// Mostra il logo nella banda della proiezione (default: true).
    pub show_logo: bool,
}
```
- `Default` → `show_title: true, show_logo: true`.
- Il container ha già `#[serde(default)]`: i `settings.json` esistenti senza le chiavi vengono
  riempiti con i valori di `Settings::default()` → **true**. Va verificato con un test dedicato
  (serde usa il `Default` del tipo, non `bool::default()`).
- `validate()` deve copiare i due campi nella struct di ritorno (altrimenti vengono azzerati a ogni
  salvataggio: è il bug più facile da introdurre).
- `sanitize_for_load` non li tocca.

TypeScript (`src/shared/settings.ts`):
- `show_title: boolean; show_logo: boolean;` in `Settings`
- `DEFAULT_SETTINGS` → `true`, `true`
- `isSameSettings` → aggiungere i due confronti

UI (`SettingsDrawer`, sezione "Proiezione", sotto i radio della modalità):
- Due checkbox (classe `theme-option` per coerenza visiva, `accent-[var(--brand)]`), salvataggio
  immediato come `changeProjectionMode`:
  `onSave({ ...settings, show_title: checked })`
- Label: "Mostra titolo nella proiezione", "Mostra logo nella proiezione".
- Hint: "Se disattivi entrambi, il tabellone occupa tutto lo schermo."

Proiezione:
- `ProjectionHeader` riceve `showTitle` / `showLogo`, applica §5.
- `ProjectionScreen` passa `settings.show_title` / `settings.show_logo`.
- `useSettings` in proiezione è già sottoscritto a `settings:changed`: l'effetto è immediato, nessun
  nuovo evento.

### Test
- Rust (4 nuovi, atteso **80** totali):
  `show_title_and_show_logo_default_to_true`,
  `legacy_settings_without_visibility_flags_keep_them_visible` (JSON senza chiavi → true),
  `visibility_flags_roundtrip` (false/false), `validate_preserves_visibility_flags`.
- FE (atteso **~24** totali dopo §1 e §5): toggle nel drawer chiama `onSave` con il campo giusto;
  `isSameSettings` considera i flag; `ProjectionHeader` condizionale (3 casi).
- Manuale: disattivare titolo → solo logo a destra; disattivare logo → solo titolo; entrambi →
  tabellone a tutto schermo; riaprire l'app → impostazioni ricordate.

### Rischio
Medio. Tre punti d'attenzione: (a) `validate()` che dimentica i campi, (b) serde `default` su
container (verificare il test legacy), (c) banda vuota che resta come riga `auto` — evitata dal
ritorno `null` + flex column.

---

## 7. Ordine di esecuzione (commit atomici)

| # | Commit | Contenuto |
|---|---|---|
| 1 | `refactor: rimuove il form di estrazione mantenendo il click sul tabellone` | §1: elimina `DrawForm`, `parseDrawInput` + test, aggiorna `ControlScreen`, footer |
| 2 | `style: celle centrate senza spunta e tema chiaro arancione` | §2 + §3 + §4 in un solo passaggio CSS/token, verifica contrasti |
| 3 | `feat: opzioni per nascondere titolo e logo nella proiezione` | §5 + §6: settings Rust/TS, drawer, header condizionale, flex column, test |

Perché quest'ordine: §2/§3/§4 toccano tutte `app.css` (un solo passaggio evita conflitti e permette
una verifica visiva unica), mentre §5/§6 richiedono modifiche coordinate TSX + Rust + test.

Chiusura: aggiornare `README.md` (feature + nuove opzioni, rimozione del form), `PLAN.md` §15,
rigenerare `build/mac` con `npm run build:mac` e rifare gli screenshot quando l'app sarà aperta.
**Fatto**: gli screenshot sono in `docs/screenshots/` (`control.png` a 1440×900, `projection.png` a
1920×1080) e sono generati in sviluppo con lo stato dimostrativo `?mock=1`
(`src/renderer/shared/devMock.ts`, escluso dal bundle di produzione).

---

## 8. Criteri di accettazione

- [ ] `grep -rn "DrawForm\|parseDrawInput" src` → 0 occorrenze; nessun input "Estrai un numero" in UI
- [ ] `grep -rn "✓" src` → 0 occorrenze
- [ ] Celle estratte distinguibili in scala di grigi (fill + trama + sottolineatura + bordo)
- [ ] Numeri centrati entro ±1 px (misura console) in controllo e proiezione, incluso l'ultimo
- [ ] Tema chiaro arancione: `--brand` `#C2410C`, `--on-brand` `#FFF7ED` (≥4.5:1), focus ring con
      contrasto ≥3:1 sul fondo
- [ ] `dark` e `high_contrast` visivamente invariati (a parte `--ring` che mantiene i colori attuali)
- [ ] Titolo e logo sempre **sopra** il tabellone, mai sovrapposti; nessun watermark dietro
- [ ] Logo di fallback attenuato (`opacity ≈ 0.72`)
- [ ] `show_title` / `show_logo`: default true, persistiti, retrocompatibili, effetto immediato
- [ ] Entrambi disattivati → nessuna banda vuota, tabellone a tutto schermo
- [ ] Zero scroll a 800×600, 1280×720, 1920×1080, 4K (controllo e proiezione)
- [ ] `cargo test` ≈ 80 verdi, `npm run test:run` ≈ 24 verdi, clippy pulito, `npm run build` ok
- [ ] Nessuna regressione su: persistenza partita, apertura/chiusura proiezione, temi, logo custom,
      capabilities minime

---

## 9. Cosa NON toccare

- `src-tauri/src/game.rs`, `game_persist.rs`, `persist.rs`: stato partita, `rev`, `.bak`
- `src-tauri/src/commands.rs`, `windows.rs`, `monitor.rs`: IPC, aperture finestre, multi-monitor
- `src-tauri/src/logo.rs`: pipeline import/clear/data URL
- `src-tauri/capabilities/*`: principio del minimo privilegio
- `.github/workflows/release.yml`, `scripts/*`: pipeline di release
- Icona/branding (`assets/icon`, `src-tauri/icons`): l'arancio riguarda l'interfaccia, non il marchio
- Hit target esistenti (≥48/56 px) e `useFocusTrap`

---

## 10. Stima e modalità di esecuzione

Stima totale: **2,5–4 h** di lavoro effettivo.
- §1 rimozione form: 20–30 min
- §2/§3 centratura + spunta: 30–45 min
- §4 token arancio + verifica contrasti: 30–45 min
- §5/§6 impostazioni + header robusto + test: 1–1,5 h
- Verifiche finali, README/PLAN, rebuild: 30–40 min

**Raccomandazione: un solo worker in un unico giro**, con i 3 commit atomici della §7. Le modifiche
sono localizzate e sequenziali (stesso file `app.css` per §2-§4, stessi 2 file per §5-§6): spezzare
in due giri aggiungerebbe solo overhead di riavvio senza ridurre il rischio. Spezzare ha senso solo
se il worker incontra una regressione di layout sulla proiezione: in quel caso fermarsi dopo il
commit 2 e ripartire con contesto pulito sul §5/§6.

---

## Stato implementazione

Implementato in 4 commit atomici (ordine §7 del piano, con la separazione richiesta tra centratura e
tema), da `c52b1b7`:

| Commit | Contenuto |
|---|---|
| `1f5e634` `refactor: rimuovi il form "Estrai il numero" dalla schermata di controllo` | §1 — eliminati `DrawForm.tsx`, `parseDrawInput.ts` e i suoi 3 test (FE 21 → 18); comandi + storico in una fascia orizzontale, tabellone a piena altezza; footer "Clicca un numero del tabellone per estrarlo"; nessuna scorciatoia globale (come da §1 assunzione 1) |
| `5021f0e` `fix: numeri centrati e stato estratto senza spunta` | §2 + §3 — `.cell` da `grid/place-items` a `flex` + `line-height: 1` + `translateY(0.01em)` sul glifo, `box-sizing: border-box`; rimosso `::after` con `✓` e `position: relative` (nessun `position: absolute` in `app.css`); trama al 12% e sottolineatura del numero (`0.1em`, offset `0.22em`); `aria-pressed`/`aria-label` invariati |
| `8a4eaef` `feat: tema chiaro arancio con token accessibili` | §4 — tema `classic` arancio (`#C2410C` / `#9A3412` / `#FFF7ED`), nuovo token `--ring` (`#9A3412` chiaro, `#E8B33A` scuro, `#FFD400` alto contrasto) usato da focus-visible, anello ultimo estratto e slot last-six; dark/high contrast invariati a parte `--ring` |
| `9ba8490` `feat: proiezione - header sopra il tabellone e toggle titolo/logo` | §5 + §6 — `.projection-root` da grid a flex column, header/banner `flex: 0 0 auto`, stage `flex: 1 1 auto` + `min-height: 0`; `ProjectionHeader` con `showTitle`/`showLogo` e `null` se entrambi off (varianti `--title-only`/`--logo-only`); logo di fallback `height: 78%; opacity: 0.72`; settings `show_title`/`show_logo` (Rust + TS, default true, serde default, copiati in `validate`), checkbox nel drawer con effetto immediato |

### Verifiche eseguite

- Rust: **80 test** (4 nuovi: default true, legacy senza chiavi, roundtrip false/false, `validate` che
  preserva i flag). `cargo clippy --all-targets -- -D warnings` pulito.
- Frontend: **27 test** (5 file): 4 su `ProjectionHeader` (titolo+logo, solo logo, solo titolo, `null`),
  3 sul drawer (presenza/`onSave`/flag persistiti), 2 su `isSameSettings`/default; rimossi i 3 test del
  parser del form.
- Runtime (app dev, macOS 1920×1080):
  - controllo: **0 text field** nel DOM (form sparito), tabellone a piena larghezza (1248 px) con celle
    63×64 px a 1280×860 (cifre ≈29 px, sopra la soglia di 28);
  - proiezione a 1344×756 con flag legacy assenti: header presente (1344×106) sopra il tabellone;
  - proiezione con `show_title=false` + `show_logo=false`: **nessuna banda**, stage da 601 → 695 px,
    celle 74×75, scroll area == viewport (zero scroll).
- Contrasti (WCAG 2.1, calcolati): `#FFF7ED` su `#C2410C` 4.88:1; su `#9A3412` 6.88:1; `--brand` su
  bianco 5.18:1; `--ring` su `--app-bg` 6.83:1; `--drawn-ring` su `--app-bg` 8.76:1.

### Non verificato automaticamente (richiede un browser reale)

- **Centratura ottica ±1 px**: jsdom non fa layout e l'albero di accessibilità non espone il `span`
  interno delle celle, quindi la misura `(centroCella − centroGlifo)` va fatta in DevTools con lo
  snippet del §2 (`getBoundingClientRect` di `.cell` e `.cell > span`). Il CSS implementa la
  compensazione `translateY(0.01em)` prevista dal piano.
- **Scala di grigi / daltonismo** e leggibilità a 6–8 m: da fare a occhio su proiettore.

### Aggiornamenti successivi (segnalazioni utente)

- **Header in banda**: la banda `grid` senza `overflow` cresceva sull'altezza intrinseca dell'icona
  (1024 px) e titolo/logo finivano sopra il tabellone. Ora è una griglia `minmax(0,1fr) auto
  minmax(0,1fr)` con altezza `clamp(56px, 9vh, 140px)` e `overflow: hidden`: **titolo centrato**
  rispetto alla finestra (colonna centrale, `text-align: center`), logo a destra (`justify-self:
  end`), ellipsis invariato.
- **Palette proiezione**: nero/bianco/arancio indipendente dal tema del controllo (token sovrascritti
  in `.projection-root`).
- **Nota single-monitor**: il banner è diventato una nota discreta in fondo alla finestra (font
  `clamp(10px, 1.2vmin, 14px)`, testo al 55%, nessun bordo/fondo, `pointer-events: none`, 18 px di
  altezza) invece di una banda colorata sopra il tabellone.
- **Cella estratta (rifinitura su richiesta utente)**: il riempimento è ora **pieno arancio chiaro**
  (`#FB923C`) con numero quasi nero (`#1A1207`, contrasto **8.19:1**, AAA per testo grande) e bordo
  interno `#9A3412` (3.23:1 sul riempimento). Rimosse la trama diagonale e la sottolineatura sotto
  il numero; i segnali non cromatici sono **peso 900 del numero** e **bordo interno a 4 px circa**.
  L'anello dell'ultimo estratto e `aria-pressed` restano invariati. Stessi token nella proiezione
  (su fondo nero: riempimento 9.28:1 rispetto allo sfondo, bordo `#7C2D12` a 4.14:1 sul pieno).
  Tema scuro: stesso arancio chiaro con testo scuro; tema alto contrasto: giallo `#FFD400` con
  numero nero (14.67:1), invariato.
- **Chiusura app**: chiudere la finestra di controllo termina il processo e chiude la proiezione.

### fix: logo custom sempre contenuto nell'header della proiezione

- **Sintomo**: con un logo custom il logo si ingigantiva in proiezione (es. 1024×1024 → 323×323,
  tagliato dall'`overflow: hidden` della banda).
- **Causa**: `.projection-header` era `display: grid` con `height: clamp(...)` ma **senza
  `grid-template-rows`**: la riga implicita restava indefinita, quindi `height: 100%` su
  `.projection-logo-slot` (e poi sull'`img`) si risolveva ad `auto`; l'immagine prendeva la larghezza
  massima disponibile (`max-width: 24vw`) e superava l'altezza della banda.
- **Fix**: altezza della banda in `--header-h` + `height: var(--header-h)`, riga esplicita
  `grid-template-rows: minmax(0, 1fr)`; slot con `min-width/min-height: 0`, `overflow: hidden` e
  `max-width: clamp(96px, 24vw, 360px)`; logo **senza percentuali**
  (`height/width: auto`, `max-height: calc(var(--header-h) * 0.78)`,
  `max-width: min(clamp(96px, 24vw, 360px), calc(var(--header-h) * 4))`, `object-fit: contain`);
  anteprima nel drawer con lo stesso pattern contenitivo.
- **Verifica misurata** (Chrome/CDP, logo reale 1024×1024 + immagini 4000×300, 300×4000, 200×120):
  a 1344×827 header 74.4 px → logo 58×58 (reale/quadrato), 297.7×22.3 (striscia larga),
  4.3×57.9 (striscia alta), 96.7×58 (200×120); a 1920×1080 header 97.2 px → 75.8×75.8,
  360×27, 5.7×75.6, 126.3×75.8. Sempre dentro l'header, `width <= 24vw`, `height <= header`,
  aspect ratio conservato. Screenshot: `/tmp/projection-logo-1344.png` e `-1920.png`.
