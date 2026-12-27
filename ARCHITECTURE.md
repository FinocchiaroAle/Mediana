# Meridiana — Architettura Tecnica

> Bozza architetturale iniziale (**M0**). Verrà aggiornata progressivamente al completamento di motore (**M1**), UI (**M2–M4**), IA (**M5**) e PWA (**M6–M7**).

## 1. Stack e vincoli fondamentali
- **Linguaggio e build:** TypeScript in modalità `strict`, Vite, HTML e CSS puri.
- **Zero dipendenze runtime:** nessuna libreria UI, nessun game engine esterno, nessun tracciamento, nessun backend.
- **Budget di peso:** bundle iniziale `< 150 KB` gzip.
- **Lingua:** codice, identificatori e commenti in **inglese**; testi UI e documentazione in **italiano**.

## 2. Separazione netta del motore puro (`src/engine/`)
- Il motore di gioco implementa una funzione pura e deterministica `(state, action) => { state, events, error? }`.
- Tutti gli elementi casuali usano un PRNG deterministico con seme (`rngState` serializzabile dentro `GameState`), senza mai chiamare `Math.random()`.
- `src/engine/` non importa **mai** moduli di `src/ui/`, `src/ai/`, `src/audio/`, `src/storage/`, `src/pwa/`, né API DOM/Browser (`window`, `document`, `localStorage`).
- Le animazioni e gli effetti sonori in UI reagiscono ai `DomainEvent` emessi dal reducer puro.

## 3. Confine informativo e IA su Web Worker (`src/ai/`)
- Prima di invocare l'IA, lo stato viene filtrato tramite `toPublicView(state, viewerId)` in `PublicGameView`, rimuovendo ordine del mazzo, carte in mano agli avversari e identità delle carte coperte non sbirciate con *Lanterna*.
- L'IA a 3 livelli (**Novizio**, **Stratega**, **Oracolo** con Monte Carlo e lettura/bluff delle scommesse) gira in un **Web Worker dedicato** (`src/ai/ai.worker.ts`) con tempo massimo di risposta `<= 1s`.
- Lo stesso selettore sincrono (`chooseAction`) è riusato dall'harness headless (`tests/sim/`) per le simulazioni statistiche.

## 4. Sistema visivo Material Design 3 (`src/styles/` e `src/ui/`)
- **Token CSS (`tokens.css`):** 6 temi (`:root` / `[data-theme]`) con contrasto WCAG AA (`>= 4.5:1` testo normale, `>= 3:1` testo grande e icone).
- **Layout mobile-first (`layout.css`):** viewport target da `360×740` fino a `max-width: 480px` centrato su desktop, supporto `safe-area-inset-*`, dock inferiore raggiungibile con il pollice (`>= 48px`), bottom sheet accessibili, schermata privacy per Pass-and-Play.
- **Animazioni e audio (`motion.css`, `src/audio/`):** animazioni 60 fps solo su `transform` e `opacity` con curva M3 `cubic-bezier(0.2, 0, 0, 1)`, supporto `prefers-reduced-motion`, sintesi audio Web Audio API (zero file MP3) e vibrazione aptica opzionale.

## 5. Architettura PWA offline e persistenza locale (`src/pwa/`, `src/storage/`, `public/`)
- **Service Worker (`public/sw.js` + `src/pwa/registerSw.ts`):** precache dell'app shell, strategia cache-first offline e banner di aggiornamento con `SKIP_WAITING`.
- **Installabilità:** `public/manifest.webmanifest`, icone SVG/PNG/maskable e meta tag Android/iOS.
- **Persistenza (`src/storage/`):** salvataggio automatico locale (`localStorage` / fallback IndexedDB) per partita attiva, impostazioni, statistiche separate `1p/2p/3p/4p` e sblocchi del Solitario.

## 6. Struttura del codice prevista
```text
src/
├── main.ts          # Bootstrap applicazione (M0 stub -> M2–M6 completo)
├── styles/          # Token MD3, layout mobile-first, motion 60fps (M2–M3)
├── engine/          # Motore puro deterministico 1–4p (M1)
├── ai/              # Novizio, Stratega, Oracolo + Web Worker (M5)
├── audio/           # Sintetizzatore Web Audio + haptics (M3)
├── storage/         # Persistenza locale partizioni 1–4p (M4)
├── pwa/             # Registrazione SW & aggiornamento offline (M6)
└── ui/              # Componenti DOM + SVG puri & localizzazione it (M2–M4)
tests/
├── unit/            # Test unitari Vitest (M0 sanity -> M1–M6 completi)
├── sim/             # Simulatore headless >= 10.000 partite (M1, M5)
└── e2e/             # Suite Playwright E2E (Track E2E / M7)
```
