# Studio: integrazione diretta Rivendo → Vinted

Data: 26 dicembre 2026. Fonti in fondo.

## 1. Situazione attuale di Rivendo

- La web app (rivendo.onrender.com) genera titolo, descrizione, marca, taglia, condizioni e prezzo, poi copia un JSON negli appunti (`source: "rivendo", version: 1`) e apre `vinted.it/items/new`.
- L'estensione (`extension/content.js`) legge gli appunti e compila il form **simulando l'utente nel DOM**: cerca i campi per etichetta, apre gli editor, sceglie le opzioni dei menu. Non pubblica mai.
- Limiti:
  - **Foto**: non vengono trasferite. L'utente le scarica e le ricarica a mano.
  - **Categoria, marca, taglia e condizioni**: il confronto sul testo dei menu è fragile e spesso non trova l'opzione.
  - **Appunti**: Safari e Firefox chiedono un gesto esplicito, e se l'utente copia altro nel frattempo i dati vanno persi.
  - Ogni restyling di Vinted rompe i selettori.

## 2. Come funziona la rete di Vinted (API interna del sito web)

Vinted non ha un'API pubblica per i privati. Il sito usa un'API JSON interna, già documentata da diversi progetti open source (vinted-mcp, vinted-cli, Bumpline).

### Host
| Alias | URL | Contenuto |
|---|---|---|
| core | `https://www.vinted.it/api/v2` | utenti, guardaroba, caricamento articoli, foto, ordini |
| edge | `https://api.vinted.it` | ricerca catalogo, filtri, messaggi, suggerimenti di prezzo |
| web | `https://www.vinted.it` | pagine HTML (dettaglio articolo), refresh del token |

### Autenticazione e protezioni
- Solo cookie: `access_token_web` (JWT, circa 1 ora), `refresh_token_web` (circa 7 giorni, cambia a ogni refresh). Se si riusa un refresh token già ruotato, Vinted chiude l'intera sessione.
- Intestazioni: `X-CSRF-Token` (costante nel bundle JS), `X-Anon-Id` (cookie `anon_id`), `Locale: it-IT`, `X-Upload-Form: true` solo su creazione e modifica articoli.
- **Cloudflare + DataDome**: le chiamate da server o da client HTTP "nudi" ricevono 403. Vintrack ha riportato che la creazione di annunci lato server viene bloccata da DataDome. **L'unico punto da cui le chiamate funzionano in modo affidabile è la scheda Vinted dell'utente**, cioè un'estensione che usa il `fetch` della pagina.

### Endpoint per la pubblicazione (core, salvo dove indicato)
| Metodo e percorso | Uso |
|---|---|
| `POST /photos` multipart: `photo[type]=item`, `photo[temp_uuid]=<uuid sessione>`, `photo[file]` | carica una foto e restituisce `{id}` |
| `POST /item_upload/suggestions/categories` | categorie proposte da Vinted in base alle foto |
| `POST /item_upload/suggestions/attributes` | marca, colore e modello proposti da Vinted |
| `GET /item_upload/catalogs`, `GET /item_upload/catalogs/search?keyword=` | albero e ricerca delle categorie (`catalog_id`) |
| `POST /item_upload/attributes` | attributi richiesti dalla categoria (taglia, condizioni…) |
| `GET /item_upload/brands?keyword=&category_id=` | `brand_id` |
| `GET edge/shipping-estimation/external/catalogs/{cid}/package_sizes` | taglie del pacco |
| `POST edge/upload-form-suggestions/item_price_suggestions` | prezzo minimo, medio e massimo suggerito da Vinted |
| `POST /item_upload/drafts` | salva una **bozza** |
| `POST /item_upload/items` (+ `X-Upload-Form: true`) | pubblica |
| `GET` / `PUT /item_upload/items/{id}` | legge o **modifica** un annuncio (prezzo, foto, testo) |
| `POST /items/{id}/delete` | elimina |
| `GET /wardrobe/{userId}/items` | annunci dell'utente, con visualizzazioni e preferiti |

ID delle condizioni: 6 nuovo con cartellino, 1 nuovo senza cartellino, 2 ottime, 3 buone, 4 discrete. Corrispondono esattamente alle `CONDITIONS` di `src/types.ts`.

