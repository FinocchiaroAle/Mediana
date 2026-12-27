# Meridiana

Gioco di carte strategico e di scommesse su plancia compatta per **1–4 giocatori**, sviluppato come Web App progressiva (**PWA**) offline-first in TypeScript strict, Vite, HTML e CSS puri (zero dipendenze runtime).

> **Stato del progetto:** Inizializzazione repository (**M0**). Il gioco completo, le simulazioni, la UI MD3, l'IA e il supporto PWA offline vengono costruiti progressivamente nelle milestone M1–M7.

## Caratteristiche principali (target v1.0.0)
- **Modalità 1–4 giocatori:** Solitario contro il **Custode** (con progressione sblocchi), 2 giocatori (vs IA o Pass-and-Play), 3–4 giocatori FFA (mix libero umani Pass-and-Play + IA con schermata privacy obbligatoria).
- **Motore puro e deterministico:** 4 Casate (*Alba*, *Zenit*, *Tramonto*, *Notte*), Mercato nero, 6 Leggi, 4 Eventi, 8 Reliquie, scommesse *All-in* e *Raddoppio*.
- **Design Material Design 3 mobile-first:** 6 temi ad alto contrasto WCAG AA, anatomia carte `5:7` accessibile anche ai daltonici con SVG geometrici, audio procedurale Web Audio e aptica opzionali.
- **IA a 3 livelli su Web Worker:** *Novizio*, *Stratega* e *Oracolo* senza accesso alle informazioni nascoste.
- **Offline PWA:** installabile su Android, iOS e desktop, salvataggio automatico locale, zero server e zero tracciamento.

## Requisiti e comandi locali
Requisiti: **Node.js** (`>= 22.18`, verificato su `v26.15.0` per eseguire `npm run sim` con type-stripping nativo) e **npm**.

```bash
# Installazione dipendenze di sviluppo
npm install

# Avvio server di sviluppo locale
npm run dev

# Verifica tipi TypeScript (strict)
npm run typecheck

# Build di produzione (cartella dist/)
npm run build

# Anteprima locale della build di produzione
npm run preview

# Test unitari (Vitest)
npm run test

# Simulazioni headless di bilanciamento (disponibile da M1)
npm run sim

# Test end-to-end (Playwright, disponibile con suite E2E)
npm run test:e2e
```

## Provare su smartphone (PWA / GitHub Pages)
> *Segnaposto: al termine delle milestone M6–M7 verranno aggiunti qui il link pubblico GitHub Pages e i dettagli verificati di installazione.*

- **URL GitHub Pages:** `[Da configurare al rilascio su GitHub Pages]`
- **Android (Chrome):** aprire l'URL in Chrome -> menu `⋮` -> **Installa app** / **Aggiungi a schermata Home**.
- **iOS (Safari):** aprire l'URL in Safari -> pulsante **Condividi** -> **Aggiungi alla schermata Home**.
- **Test in rete locale (LAN):** avviare `npm run preview -- --host` dal computer e aprire l'indirizzo IP locale indicato dal terminale sullo smartphone collegato alla stessa rete Wi-Fi (nota: il Service Worker richiede HTTPS su dispositivi remoti o `localhost` in locale).

## Documentazione
- `GDD.md` — Game Design Document completo, regole e *Decisioni autonome*
- `ARCHITECTURE.md` — Architettura tecnica e separazione moduli
- `BACKLOG.md` — Funzionalità previste post-v1.0
