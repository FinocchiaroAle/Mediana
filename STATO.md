# Meridiana — Stato Lavoro (`branch: restyle`)

> File di tracciamento continuo su branch `restyle`.  
> Tutte le 5 fasi completate, verificate e portate su `main`.

## Stato attuale
- **Fase corrente:** **COMPLETATO (Fasi 1 → 5)**
- **Branch attivo:** `restyle` (unito su `main` a build e test verdi)
- **Riepilogo Fasi completate:**
  - **Fase 1 (Laboratorio visivo & Plancia):** `/lab`, design system `4 px` + scala raggi unica (`12 px` / `24 px` / `999 px`), 4 temi AA, carte collezionabili e fiche poker SVG, motore a molle + drag `1:1`, plancia orizzontale zero-scroll (`360×640`, `390×844`, `430×932`).
  - **Fase 2 (Gioco completo & Tutorial):** Splash meridiana (`<= 1,15 s` saltabile), Benvenuto primo avvio, avatar geometrico, musica ambiente Web Audio opt-in, transizioni `300 ms`, contatori animati + XP fine partita, tutorial giocato anti-blocco in 6 passi.
  - **Fase 3 (Account, Profilo & Supabase):** `@supabase/supabase-js` in lazy-load (`58,11 KB` gzip separato; primo caricamento `~111 KB` con font `Outfit`), migrazioni SQL + RLS rigorosa + `delete_my_account()` + script verifica `rls_security.sql`, progressione/XP/12 medaglie SVG distinte/storico 20 partite, migrazione ospite->account senza perdite, guida `SUPABASE_SETUP.md`.
  - **Fase 4 (Amici & Classifica):** ricerca per nome/codice `MRD-`, richieste + badge nav, stato online/ultimo accesso, confronto profilo amico, classifica locale fra amici (Vittorie/Livello), rimozione, blocco, gestione errori offline e pausa free-tier.
  - **Fase 5 (3 Giri di Revisione & Qualità):** 3 giri documentati in `REVIEW_ROUNDS.md`, `47/47` unit test, `13/13` Playwright E2E, Lighthouse (`Performance 94`, `Accessibility 100`, `Best Practices 100`), merge su `main` e verifica HTTP 200 live.
