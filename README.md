# Rivendo — dalla foto all'annuncio

Strumento web gratuito per chi rivende oggetti usati su Vinted.

- **Foto → annuncio con AI:** titolo, descrizione, marca, taglia, condizioni e stima del prezzo.
- **Su computer:** con l’estensione [Rivendo per Vinted](./extension/README.md) il pulsante **Invia a Vinted** compila il modulo di Vinted, foto, categoria, marca, taglia e condizioni comprese. L’estensione segnala anche gli annunci fermi e aiuta a ribassarli o, di rado e a mano, a ripubblicarli.
- **Su telefono:** Rivendo si installa sulla schermata Home. Le foto si condividono direttamente nell’app Vinted, poi si copia un campo alla volta con un tocco. Su Android si possono condividere le foto dalla galleria verso Rivendo. Con Safari (iPhone) o Firefox (Android) l’estensione funziona anche sul sito mobile di Vinted.
- **Prezzo con margine di trattativa** per Vinted.
- **Nessun account e nessun salvataggio:** tutto resta nella pagina aperta e sparisce quando la ricarichi. Sul telefono restano solo i testi nella scheda (mai le foto) finché non la chiudi. Anche la chiave AI resta solo in memoria, a meno che l'utente non scelga "Ricorda su questo dispositivo" (salvata solo nel suo browser).
- **Spazi per banner** (Google AdSense) in alto, a lato e in fondo.

Studio su integrazione, rete e regole di Vinted: [docs/studio-integrazione-vinted.md](./docs/studio-integrazione-vinted.md).

La versione precedente, con account e dati salvati su Firebase, è nel branch `dev`.

## Avvio in locale

```bash
npm install
npm run dev
```

Apri <http://localhost:5173>. Non serve configurare nulla: per l'AI incolla nella pagina una chiave gratuita di [Google AI Studio](https://aistudio.google.com/apikey). Senza AdSense configurato vedi dei segnaposto "Spazio pubblicitario".

## Banner pubblicitari

Copia `.env.example` (in locale) o imposta su Render le variabili con il codice editore AdSense (`ca-pub-…`) e gli id dei tre spazi. Per gli utenti europei Google richiede un banner di consenso cookie certificato (per esempio quello di AdSense, "Privacy e messaggi"), e privacy e termini vanno completati con i dati del titolare.

## Pubblicazione

Il sito va su Render con `render.yaml`. Passaggi, AdSense e come scaricare il codice: **[PUBBLICAZIONE.md](./PUBBLICAZIONE.md)**.

## Struttura

| Percorso | Contenuto |
|---|---|
| `src/App.tsx` | Pagina unica: chiave AI, generatore, commissioni, banner |
| `src/components/Generator.tsx` | Foto, AI, dettagli e prezzo |
| `src/components/VintedHandoff.tsx` | Passaggio a Vinted: estensione su computer, condivisione e copia guidata su telefono |
| `src/vinted.ts` | Formato dei dati per Vinted e comunicazione con l’estensione |
| `src/mobile.ts` | App installabile, foto condivise dalla galleria, testi conservati nella scheda |
| `public/manifest.webmanifest`, `public/sw.js` | App installabile e destinazione di condivisione (Android) |
| `extension/` | Estensione Rivendo per Vinted (Chrome, Edge, Firefox, Safari). `npm run extension:sync` la copia nel progetto Safari |
| `src/components/AdSlot.tsx` | Spazio pubblicitario AdSense con segnaposto |
| `src/ai.ts` | Analisi delle foto con Gemini/OpenAI, con tentativi e modelli di riserva |
| `src/fees.ts` | Commissioni Vinted, con fonti e data di verifica |
| `src/components/PublicPage.tsx` | Privacy e termini |
| `render.yaml` | Configurazione Render: build, intestazioni di sicurezza, variabili |
