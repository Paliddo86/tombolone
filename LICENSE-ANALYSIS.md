# Licenza di Tombolone — analisi e raccomandazione

> Documento di analisi, non parere legale. Non sono un avvocato: per un uso commerciale
> "serio" (o per un contenzioso) serve una consulenza professionale. Giurisdizione di
> riferimento: Italia / Unione Europea.

Obiettivo dichiarato: **impedire che l'applicazione venga copiata e usata a scopo commerciale**,
mantenendo gratis e utilizzabile l'app per chi organizza una tombolata.

---

## 1. Cosa può e cosa non può fare una licenza

Da mettere in chiaro subito, perché cambia tutte le scelte successive.

**Il copyright esiste automaticamente.** In Italia (L. 633/1941, art. 2: i programmi per
elaboratore sono opere protette; direttiva 2009/24/CE) e nel resto dell'UE non serve registrare
nulla: sei titolare dei diritti dal momento della creazione. Senza un file `LICENSE` esplicito il
default di legge è **"tutti i diritti riservati"**: nessuno può legalmente ridistribuire,
modificare o incorporare il software. Quindi lo stato attuale del repo è già "chiuso" dal punto
di vista legale, anche se manca il testo.

**Pubblicare su GitHub non regala il codice.** Rende il sorgente *visibile e clonabile* da
chiunque, ma la licenza continua a governare ciò che è lecito fare. Visibilità ≠ permesso.

**Una licenza non è un DRM.** Non impedisce fisicamente la copia, non blocca il fork, non
impedisce la decompilazione. Cambia solo cosa è permesso e cosa ti dà diritto di contestare.
Chi vuole violare lo farà; la licenza ti dà lo strumento per reagire.

**"No uso commerciale" = non open source, per definizione.** La Open Source Definition (OSI)
vieta esplicitamente le restrizioni di campo d'uso: nessuna licenza approvata OSI può vietare
l'uso commerciale. Le licenze che lo vietano sono **source-available** o **proprietarie**.
Conseguenza pratica: non potrai dire "open source" e alcuni canali (distro Linux, alcuni
package manager, alcuni hackathon/enti che richiedono licenze OSI) non la accetteranno.
Questo è un costo accettato, non un errore.

**Il binario si può decompilare.** Tauri incorpora gli asset web nel binario e il codice Rust è
nativo: estrarre CSS/JS è banale, il codice Rust è più ostico ma non impossibile. La licenza può
vietare la decompilazione oltre i casi consentiti dalla legge, ma in UE alcune attività sono
*inderogabili* (art. 5 direttiva 2009/24/CE: backup, studio/test, decompilazione per
interoperabilità; in Italia art. 64-bis LDA). Scrivere "vietata la decompilazione" non annulla
queste eccezioni.

**Non esiste il "fair use" europeo.** Negli USA è una dottrina elastica; in UE ci sono
**eccezioni tipizzate** e più strette. Se ti copiano, la partita si gioca su diritto d'autore e
inadempimento contrattuale, non su un generico "uso lecito".

