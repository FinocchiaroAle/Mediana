# Meridiana — Stato Lavoro (`branch: restyle`)

> File di tracciamento continuo per ripresa sicura su branch `restyle`.  
> Aggiornato ad ogni commit e push.

## Stato attuale
- **Fase corrente:** **Fase 1 COMPLETATA (in attesa del «sì» utente prima della Fase 2)**
- **Branch attivo:** `restyle` (unito su `main` a build e test verdi)
- **Cosa è completo in Fase 1:**
  - Design system modulare (`src/styles/tokens.css`, `base.css`, `cards.css`, `game.css`, `sheets.css`, `lab.css`): griglia 4 px, scala raggi unica (`12 px` carte/slot, `24 px` pannelli/fasce/dock/sheet, pillole `999 px`), 4 temi (`Biscotto`, `Grafite`, `Oceano`, `Smeraldo`) con crossfade `400 ms`, font locale `Outfit` (`>= 12 px` ovunque, corpo `>= 14 px`, punteggi `>= 24 px`, titoli `34–44 px`), `100dvh` + `safe-area` + `theme-color`.
  - Componenti visivi (`src/ui/icons.ts`, `cardArt.ts`, `chips.ts`, `cardComponent.ts`): 1 famiglia di icone SVG (`stroke-width: 2`), arte geometrica progressiva per Casata/valore, finitura oro `11/12`, Jolly olografici interattivi, dorso quadrante meridiana, fiche poker SVG `>= 28 px` impilate.
  - Motore movimento (`src/motion/motionEngine.ts`, `gestureDrag.ts`, `choreographies.ts`, `src/audio/synth.ts`): molle `snappy` / `soft` / `juicy`, coda con priorità, FLIP reale, `skipAll` sincrono, drag `1:1` con inerzia/inclinazione/aggancio magnetico, pressione lunga su carta/fascia/Custode.
  - Plancia di partita orizzontale zero-scroll (`src/ui/laneRow.ts`, `handFan.ts`, `sheets.ts`, `gameController.ts`) e Laboratorio `/lab` (`lab/index.html`, `src/lab/labPage.ts`) con tutte le varianti, mano `1–8`, stati fascia e 12 coreografie avviabili.
  - Suite E2E obbligatoria (`tests/e2e/quality-gate.spec.ts` + `smoke.spec.ts`): `8/8` passati su `360×640`, `390×844`, `430×932` e throttling `CPU 4×`; `44/44` unit test; `typecheck` 0 errori; peso bundle iniziale `~91 KB` gzip (`< 250 KB`).

## Prossimo passo esatto
- Attendere la risposta esplicita («sì») dell'utente sulla Fase 1 (`/lab` e schermata partita) prima di iniziare la **Fase 2** (`Splash`, `Benvenuto Ospite`, affinamento coreografie, `Tutorial giocato ~2 min`, `Audio/Vibrazione`).

## Problemi aperti / Note
- Test su dispositivo fisico Android / iOS non ancora eseguibili da ambiente headless (verificato in emulazione mobile Chromium + throttling `CPU 4×`).
