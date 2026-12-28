# Meridiana — Stato Lavoro (`branch: restyle`)

> File di tracciamento continuo per ripresa sicura su branch `restyle`.  
> Aggiornato ad ogni commit e push.

## Stato attuale
- **Fase corrente:** **Fasi 3 & 4 COMPLETATE -> Avvio Fase 5 (3 giri completi di revisione, E2E obbligatori, Lighthouse e Rilascio)**
- **Branch attivo:** `restyle`
- **Completato finora:**
  - **Fase 1:** `/lab`, design system token 4px, carte & fiche SVG, plancia orizzontale zero-scroll.
  - **Fase 2:** Splash meridiana (`<= 1.15 s` saltabile), Welcome screen, avatar geometrico componibile, Home con pill profilo & nav inferiore, musica ambiente Web Audio, riepilogo animato, tutorial anti-blocco.
  - **Fase 3:** `@supabase/supabase-js` in lazy-load (`chunk` separato `58.11 KB` gzip; caricamento iniziale `~110.3 KB < 250 KB`), migrazioni SQL + RLS strict + `delete_my_account()` + script verifica `rls_security.sql`, progressione/XP/12 obiettivi/storico 20 partite (`src/progression/profileData.ts`), adapter unificato locale + Supabase (`src/backend/`), Auth & Profilo completo, guida `SUPABASE_SETUP.md`.
  - **Fase 4:** Schermata Amici completa (`src/ui/friendsScreen.ts`): ricerca per nome/codice amico, richieste in ingresso/uscita + badge nav, presenza online/ultimo accesso, confronto profilo amico, classifica fra amici per vittorie/livello, rimozione/blocco, stati vuoti ed errori rete offline/pausa con Riprova.

## Prossimo passo esatto
- **Fase 5:** Suite Playwright completa (`tests/e2e/full-flows.spec.ts` + aggiornamento `smoke.spec.ts`/`quality-gate.spec.ts` per ospite/registrato, 2G/4G/Solitario, 1/8 carte, offline/rete lenta, tutorial, account+amici+blocco+elimina, `CPU 4×`), 3 giri completi di revisione visiva (`REVIEW_ROUNDS.md`) con ispezione reale degli screenshot e video turno finale, Lighthouse, merge su `main` e verifica deploy live.
