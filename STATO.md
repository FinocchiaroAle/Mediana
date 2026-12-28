# Meridiana — Stato Lavoro (`branch: restyle`)

> File di tracciamento continuo per ripresa sicura su branch `restyle`.  
> Aggiornato ad ogni commit e push.

## Stato attuale
- **Fase corrente:** **Fase 2 COMPLETATA -> Avvio Fase 3 (Account, Profilo, Progressione e Supabase)**
- **Branch attivo:** `restyle`
- **Completato finora:**
  - **Fase 1:** `/lab`, design system token 4px, carte collezionabili e fiche poker SVG, plancia orizzontale zero-scroll (`360×640`, `390×844`, `430×932`), quality-gate `8/8`.
  - **Fase 2:** Splash animato meridiana (`<= 1.15 s` saltabile, `src/ui/splash.ts`), schermata Benvenuto primo avvio (`src/ui/welcomeScreen.ts`), avatar geometrico SVG (`src/ui/avatar.ts`), Home con chip profilo + nav inferiore (`Home`, `Amici` con badge, `Profilo`), musica ambiente Web Audio opt-in (`src/audio/synth.ts`), transizione schermate `300 ms` (`playScreenTransition`), riepilogo fine partita a contatori animati + XP/obiettivi (`renderGameOverSheet`), tutorial giocato blindato anti-blocco (`src/ui/playableTutorial.ts`) fino a Rivelazione completa.

## Prossimo passo esatto
- **Fase 3:** Installare `@supabase/supabase-js` in lazy-load dinamico, creare migrazioni SQL + RLS + test sicurezza in `supabase/`, progressione/XP/12 obiettivi/storico 20 partite (`src/progression/profileData.ts`), adapter unificato locale + Supabase (`src/backend/`), schermate Account e Profilo e guida `SUPABASE_SETUP.md`.
