# Meridiana — Architettura Tecnica (`v1.0.0`)

> Architettura consolidata al rilascio **`v1.0.0`** (milestone **M0–M7** completate).

## 1. Stack e vincoli fondamentali
- **Linguaggio e build:** TypeScript in modalità `strict`, Vite (`v8.4.6`), HTML e CSS puri.
- **Zero dipendenze runtime:** nessuna libreria UI, nessun game engine esterno, nessun tracciamento, nessun backend (`dependencies` assente in `package.json`).
- **Peso reale verificato (`npm run build`):**
  - `dist/index.html`: `1,12 kB` (`0,55 kB` gzip)
  - `dist/assets/index-*.css`: `23,73 kB` (`4,65 kB` gzip)
  - `dist/assets/index-*.js`: `147,90 kB` (`39,48 kB` gzip)
  - **Totale caricamento iniziale:** **`44,68 KB` gzip** (budget `< 150 KB`)
  - Web Worker IA (`dist/assets/ai.worker-*.js`): `25,06 kB` non compresso (caricato on-demand e pre-cachato dal Service Worker).
- **Lingua:** codice, identificatori e commenti in **inglese**; interfaccia di gioco e documentazione in **italiano**.

---

## 2. Separazione netta del motore puro (`src/engine/`)
- `src/engine/reducer.ts` espone il reducer puro e deterministico `stepGame(state, action) => { state, events, error? }` e `createInitialGameState`.
- Tutti i sorteggi usano un PRNG deterministico con seme (`src/engine/rng.ts`, stato `rngState` serializzato in `GameState`) senza mai ricorrere a `Math.random()`.
- `src/engine/` non importa alcun modulo di UI, IA, audio, storage o PWA, né API DOM/Browser.
- I moduli specializzati del motore separano responsabilità chiare:
  - `types.ts` — modelli di stato, azioni e `DomainEvent`;
  - `constants.ts` — mazzi standard/Mercato nero, costi di schieramento, soglie, curva calibrata del Custode e sblocchi Solitario;
  - `force.ts` — calcolo deterministico della Forza in 5 passaggi fissi (valori base + *Umili*, poteri Casata, Reliquie, Combo, *Jolly Eco* / *Jolly Ladro*);
  - `betting.ts` — ciclo esterno *Open/Pass*, sotto-ciclo *Call/Raise/All-in/Fold*, side pot, rimborso eccesso scoperto e *Raddoppio*;
  - `solitaire.ts` — bersagli per corsia/Ora e sacchetto `{0, 0, 2, 2, 4, 4}` del Custode;
  - `legalActions.ts` — enumerazione deterministica delle azioni legali per fase;
  - `publicView.ts` — proiezione `toPublicView(state, viewerId)` a sicurezza informativa.

---