Corpo di `item` (semplificato):
```json
{ "id": null, "currency": "EUR", "temp_uuid": "<uuid>", "title": "…", "description": "…",
  "brand_id": 123, "brand": "Nike", "catalog_id": 1234, "price": "25",
  "package_size_id": 1, "color_ids": [], "assigned_photos": [{ "id": 1, "orientation": 0 }],
  "item_attributes": [{ "code": "condition", "ids": [2] }, { "code": "size", "ids": [207] }] }
```

### API ufficiale: Vinted Pro Integrations
Esiste (`pro-docs.svc.vinted.com`): crea, modifica e cancella articoli, ordini, etichette, webhook. È però riservata a **aziende Vinted Pro inserite in allowlist**. In Italia la pagina di richiesta risulta spesso irraggiungibile. Non si applica ai venditori privati, che sono il pubblico di Rivendo.

## 3. Cosa dicono le regole di Vinted (termini in vigore dall'8 ottobre 2026, sezione 6)

1. È vietato "utilizzare qualsiasi tipo di strumento software esterno (bot, programmi di scraping, crawling…) … a meno che tale utilizzo non sia autorizzato" da Vinted.
2. È vietato "eliminare e aggiungere nuovamente lo stesso Articolo più volte o aggiungere più Articoli in blocco".
3. Ogni oggetto può avere un solo annuncio. I duplicati vengono rimossi.
4. Vinted dichiara di usare strumenti automatici per individuare queste violazioni. Le conseguenze vanno dall'avviso alla rimozione degli annunci fino al blocco dell'account.

**Conseguenza per la richiesta "reinserire gli articoli più volte dopo un po' di tempo"**: la ripubblicazione automatica e periodica (eliminare e ripubblicare a intervalli) viola **entrambe** le regole. Il rischio di blocco ricadrebbe sugli account degli utenti di Rivendo e, per un prodotto pubblico con AdSense, anche sulla reputazione di Rivendo. Esistono estensioni che lo fanno comunque (Bumpline, Novalyn, Vinted Relister), ma tutte avvisano del rischio e aggiungono pause casuali proprio per non farsi rilevare.

Lo spazio permesso è più ampio di quanto sembri:
- **Modificare** un annuncio esistente (nuova foto di copertina, titolo migliore, prezzo più basso) è consentito, e non fa perdere preferiti e visualizzazioni, che contano nel ranking.
- Lo **"Metti in evidenza" (Bump) a pagamento** di Vinted è lo strumento ufficiale per riportare un annuncio in alto.
- Ripubblicare **a mano, una volta**, un articolo fermo da tempo non è citato dalle regole, purché non ci siano mai due copie online.

## 4. Proposta di architettura

### A. Trasferimento dei dati senza appunti
- Aggiungere un content script su `rivendo.onrender.com`. La pagina invia i dati con `window.postMessage`, l'estensione li salva in `chrome.storage.local` insieme alle **foto**.
- Lo script su Vinted li legge da lì. Niente permesso `clipboardRead`, funziona allo stesso modo su Chrome, Firefox e Safari.

### B. Compilazione completa del form, foto incluse (l'utente preme sempre "Pubblica")
- **Foto**: assegnate all'`<input type="file">` del form Vinted tramite `DataTransfer`. Vinted le carica come se fossero state scelte dall'utente.
- **Categoria, marca, taglia, condizioni**: usare gli endpoint di suggerimento e di ricerca di Vinted dalla scheda dell'utente per ottenere gli ID esatti. Al posto del confronto testuale sui menu si ottengono valori corretti.
- **Prezzo**: mostrare accanto alla stima AI di Rivendo anche il range suggerito da Vinted (`item_price_suggestions`).
- In alternativa, il pulsante "Salva come bozza su Vinted" crea una bozza via API: l'utente la apre, la controlla e la pubblica.

