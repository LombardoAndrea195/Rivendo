# Estensione Rivendo per Vinted

L’estensione porta su Vinted l’annuncio preparato con Rivendo e ti aiuta a gestire quelli già online. **Non preme mai Carica o Salva al posto tuo** e non legge password, cookie o codici di accesso.

## Cosa fa

1. **Compila il modulo Vinted, foto comprese.** Su Rivendo premi **Invia a Vinted**: l’annuncio (testi, prezzo e foto) passa all’estensione senza usare gli appunti. Nella pagina **Vendi** l’estensione carica le foto e compila titolo, descrizione, categoria (usando l’elenco delle categorie di Vinted), marca, taglia, condizioni e prezzo. Ti dice cosa ha inserito e cosa resta da completare.
2. **Controlla i tuoi annunci.** Dal pulsante dell’estensione premi **Aggiorna**: legge solo i *tuoi* annunci attivi e segnala quelli fermi (online da almeno 14 giorni con meno di 3 preferiti), con visite, preferiti e visite nuove rispetto al controllo precedente.
3. **Rinfresca senza ripubblicare.** **Ribassa** apre la modifica dell’annuncio con il prezzo già abbassato del 10% (al massimo una volta ogni 7 giorni). Sei tu a premere Salva. Visite e preferiti restano.
4. **Ripubblica, a mano e di rado.** Per un articolo online da almeno 30 giorni e con pochi preferiti, **Ripubblica** salva una copia di testo e foto nell’estensione, crea una copia nelle tue **bozze di Vinted** e, solo se la bozza esiste davvero, elimina l’annuncio vecchio. Poi ti apre la bozza: il pulsante Carica lo premi tu. Se Vinted rifiuta la bozza, l’annuncio originale non viene toccato. Limiti: una volta ogni 30 giorni per articolo e 2 al giorno in totale.

> I termini di Vinted (sezione 6, in vigore dall’8 ottobre 2026) vietano gli strumenti software esterni non autorizzati e il fatto di «eliminare e aggiungere nuovamente lo stesso Articolo più volte o aggiungere più Articoli in blocco». Per questo l’estensione non ha timer e non agisce in blocco: ogni azione parte da te, su un articolo alla volta. Se Vinted chiede una verifica di sicurezza, l’estensione si ferma per un’ora. Usare l’estensione resta una tua scelta e una tua responsabilità.

## Installazione

### Chrome, Edge, Brave, Opera, Vivaldi (computer)
1. Apri `chrome://extensions` (o `edge://extensions`).
2. Attiva **Modalità sviluppatore**.
3. **Carica estensione non pacchettizzata** → scegli la cartella `extension`.

### Firefox (computer e Android)
- Computer: `about:debugging#/runtime/this-firefox` → **Carica componente aggiuntivo temporaneo** → `extension/manifest.json`.
- Android: per un’installazione stabile va pubblicata su addons.mozilla.org con la compatibilità Android attiva. Per le prove: `npx web-ext run -t firefox-android --adb-device <id> -s extension`.
- In Firefox i permessi sui siti vanno concessi a mano: Componenti aggiuntivi → Rivendo per Vinted → **Permessi** → abilita vinted.it e rivendo.onrender.com.

### Safari (Mac)
Esegui `npm run extension:sync` per copiare i file nel progetto Xcode, poi apri `safari-extension/Rivendo per Vinted/Rivendo per Vinted.xcodeproj`, scegli il tuo team in **Signing & Capabilities** e avvia. Attivala in **Safari → Impostazioni → Estensioni** e consenti l’accesso a vinted.it e rivendo.onrender.com.

### Safari (iPhone e iPad)
Su iOS le estensioni di Safari si distribuiscono solo dentro un’app (App Store o TestFlight) e serve un account Apple Developer. Con Xcode completo puoi generare il progetto iOS dagli stessi file:

```bash
xcrun safari-web-extension-converter extension \
  --project-location safari-extension-ios \
  --app-name "Rivendo per Vinted" \
  --bundle-identifier com.lombardoandrea.rivendo.Rivendo-per-Vinted \
  --ios-only --no-open
```

Sul telefono: Impostazioni → App → Safari → Estensioni → Rivendo per Vinted → attiva e consenti su vinted.it e rivendo.onrender.com. L’estensione funziona sul **sito** di Vinted aperto in Safari, non nell’app Vinted.

## Uso

1. Prepara l’annuncio su Rivendo e premi **Invia a Vinted**.
2. Si apre la pagina **Vendi** e l’estensione la compila. Se non succede nulla, tocca l’icona dell’estensione e premi **Compila su Vinted**.
3. Controlla tutto e premi **Carica**.

## Rete di Vinted

L’estensione chiama l’API interna del sito (`/api/v2/...`) **solo dalla scheda di Vinted in cui hai già effettuato l’accesso**, con le pause tipiche di una persona. Non c’è nessun server di Rivendo in mezzo. Le chiamate usate sono:
`GET item_upload/catalogs`, `GET users/current`, `GET wardrobe/{id}/items`, `GET item_upload/items/{id}`, e solo dopo la tua conferma di ripubblicazione `POST photos`, `POST item_upload/drafts` e `POST items/{id}/delete`. Dettagli: `docs/studio-integrazione-vinted.md`.

Vinted può cambiare pagine e API in qualunque momento. Se qualcosa smette di funzionare, l’estensione lo segnala e non tocca l’annuncio.
