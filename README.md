# Meridiana (`v1.0.0`)

Gioco di carte strategico e di scommesse su plancia compatta per **1–4 giocatori**, realizzato come Web App Progressiva (**PWA**) offline-first in TypeScript `strict`, Vite, HTML e CSS puri — **zero dipendenze runtime**, nessuna pubblicità e solo valuta fittizia di gioco (*Vex*).

---

## Caratteristiche principali
- **Modalità da 1 a 4 giocatori:**
  - **Solitario vs Custode (1G):** corsie con bersaglio Forza visibile e sacchetto rinforzi `{0, 0, 2, 2, 4, 4}`, con sblocchi progressivi di Reliquie e Jolly sulle vittorie.
  - **2 Giocatori:** contro IA oppure Pass-and-Play sullo stesso telefono.
  - **3 e 4 Giocatori (tutti contro tutti):** qualsiasi combinazione di giocatori umani Pass-and-Play e IA nei posti liberi (in 3 giocatori plancia calibrata a **3 corsie**; in 4 giocatori **4 corsie**), con schermata di passaggio privacy obbligatoria tra umani.
- **Durata configurabile:** Breve (**4 Ore**), Media (**6 Ore**) o Lunga (**8 Ore**).
- **Motore puro e deterministico:** 4 Casate (*Alba*, *Zenit*, *Tramonto*, *Notte*), Doppio Uso, Mercato nero (`11`, `12`, *Jolly Eco*, *Jolly Ladro*), 6 Leggi di corsia, 4 Eventi annunciati, 8 Reliquie, puntate, rilanci, *All-in* con side pot e *Raddoppio*.
- **IA a 3 livelli su Web Worker:** *Novizio*, *Stratega* e *Oracolo* (Monte Carlo con lettura delle puntate), vincolati strettamente alle sole informazioni pubbliche visibili (`PublicGameView`).
- **Design Material Design 3 mobile-first:** 6 temi ad alto contrasto WCAG AA (*Pastello Alba*, *Sabbia Notturna*, *Salvia*, *Ardesia*, *Indaco*, *Mono*), carte `5:7` con SVG geometrici riconoscibili anche senza colore, audio sintetizzato Web Audio, aptica opzionale, `prefers-reduced-motion`, tutorial interattivo da 2 minuti, almanacco regole e ripresa automatica locale.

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

## Metriche verificate (`v1.0.0`)
- **Peso build (`npm run build`):** caricamento iniziale **`44,68 KB` gzip** (`index.html` `0,55 KB`, CSS `4,65 KB`, JS `39,48 KB`; Worker IA `25,06 KB` on-demand).
- **Test unitari (`npm test`):** **46 / 46** superati su **11** file (motore 1–4p, isolamento informativo IA, contrasto WCAG AA dei 6 temi, persistenza `localStorage` con recovery da JSON corrotto).
- **Test E2E Playwright (viewport mobile `360×740`):** **81 / 81** superati nelle suite di verifica finali (`smoke.spec.ts` `2/2`, `tier4-workloads.spec.ts` `7/7` inclusa partita completa a 3 giocatori/4 giocatori/Solitario/Pass-and-Play/offline, `tier2-boundaries` `T2-FA13-01` & `T2-FA14-04` `2/2`, `tier1-features.spec.ts` `70/70`).
- **Lighthouse (`http://localhost:4173`):** **Performance `95`**, **Accessibility `100`**.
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

# Test E2E Playwright (mobile 360x740)
npx playwright test tests/e2e/smoke.spec.ts tests/e2e/tier4-workloads.spec.ts
npx playwright test tests/e2e/tier1-features.spec.ts
```

## Documentazione di progetto
- [`GDD.md`](./GDD.md) — Game Design Document completo, tabelle di simulazione e *Decisioni autonome* (`DEC-M0`..`DEC-M7`)
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Architettura tecnica dei moduli e strategia offline PWA
- [`BACKLOG.md`](./BACKLOG.md) — Roadmap evolutiva successiva alla `v1.0.0`
