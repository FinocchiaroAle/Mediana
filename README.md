# Meridiana (`v2.0.0`)

Gioco di carte strategico e di scommesse su plancia compatta per **1–4 giocatori**, realizzato come Web App Progressiva (**PWA**) offline-first in TypeScript `strict`, Vite, HTML e CSS puri — **zero dipendenze runtime**, nessuna pubblicità e solo valuta fittizia di gioco (*Vex*).

---

## Caratteristiche principali
- **Modalità da 1 a 4 giocatori:**
  - **Solitario vs Custode (1G):** fasce con bersaglio Forza visibile e sacchetto rinforzi `{0, 0, 2, 2, 4, 4}`, con sblocchi progressivi di Reliquie e Jolly sulle vittorie.
  - **2 Giocatori:** contro IA oppure Pass-and-Play sullo stesso telefono.
  - **3 e 4 Giocatori (tutti contro tutti):** qualsiasi combinazione di giocatori umani Pass-and-Play e IA nei posti liberi (in 3 giocatori plancia a **3 fasce** verticali; in 4 giocatori **4 fasce** in griglia `2×2`), con schermata di passaggio privacy obbligatoria tra umani.
- **Durata configurabile:** Breve (**4 Turni**), Media (**6 Turni**) o Lunga (**8 Turni**).
- **Regole semplificate di default + «Regole avanzate»:** la partita standard parte con flusso rapido essenziale (*Draft*, *Mercato nero*, *Schieramento*, *Scommesse*, *Rivelazione*) e permette di attivare Leggi di fascia, Eventi globali e Raddoppio tramite l'interruttore **Regole avanzate** in *Nuova Partita*.
- **Motore puro e deterministico (`src/engine/`):** 4 Casate (*Alba*, *Zenit*, *Tramonto*, *Notte*), Doppio Uso, Mercato nero (`11`, `12`, *Jolly Eco*, *Jolly Ladro*), Combo, Reliquie e calcoli a sicurezza informativa (`PublicGameView`).
- **IA a 3 livelli su Web Worker:** *Novizio*, *Stratega* e *Oracolo* (Monte Carlo con lettura delle puntate), vincolati strettamente alle sole informazioni pubbliche visibili.
- **Estetica dark matte & Game Feel 60 fps:**
  - 4 temi WCAG AA (*Biscotto* predefinito, *Grafite*, *Oceano*, *Smeraldo*) con font locale **Outfit** (`outfit-latin.woff2`) e `tabular-nums`.
  - Plancia **zero-scroll** (`100dvh`) verificata a `360×640`, `360×740` e `390×844` con tasti `>= 48 px` e fiches da poker SVG 3D impilate.
  - DOM persistente riconciliato per `card.id`, motore a molle armoniche WAAPI (`snappy`, `soft`, `juicy`), trascinamento carte con inclinazione inerziale, pressione prolungata per ispezione carta, tutorial giocato in 5 passi con spotlight («Impara giocando»), audio procedurale Web Audio e aptica opzionale.

---

## Provare Meridiana su smartphone (PWA & GitHub Pages)