**Durata.** I diritti durano decenni (per le opere dell'ingegno in genere 70 anni post mortem
dell'autore). Non è un problema operativo, ma significa che la protezione non "scade" a breve.

---

## 2. Opzioni a confronto

Legenda "OSI": approvata dalla Open Source Initiative. "Binari": compatibilità con la
distribuzione di `.dmg`/`.exe` compilati.

| # | Licenza | Permette | Vieta | OSI | Binari | Obblighi pratici | Rischi | Adatta qui? |
|---|---|---|---|---|---|---|---|---|
| a | **Nessuna licenza / "All rights reserved"** (copyright pieno) | Nulla oltre l'uso privato personale: la copia e la ridistribuzione restano riservate | Praticamente tutto: ridistribuzione, modifica, opere derivate, uso da parte di terzi | No | Sì, ma l'utente non ha alcun permesso scritto | Nessuno | Ambiguità per l'utente finale ("posso usarla alla tombolata?"); percepita come ostile; zero contributi | Parziale: protegge, ma non comunica |
| b | **EULA proprietario custom** (uso personale e non commerciale, no ridistribuzione, no garanzia) | Uso personale/associativo gratuito, installazione sui propri dispositivi | Rivendita, ridistribuzione, uso commerciale, opere derivate (salvo eccezioni di legge) | No | Sì | Testo scritto a mano, da far rivedere; va incluso nel repo e nell'app | Redazione "fai da te" = clausole ambigue o invalide; in UE il consumatore ha tutele inderogabili | Sì, come piano B |
| c | **PolyForm Noncommercial 1.0.0** | Qualsiasi **scopo non commerciale**: uso personale, famiglia, associazioni, scuola, ricerca, hobby; modifica e ridistribuzione sempre per scopi non commerciali, mantenendo il testo della licenza | Qualsiasi **scopo commerciale**, inclusa la rivendita, l'offerta come servizio a pagamento, l'uso in azienda per attività d'impresa | **No** | Sì | Includere il testo `LICENSE` e la notice; nelle ridistribuzioni mantenere la licenza | Non è "open source" per OSI; "commerciale" resta un confine da interpretare (una tombolata con biglietti a pagamento? vedi §5) | **Sì, prima scelta** |
| d | **PolyForm Small Business 1.0.0** | Uso anche commerciale da parte di soggetti sotto la soglia di fatturato prevista (1 milione USD/anno), oltre la quale serve licenza a parte | Uso commerciale da imprese sopra soglia | No | Sì | Testo + notice + gestione richieste di licenza | Introduce un modello commerciale da gestire; non risponde al requisito "nessun uso commerciale" | No (per ora) |
| e | **Commons Clause + MIT/Apache-2.0** | Tutto ciò che MIT/Apache permettono, **tranne** "vendere" il software | La vendita del software (e, secondo l'interpretazione prevalente, l'offerta come servizio che sostituisce l'acquisto) | **No** (non è OSI-compatibile) | Sì | Testo MIT/Apache + clausola aggiuntiva | Ambiguità su cosa sia "Selling"; criticata da OSI/FSF; alcuni la considerano incompatibile con la stessa MIT | No: non vieta l'uso commerciale interno |
| f | **Elastic License 2.0** | Uso, modifica, ridistribuzione; uso commerciale **interno** consentito | Offrire il software come **servizio gestito**, rimuovere limitazioni di licenza, aggirare i limiti | No | Sì | Testo + notice | Non vieta l'uso commerciale: un'azienda può usarla internamente. Non risponde alla richiesta | No |
| g | **BUSL 1.1** (Business Source License) | Uso non produttivo libero; uso produttivo secondo i "Additional Use Grant" | Uso produttivo non concesso senza licenza commerciale | No | Sì | Testo con parametri (Change Date ≤ 4 anni, licenza futura) | Diventa open dopo N anni; parametri da scrivere bene; percepita come "quasi open" | No: complessa per un'app gratuita |
| h | **AGPL-3.0 / GPL-3.0** | Uso **anche commerciale**, modifica, ridistribuzione | Nulla sul piano commerciale; impone di rilasciare il sorgente delle modifiche (AGPL anche per uso in rete) | Sì | Sì | Testo + sorgenti delle modifiche | **Non** vieta l'uso commerciale: non risponde alla richiesta; obblighi copyleft pesanti | No |
| i | **CC BY-NC 4.0** | Uso non commerciale con attribuzione | Uso commerciale | No | Sì, ma sconsigliata | Attribuzione + testo | Creative Commons stessa sconsiglia le licenze CC per il software: nessuna concessione brevettuale, ambiguità su linking/modifiche, non pensata per il codice | No |
| j | **Doppia licenza**: PolyForm NC pubblica + licenza commerciale a richiesta | Uso non commerciale libero; uso commerciale solo con accordo e pagamento | Uso commerciale senza accordo | No | Sì | Due testi + contatto per richieste + tracciamento | Serve volontà di gestire contratti e fatture; può restare dormiente finché non arriva una richiesta | Sì, come evoluzione futura |

Note trasversali:

- **EUPL-1.2** è la licenza europea "open source" (copyleft): risponde a obiettivi di condivisione,
  **non** al divieto di uso commerciale. Citata solo per completezza.
- Le licenze *source-available* (PolyForm, BUSL, Elastic) sono pensate per **rendere visibile il
  codice mantenendo riserve d'uso**: è esattamente il caso di un repo GitHub pubblico con
  ambizione non commerciale.
- Se accetti contribuzioni esterne (pull request), con una licenza non commerciale il
  contributore concede i diritti **alle stesse condizioni**: va bene, ma conviene chiederlo
  esplicitamente nel template della PR (una riga: "contribuendo accetti la licenza del progetto").

---

## 3. Raccomandazione

### Prima scelta: **PolyForm Noncommercial 1.0.0** (+ README e metadati coerenti)

Perché è la scelta giusta per Tombolone:

1. **Dice esattamente quello che vuoi dire**, in inglese semplice e con definizioni esplicite di
   "scopo non commerciale": niente clausole scritte a mano da far validare.
2. **Non è copyleft**: non ti obbliga a pubblicare nulla, non "infetta" il codice, e consente a
   chi vuole fare una tombolata di usare, modificare e persino ridistribuire l'app gratuitamente.
3. **Ha un identificatore SPDX** (`PolyForm-Noncommercial-1.0.0`), quindi i metadati di
   `package.json`/`Cargo.toml` restano puliti e validabili dagli strumenti. Attenzione: GitHub
   potrebbe classificarla come "Other" (non è nell'elenco delle licenze OSI), quindi il badge
   licenza potrebbe non risolversi: in quel caso usare un badge testuale
   "License: PolyForm NC 1.0.0" invece di quello automatico.
4. **Costo zero e reversibile**: se un domani vuoi aprire o vendere licenze, cambi il file
   `LICENSE` e la sezione README (le versioni già distribuite restano con la licenza con cui sono
   uscite).

Costo accettato: non potrai chiamarla "open source" e alcuni canali la rifiuteranno.

### Seconda scelta: **licenza proprietaria semplice / EULA** ("all rights reserved" + permesso d'uso personale)

Se vuoi il massimo controllo e non ti interessa che altri leggano o modifichino il codice:
`LICENSE` con copyright + permesso limitato di uso personale e non commerciale, divieto di
ridistribuzione e di opere derivate, nessuna garanzia. Più restrittiva, ma va scritta bene
(altrimenti è solo confusione) e riduce ulteriormente la probabilità di contributi.

### Terza (futura): **doppia licenza**

PolyForm NC per tutti + licenza commerciale a pagamento su richiesta. Si può aggiungere in
qualsiasi momento senza rompere nulla: è la strada se un'azienda ti chiede di usarla in un evento
aziendale.

### Repo privato: l'alternativa radicale

Se l'obiettivo fosse *nascondere* il codice, l'unica misura realmente efficace è rendere il repo
**privato** e distribuire solo i binari. Costi: perdi visibilità, contributi, il badge delle
release pubbliche e la percezione di trasparenza; la CI continua a funzionare (i minuti Actions
restano disponibili) e le release possono essere pubbliche anche con repo privato. Non è
necessario per il tuo obiettivo: la licenza non commerciale basta.

### Fork e violazioni: cosa aspettarsi davvero

- I **fork pubblici restano possibili**: GitHub li consente su repo pubblici. Il fork però resta
  soggetto alla licenza: un fork usato commercialmente è una violazione, non un "buco" della
  licenza.
- La visibilità del sorgente rende la violazione **facile da scoprire**: è un vantaggio
  investigativo, non uno svantaggio.
- Percorso in caso di violazione (sintetico, non legale):
  1. raccogli prove (URL, data, screenshot, commit hash, release scaricata);
  2. notice informale all'autore della violazione;
  3. **DMCA takedown** a GitHub (modulo dedicato) se il materiale è ospitato lì;
  4. diffida formale (lettera dell'avvocato) e, se serve, azione civile per contraffazione e
     inadempimento;
  5. conserva l'anteriorità: la cronologia git e gli allegati delle release datati sono già una
     prova utile; un hash SHA-256 degli artefatti pubblicati la rende più solida.
- Cosa **non** aspettarti: che la licenza fermi un fork ostile, o che GitHub faccia da arbitro
  della licenza.

---

## 4. Checklist di implementazione (quando avrai scelto)

- [ ] **`LICENSE`**: testo integrale di PolyForm Noncommercial 1.0.0, scaricato **verbatim** da
      <https://polyformproject.org/licenses/noncommercial/1.0.0/>; in testa una riga
      `Copyright (c) 2026 Paliddo86` e compilazione dei campi previsti dal modello (es.
      "Licensor"); non riscrivere il corpo.
- [ ] **`README.md` → `## Licenza`**: sostituire "Tutti i diritti riservati" con una sintesi in
      italiano di 3-4 righe ("uso personale, familiare, associativo, didattico e di ricerca
      consentito; uso commerciale vietato; il software è distribuito senza garanzia") + link a
      `LICENSE`. Aggiungere anche la riga "Questa non è una licenza open source".
- [ ] **`package.json`**: `"license": "PolyForm-Noncommercial-1.0.0"`, `"private": true`.
- [ ] **`src-tauri/Cargo.toml`**: `license = "PolyForm-Noncommercial-1.0.0"` (se cargo
      lamenta l'identificatore, usare `license-file = "../LICENSE"`).
- [ ] **`src-tauri/tauri.conf.json`**: il bundle `copyright` resta `© 2026 Paliddo86` (coerente,
      non è la licenza).
- [ ] **Scheda Informazioni/Crediti dell'app** (`src/renderer/control/SettingsDrawer.tsx`,
      `LICENSE_LABEL`): da "Tutti i diritti riservati" a "Non commerciale (PolyForm 1.0.0)".
- [ ] **Release notes** (`docs/release-notes-template.md`): riga fissa "Licenza: uso non
      commerciale consentito — vietata la rivendita e l'uso commerciale".
- [ ] **Badge README**: badge testuale "License: PolyForm NC 1.0.0" (il badge automatico
      shields.io/GitHub può mostrare "Other" per le licenze non OSI).
- [ ] **Header di copyright nei sorgenti**: **non consigliati** su ogni file (rumore nei diff,
      nessun beneficio pratico). Se li vuoi, mettili solo nei file "di facciata" (`main.tsx`,
      `lib.rs`) o meglio in un `NOTICE`/`CREDITS`.
- [ ] **EULA al primo avvio**: **non necessario** per la v1. La licenza nel repo + la scheda
      Crediti bastano; una schermata di accettazione aggiunge attrito e manutenzione. Da
      rivalutare solo se inizierai a vendere licenze.
- [ ] **Violazioni**: tieni una nota con la procedura del §3 e monitora GitHub per fork/usurpazioni
      (alert su nome repo e parole chiave).

---

## 5. Miti da sfatare

| Mito | Realtà |
|---|---|
| "Una licenza non commerciale su GitHub impedisce i fork" | **Falso.** I fork pubblici restano possibili; sono soggetti alla licenza. La licenza governa l'uso, non la visibilità. |
| "La licenza mi protegge dal decompilare l'app" | **Parziale.** Puoi vietare la decompilazione *oltre* le eccezioni di legge, ma in UE backup, studio/test e decompilazione per interoperabilità sono in parte inderogabili. E il CSS/JS dentro un bundle Tauri è comunque estraibile. |
| "Basta scrivere 'tutti i diritti riservati'" | **Cambia poco rispetto al default**, ma cambia la comunicazione: un utente finale deve sapere che può usarla alla tombolata. Senza un permesso scritto, un'associazione non ha certezza di poterla usare gratuitamente. |
| "Open source = posso farci quello che voglio" | Falso anche per le licenze OSI: gli obblighi (attribuzione, copyleft) restano. Ma nessuna licenza OSI può vietare l'uso commerciale. |
| "Se la uso io, la licenza non conta" | La licenza vincola chi ridistribuisce e chi usa il software: anche un ente che distribuisce l'app a una tombolata deve rispettare i termini (con PolyForm NC: nessun problema se resta non commerciale). |

---

## 6. Decisione richiesta all'utente

Rispondi con una riga per ciascuna; poi si implementa esattamente il testo scelto.

1. **Uso non commerciale consentito a chi?**
   - (A) solo uso personale/familiare
   - (B) anche associazioni, parrocchie, scuole, eventi gratuiti ← *raccomandato*
   - (C) anche enti che raccolgono fondi con la tombolata (richiede una clausola dedicata)
2. **Modifica e fork non commerciali?**
   - (A) consentiti (PolyForm NC)
   - (B) vietati (licenza proprietaria/EULA)
3. **Il repo resta pubblico?**
   - (A) sì, con licenza visibile ← *raccomandato*
   - (B) no, repo privato + release binarie
4. **(Facoltativa)** vuoi lasciare aperta la possibilità di vendere licenze commerciali in futuro?
   - (A) sì → prevista doppia licenza
   - (B) no

Con le risposte "B / A / A / A" il piano è: creare `LICENSE` con PolyForm Noncommercial 1.0.0, aggiornare README/`package.json`/`Cargo.toml`/Crediti/release notes, nessun EULA al primo avvio.
