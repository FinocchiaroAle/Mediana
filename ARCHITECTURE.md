# Meridiana — Architettura Tecnica (`v2.0.0`)

> Architettura aggiornata al redesign completo **`v2.0.0`** (dark matte tattile, DOM persistente e game feel WAAPI 60 fps).

## 1. Stack e vincoli fondamentali
- **Linguaggio e build:** TypeScript in modalità `strict`, Vite (`v8.4.6`), HTML e CSS puri.
- **Zero dipendenze runtime:** nessuna libreria UI, nessun game engine esterno, nessun tracciamento, nessun backend (`dependencies` assente in `package.json`).
- **Peso reale verificato (`npm run build`):**
  - `dist/index.html`: `1,38 kB` (`0,67 kB` gzip)
  - `dist/assets/index-*.css`: `23,57 kB` (`5,14 kB` gzip)
  - `dist/assets/index-*.js`: `159,33 kB` (`44,11 kB` gzip)
  - Font locale `public/fonts/outfit-latin.woff2`: `32,29 kB`
  - **Totale caricamento iniziale:** **`~82,21 KB`** (`49,92 KB` gzip + `32,29 KB` font, sotto il budget `< 150 KB`)
  - Web Worker IA (`dist/assets/ai.worker-*.js`): `25,06 kB` non compresso (caricato on-demand e pre-cachato dal Service Worker).
- **Lingua:** codice, identificatori e commenti in **inglese**; interfaccia di gioco (con nomenclatura uniforme **«Turno»**) e documentazione in **italiano**.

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

## 4. Design System Dark Matte, DOM Persistente, Animazioni e Audio (`src/styles/`, `src/ui/`, `src/audio/`)
- **Token, 4 temi WCAG AA e tipografia (`src/styles/tokens.css`, `index.html`):** *Biscotto* (predefinito `#171210` / `#221a15` / `#2c201a` / accento `#bb8e6f`), *Grafite*, *Oceano* e *Smeraldo* verificati con contrasto `>= 4,5:1`, con migrazione automatica da temi v1 salvati in `store.ts`. Font **Outfit** servito localmente (`public/fonts/outfit-latin.woff2`) con `tabular-nums`.
- **Viewport bloccato zero-scroll (`src/styles/layout.css`, `components.css`):** `height: 100dvh; overflow: hidden` con `safe-area-inset-*`, layout verificato senza scroll su `360×640`, `360×740` e `390×844` (3 fasce verticali `1–3G`, griglia `2×2` in `4G`), pulsanti `>= 48 px`, `GameConfig.rules` con *Regole avanzate* disattivate di default e toggle in *Nuova Partita*.
- **Architettura DOM persistente e routing (`src/ui/`):** nodi carta riconciliati per `card.id` (`cardElement.ts`), schermate e fogli (`homeScreen.ts`, `newGameSheet.ts`, `gameBoard.ts`, `phaseSheets.ts`), sincronizzazione `history.pushState`/`popstate` (`router.ts`), tutorial giocato in 5 passi con spotlight (`playableTutorial.ts`) e SVG coerenti per icone, Casate e fiches 3D (`svg.ts`).
- **Motore a molle WAAPI e Game Feel 60 fps (`animEngine.ts`, `dragController.ts`, `choreography.ts`, `src/audio/`):** preset armonici `snappy` / `soft` / `juicy` interrompibili su `transform` e `opacity`, FLIP persistente, trascinamento carte con inclinazione inerziale, long-press `~400 ms` per scheda carta, coreografie (stagger `45 ms`, posa squash & stretch + onda colore, lancio fiches, hit-stop `70 ms` + contatore combo, particelle + arco Sigillo, cascata finale), `prefers-reduced-motion` e Web Audio API procedurale (`synth.ts`) + aptica (`haptics.ts`).

---

## 5. Architettura PWA Offline e Persistenza (`src/pwa/`, `src/storage/`, `public/`)
- **Service Worker (`public/sw.js` + `src/pwa/registerSw.ts`):** cache versionata (`meridiana-cache-v2`), pre-cache della shell inclusa `./fonts/outfit-latin.woff2` e assets bundle Vite, cache-first offline e banner non invasivo *Aggiornamento pronto*.
- **Installabilità:** `public/manifest.webmanifest` aggiornato ai colori *Biscotto* (`#171210`), `public/favicon.ico`, icone `192×192`, `512×512`, `maskable 512×512`, `apple-touch-icon.png`.
- **Persistenza locale (`src/storage/store.ts`):** salvataggio atomico in `localStorage` con migrazione temi verso `biscotto`, recupero da JSON corrotto, preferenze e statistiche separate `1p–4p`.

---

## 6. Mappa completa di sorgenti e test
```text
src/
├── main.ts                 # Punto di ingresso applicazione e registrazione PWA
├── ai/                     # ai.worker.ts, workerClient.ts, novizio.ts, stratega.ts, oracolo.ts, shared.ts, index.ts
├── audio/                  # synth.ts (Web Audio procedurale), haptics.ts
├── engine/                 # types.ts (con GameConfig.rules), rng.ts, constants.ts, force.ts, betting.ts, solitaire.ts, legalActions.ts, publicView.ts, reducer.ts, index.ts
├── pwa/                    # registerSw.ts (ciclo aggiornamento e controllerchange)
├── storage/                # store.ts (autosalvataggio, migrazione temi, statistiche 1–4p, sblocchi)
├── styles/                 # tokens.css, layout.css, components.css, motion.css
└── ui/                     # gameController.ts, gameBoard.ts, cardElement.ts, homeScreen.ts, newGameSheet.ts, phaseSheets.ts, playableTutorial.ts, animEngine.ts, dragController.ts, choreography.ts, router.ts, svg.ts, i18n.ts
public/
├── favicon.ico
├── manifest.webmanifest
├── sw.js                   # Cache meridiana-cache-v2 + font Outfit
├── fonts/outfit-latin.woff2
└── icons/                  # icon.svg, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
tests/
├── unit/                   # 11 file Vitest (engine, ai-isolation, contrast 4 temi, store migration, sanity)
├── sim/                    # run.ts (13.500 partite M1) e ai-benchmark.ts (scala 3 livelli M5)
└── e2e/                    # Playwright mobile V2 (smoke.spec.ts, v2-ui.spec.ts)
```
