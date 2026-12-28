# Meridiana

Gioco di carte strategico e di scommesse su plancia orizzontale compatta per **1–4 giocatori**, realizzato come Web App Progressiva (**PWA**) offline-first in TypeScript `strict`, Vite, HTML e CSS puri (senza framework UI; unica dipendenza runtime opzionale `@supabase/supabase-js`, caricata on-demand).

---

## Link Live (GitHub Pages)
- **Gioco:** https://finocchiaroale.github.io/Mediana/
- **Laboratorio Visivo (`/lab/`):** https://finocchiaroale.github.io/Mediana/lab/

---

## Caratteristiche principali
- **Direzione artistica «La Meridiana»:** 4 temi (*Biscotto* predefinito, *Grafite*, *Oceano*, *Smeraldo*) con font locale **Outfit**, illustrazioni SVG progressive per Casata/valore (`1–12`), finitura dorata (`11–12`), *Jolly* olografici interattivi, dorso quadrante meridiana e fiche poker SVG 3D (`1`, `5`, `10`).
- **Plancia orizzontale zero-scroll (`100dvh`):** fasce orizzontali impilate con ventaglio matematico `1–8` carte, modalità **Solitario contro il Custode**, **2G**, **3G** e **4G** (con espansione al tocco), Pressione lunga informativa e Draft a griglia bilanciata.
- **Game Feel 60 fps:** motore a molle (`snappy`, `soft`, `juicy`), FLIP reale, trascinamento `1:1` con inerzia/inclinazione/aggancio magnetico, 12 coreografie sincronizzate, audio procedurale + musica ambiente Web Audio disattivabile, aptica opzionale e supporto `prefers-reduced-motion`.
- **Avvio, Tutorial, Profilo & Amici:**
  - Splash animato meridiana (`<= 1,15 s`, saltabile) + schermata Benvenuto (Ospite offline immediato oppure Account email/Google).
  - Tutorial giocato guidato (`Impara giocando`) in 6 passi con spotlight, a prova di tocco errato.
  - Avatar geometrico componibile, livello/XP, **12 obiettivi** con medaglie SVG illustrate, storico ultime 20 partite, sblocchi Solitario, ricerca amici per nome o codice `MRD-XXXXXX`, presenza, confronto statistiche, rimozione/blocco e classifica **locale solo fra amici** *(le statistiche vengono inviate dal dispositivo e sono quindi modificabili lato client: la classifica è pensata esclusivamente tra amici)*.

---

## Configurazione Account Cloud (Supabase — opzionale)
Il gioco da **Ospite** funziona sempre offline senza configurazione. Per attivare salvataggio cloud, Google login e lista amici tra dispositivi diversi, segui la guida passo passo in [`SUPABASE_SETUP.md`](./SUPABASE_SETUP.md) e applica le migrazioni SQL presenti in [`supabase/migrations/`](./supabase/migrations/).

---

## Comandi di sviluppo e verifica
```bash
npm install
npm run dev          # Server locale
npm run typecheck    # Controllo TypeScript strict
npm test             # Suite unitaria Vitest (12 file, 47 test)
npm run build        # Build di produzione dist/ + /lab/
npx playwright test  # Suite E2E mobile (360x640, 390x844, 430x932, 4x CPU, offline)
```

## Documentazione tecnica
- [`GDD.md`](./GDD.md) — Regole di gioco complete e bilanciamento
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Architettura motore puro / IA Worker / PWA
- [`BACKLOG.md`](./BACKLOG.md) — Piano in 5 fasi e evoluzioni future
- [`REVIEW_ROUNDS.md`](./REVIEW_ROUNDS.md) — Log dei 3 giri completi di revisione visiva
- [`SUPABASE_SETUP.md`](./SUPABASE_SETUP.md) — Guida passo passo configurazione Supabase
- [`STATO.md`](./STATO.md) — Stato avanzamento su branch `restyle`