### C. Monitoraggio e "rinfresco" consentito al posto della ripubblicazione
- Quando l'utente apre il proprio profilo Vinted, l'estensione legge **solo il suo guardaroba** (`/wardrobe/{id}/items`): giorni online, visualizzazioni, preferiti.
- Rivendo segnala gli articoli fermi (per esempio più di 14 giorni e meno di N visualizzazioni) e propone:
  1. un ribasso di prezzo (per esempio -10%) con un clic, tramite modifica dell'annuncio (`PUT`);
  2. un nuovo titolo e una nuova descrizione generati dall'AI;
  3. il cambio della foto di copertina;
  4. il "Metti in evidenza" ufficiale di Vinted.
- Ogni azione parte dall'utente, su un articolo alla volta. Nessun timer in background e nessuna eliminazione.
- Opzionale e sconsigliato: "Ripubblica" manuale e singolo, con copia di sicurezza locale prima dell'eliminazione, limiti rigidi (per esempio una volta ogni 30 giorni per articolo) e un avviso esplicito sul rischio.

### Cosa non fare
- Pianificazioni automatiche di eliminazione e ripubblicazione.
- Chiamate a Vinted da un server di Rivendo: vengono bloccate da DataDome e richiederebbero di custodire i cookie di sessione degli utenti, con un rischio di sicurezza e di privacy (GDPR) importante.
- Scraping del catalogo di altri venditori.

### Stato (26 dicembre 2026)
- **A + B fatti:** l'annuncio passa dalla pagina all'estensione (`extension/bridge.js`), foto comprese. `extension/content.js` compila foto, testi, categoria (dall'albero `item_upload/catalogs`), marca, taglia, condizioni e prezzo.
- **C fatto:** il monitor e il ribasso si trovano nel popup dell'estensione.
- **Ripubblica manuale fatta**, con questo ordine: copia locale di testo e foto → foto ricaricate (`POST /photos`) → bozza su Vinted (`POST /item_upload/drafts`) → solo se la bozza esiste, eliminazione dell'originale → apertura della bozza (`/items/{id}/edit`), dove l'utente preme Carica. Se la bozza non viene creata, l'originale non viene toccato.
- **Telefono:** app installabile, condivisione delle foto verso l'app Vinted e copia guidata dei campi. Su Safari (iOS) e Firefox (Android) funziona anche l'estensione.
- Tutto è stato provato su pagine Vinted simulate. Va verificato su un account reale: i nomi dei campi e la forma delle risposte dell'API interna possono essere diversi.

## 5. Skill trovate su skills.sh (ricerca "vinted")

| Skill | Cosa fa | Utilità per Rivendo |
|---|---|---|
| `jaskirat1616/grok-skills/vinted-listing` | Flusso via browser: bozza, verifica, conferma, pubblicazione. Regole: niente cookie o token, niente duplicati, mai ripubblicare dopo una moderazione | Ottimo modello per il flusso di sicurezza (bozza → verifica → conferma) |
| `scavio-ai/skills/vinted-api` | Ricerca nel marketplace pubblico tramite il servizio a pagamento Scavio | Utile solo per le stime di prezzo; dipende da un servizio di terzi |
| `clawic/skills/vinted` | Assistente da venditore: inventario, articoli fermi, offerte, spedizioni | Idee per il monitoraggio degli articoli fermi |
| `sam6dvpte34/…/vinted-marketplace-scraper` | Scraping con BrowserAct | Audit di sicurezza **fallito**: da evitare |
| `crossly-dev/…/crossly-crosspost` | Crossposting tramite il servizio Crossly, anche su Vinted usando la sessione dell'utente | Concorrente o modello; stesso rischio sui termini |

## Fonti
- Termini Vinted: https://www.vinted.it/terms_and_conditions (sezione 6)
- Vinted Pro Integrations: https://pro-docs.svc.vinted.com/
- Endpoint: https://github.com/figurophobia/vinted-mcp/blob/main/docs/ENDPOINTS.md
- CLI: https://github.com/Microck/vinted-cli/blob/main/docs/cli-spec.md
- Bumpline (ripubblicazione con copia di sicurezza): https://github.com/g1ampy/Bumpline
- Vintrack, creazione lato server bloccata da DataDome: https://github.com/JakobAIOdev/Vintrack-Vinted-Monitor/pull/420
- Analisi dei termini: https://flipfast.co.uk/guides/how-to-relist-on-vinted, https://karvify.com/en/blog/vinted-strumenti-esterni-regole