- **URL GitHub Pages:** [https://finocchiaroale.github.io/Mediana/](https://finocchiaroale.github.io/Mediana/)
  > **Nota per l'attivazione su GitHub:** il workflow `.github/workflows/deploy.yml` pubblica automaticamente `dist/` su push su `main` con `VITE_BASE=/Mediana/`. Se è la prima pubblicazione del repository, verificare su GitHub in **Settings → Pages → Build and deployment → Source** che sia selezionato **GitHub Actions**.

### Installazione su smartphone
- **Android (Chrome / Edge / Brave):**
  1. Aprire `https://finocchiaroale.github.io/Mediana/` nel browser.
  2. Dal menu `⋮` selezionare **Installa app** (o **Aggiungi a schermata Home**).
  3. Avviare dall'icona home: funziona interamente **offline** grazie al Service Worker.
- **iPhone / iPad (iOS Safari):**
  1. Aprire `https://finocchiaroale.github.io/Mediana/` in **Safari**.
  2. Toccare il pulsante **Condividi** (`↑`), quindi **Aggiungi alla schermata Home**.
  3. Avviare dalla Home in modalità standalone offline.
- **Test in rete locale (LAN) dal PC:**
  Avviare `npm run build && npm run preview -- --host` e aprire l'URL di rete sullo smartphone nella stessa Wi-Fi (nota: per installazione PWA e Service Worker su dispositivi diversi da `localhost` i browser richiedono HTTPS, garantito da GitHub Pages).

---

## Metriche verificate (`v2.0.0`)
- **Peso build (`npm run build`):** shell iniziale **`49,92 KB` gzip** (`index.html` `0,67 KB`, CSS `5,14 KB`, JS `44,11 KB`) + font locale **`Outfit` (`32,29 KB` `.woff2`)** = **`~82,21 KB` totali** (ampiamente sotto il budget `< 150 KB`; Worker IA `25,06 KB` on-demand).
- **Test unitari (`npm test`):** **44 / 44** superati su **11** file (motore 1–4p, isolamento informativo IA, contrasto WCAG AA dei 4 temi e carte Casata/Jolly, persistenza `localStorage` e migrazione temi legacy).
- **Test E2E Playwright mobile (`tests/e2e/smoke.spec.ts` + `v2-ui.spec.ts`):** **7 / 7** superati su `360×640`, `360×740` e `390×844` (zero-scroll `Home`/`2G`/`4G`, tasti `>= 48 px`, 4 temi, Pausa/Guida/Ricomincia/Home, ispezione carta long-press, navigazione `popstate` Android, tutorial giocato in 5 passi con spotlight, cache offline PWA inclusa `outfit-latin.woff2`).
- **Lighthouse (`http://127.0.0.1:4174`):** **Performance `99`**, **Accessibility `100`**.
- **Simulazioni headless (`npm run sim` & `tests/sim/ai-benchmark.ts`):**
  - 13.500 partite M1: equità posti `2p` (`51,56% / 48,44%`), `3p` a 3 corsie (`33,38% / 34,03% / 32,58%`), `4p` (`25,60% / 24,10% / 25,64% / 24,66%`), Custode calibrato `50,87%` complessivo (`72,60%` Breve, `51,00%` Media, `29,00%` Lunga), IA pianificatrice vs casuale `89,23%` complessivo (`93,80%` in 2p).
  - Scala IA M5 (`2p` Media): *Stratega* batte *Novizio* all'**`85,00%`** (`500` partite); *Oracolo* batte *Stratega* al **`69,75%`** (`400` partite, latenza P95 `0,46 ms`, max `2,98 ms`).

---

## Requisiti e comandi locali
Requisiti: **Node.js** `>= 22.18` (sviluppato e verificato su `v26.15.0`) e **npm**.

```bash
# Installazione dipendenze di sviluppo
npm install

# Server di sviluppo locale
npm run dev

# Controllo tipi TypeScript (strict)
npm run typecheck

# Test unitari (Vitest)
npm run test

# Simulazioni di bilanciamento (M1) e benchmark IA (M5)
npm run sim
node tests/sim/ai-benchmark.ts

# Build di produzione (dist/) e anteprima locale
npm run build
npm run preview

# Test E2E Playwright (mobile responsive + PWA offline)
npx playwright test tests/e2e/smoke.spec.ts tests/e2e/v2-ui.spec.ts
```

## Documentazione di progetto
- [`GDD.md`](./GDD.md) — Game Design Document completo, tabelle di simulazione e *Decisioni autonome* (`DEC-M0`..`DEC-M7`)
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Architettura tecnica dei moduli e strategia offline PWA
- [`BACKLOG.md`](./BACKLOG.md) — Roadmap evolutiva successiva alla `v1.0.0`