## 3. Confine informativo e IA su Web Worker (`src/ai/`)
- **Anti-cheating strutturale:** ogni livello di IA legge esclusivamente `PublicGameView` (dove mazzi, carte in mano agli avversari, sacchetto del Custode e carte coperte non sbirciate con *Lanterna* sono oscurati) + `legalActions`.
- **3 livelli implementati:**
  - `novizio.ts` — euristiche leggere su valori, costi e puntate base;
  - `stratega.ts` — valutazione di combo, sinergie Casata/Leggi, controllo corsia ed economia Vex/*Raddoppio*;
  - `oracolo.ts` — simulazioni Monte Carlo sulle carte non viste entro budget temporale (`280 ms`), con lettura della taglia delle puntate (invertita sotto *Inversione*) e fallback a `stratega.ts`.
- **Web Worker dedicato (`src/ai/ai.worker.ts` + `src/ai/workerClient.ts`):** isola il calcolo dell'IA dal main thread mantenendo la UI reattiva (`<= 1 s`, con guardia a `900 ms`). Gli stessi selettori sincroni (`chooseAction` in `src/ai/index.ts`) alimentano i benchmark e le simulazioni headless (`tests/sim/`).

---

## 4. Design System MD3, Animazioni e Audio (`src/styles/`, `src/ui/`, `src/audio/`)
- **Token e 6 temi (`src/styles/tokens.css`):** *Pastello Alba* (predefinito chiaro), *Sabbia Notturna*, *Salvia*, *Ardesia*, *Indaco* e *Mono*, tutti verificati con contrasto WCAG AA (`>= 4,5:1` testo normale, `>= 3:1` testo grande/icone) e `<meta name="theme-color">` dinamico.
- **Layout mobile-first (`src/styles/layout.css`, `components.css`):** `360×740` fino a desktop centrato (`max-width: 480px`), `safe-area-inset-*`, dock inferiore con scroll-snap e bersagli touch `>= 48 px`, bottom sheet con chiusura accessibile, schermata di passaggio Pass-and-Play (`inert` sul dock sottostante) e top bar adattiva `1–3` avversari.
- **Componenti DOM + SVG (`src/ui/`):** carte `5:7` (`cardView.ts`) e SVG inline (`svg.ts`) con simbolo Casata e dorso simmetrico per riconoscimento anche senza colore, plancia e bottom sheet (`boardView.ts`, `bottomSheet.ts`), configurazione partita (`setupScreen.ts`), almanacco regole e testi (`i18n.ts`), tutorial interattivo (`tutorial.ts`) e orchestratore UI (`gameController.ts`).
- **Movimento e audio (`src/styles/motion.css`, `src/ui/revealSequencer.ts`, `src/audio/`):** transizioni esclusivamente su `transform` e `opacity` con curva M3 `cubic-bezier(0.2, 0, 0, 1)`, flip carta coperta con pausa suspense, skip istantaneo al tocco in Rivelazione, rispetto di `prefers-reduced-motion`, sintetizzatore Web Audio API (`synth.ts`, zero file audio esterni) e vibrazione aptica opzionale (`haptics.ts`).

---

## 5. Architettura PWA Offline e Persistenza (`src/pwa/`, `src/storage/`, `public/`)
- **Service Worker (`public/sw.js` + `src/pwa/registerSw.ts`):**
  - registrazione con `updateViaCache: 'none'`;
  - in fase `install`, pre-cache esplicito della shell (`/`, `index.html`, `manifest.webmanifest`, icone) più scoperta e cache dinamica di `assets/*.js` (incluso `ai.worker-*.js`) e `assets/*.css` direttamente dal documento HTML iniziale (evitando mancati hit offline al primo riavvio);
  - strategia cache-first offline con fallback `caches.match(..., { ignoreVary: true })` e banner UI non invasivo per applicare aggiornamenti (`SKIP_WAITING`) o rimandarli con *Dopo*.
- **Installabilità:** `public/manifest.webmanifest`, `public/favicon.ico`, icone `192×192`, `512×512`, `maskable 512×512`, `apple-touch-icon.png` e SVG sorgente in `public/icons/`.
- **Persistenza locale (`src/storage/store.ts`):** salvataggio atomico in `localStorage` con recupero sicuro da JSON corrotto per partita attiva (ripresa automatica al ricaricamento), preferenze tema/audio/aptica/riduzione movimento, statistiche separate per `1p`, `2p`, `3p`, `4p` e sblocchi progressivi del Solitario.

---

## 6. Mappa completa di sorgenti e test
```text
src/
├── main.ts                 # Punto di ingresso applicazione e registrazione PWA
├── ai/                     # ai.worker.ts, workerClient.ts, novizio.ts, stratega.ts, oracolo.ts, shared.ts, index.ts
├── audio/                  # synth.ts (Web Audio procedurale), haptics.ts
├── engine/                 # types.ts, rng.ts, constants.ts, force.ts, betting.ts, solitaire.ts, legalActions.ts, publicView.ts, reducer.ts, index.ts
├── pwa/                    # registerSw.ts (ciclo aggiornamento e controllerchange)
├── storage/                # store.ts (autosalvataggio, impostazioni, statistiche 1–4p, sblocchi)
├── styles/                 # tokens.css, layout.css, components.css, motion.css
└── ui/                     # gameController.ts, boardView.ts, cardView.ts, setupScreen.ts, bottomSheet.ts, revealSequencer.ts, tutorial.ts, svg.ts, i18n.ts
public/
├── favicon.ico
├── manifest.webmanifest
├── sw.js
└── icons/                  # icon.svg, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
tests/
├── unit/                   # 11 file Vitest (engine, ai-isolation, contrast, storage, sanity)
├── sim/                    # run.ts (13.500 partite M1) e ai-benchmark.ts (scala 3 livelli M5)
└── e2e/                    # Playwright mobile (smoke, tier1-features, tier2-boundaries, tier4-workloads)
```
