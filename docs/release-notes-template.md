<!--
Template delle note di release di Tombolone.

Sostituiti in automatico da scripts/release-notes.mjs:
  VERSION          versione (es. 1.0.0)
  DATE             data ISO del giorno di build
  SIGNED_NOTE      avviso "build non firmata" oppure riga neutra se firmata
  i tre marcatori di commento NOVITA / CORREZIONI / MIGLIORAMENTI (quelli dentro le sezioni)
                   vengono rimpiazzati con i subject dei commit del tag, raggruppati per prefisso.

Questo commento non compare nella release pubblicata: tutto ciò che sta fuori viene pubblicato.
-->

Tombolone {{VERSION}} — {{DATE}}

Tabellone di tombola desktop per macOS e Windows, con finestra di proiezione su secondo monitor o
proiettore. Tutto offline: nessun dato lascia il computer.

{{SIGNED_NOTE}}

### Novità

<!-- NOVITA -->

### Correzioni

<!-- CORREZIONI -->

### Miglioramenti

<!-- MIGLIORAMENTI -->

### Requisiti di sistema

- macOS 11 o successivo (Intel o Apple Silicon)
- Windows 10/11 con WebView2 (incluso in Windows 11 e nelle installazioni aggiornate)

### Installazione

- **macOS**: aprire il `.dmg`, trascinare Tombolone in *Applicazioni*.
  Se l'app non è firmata: `clic destro → Apri` al primo avvio, oppure
  `xattr -dr com.apple.quarantine /Applications/Tombolone.app`.
- **Windows**: eseguire `Tombolone-{{VERSION}}-windows-x64-setup.exe` (installazione per-utente,
  nessun privilegio di amministratore). In alternativa il pacchetto `.msi`.

### Note

- Applicazione completamente offline: nessuna richiesta di rete, nessuna telemetria.
- La partita è salvata in automatico (debounce 200 ms); un crash o un `kill -9` può perdere
  l'ultima estrazione.
- In modalità schermo intero su macOS la proiezione è borderless: la menu bar resta visibile.
- Gli artefatti di questa release sono costruiti dalla CI per macOS (x64 e Apple Silicon) e Windows
  (x64).

### Licenza

Licenza: PolyForm Noncommercial 1.0.0 — vietato l'uso commerciale.
Uso gratuito per tombolate personali, familiari, di associazioni, parrocchie, scuole ed eventi
gratuiti; testo integrale nel file `LICENSE`.

### Crediti

- Sviluppatore: Paliddo86
- Anno: 2026
