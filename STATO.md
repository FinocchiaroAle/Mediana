# Meridiana — Stato Lavoro (`branch: restyle`)

> File di tracciamento continuo per ripresa sicura su branch `restyle`.  
> Aggiornato ad ogni commit e push.

## Stato attuale
- **Fase corrente:** **Fase 1 — Laboratorio visivo (`/lab`) e Schermata di partita**
- **Branch attivo:** `restyle`
- **Ultimo step completato:** Step 2 (token unificati `tokens.css`, shell `base.css`, `index.html`, `manifest.webmanifest`) & Step 3 (carte geometriche progressive `cardArt.ts`, dorso meridiana, fiche poker SVG `>= 28px` `chips.ts`, icone uniformi `icons.ts`, `cardComponent.ts`, `cards.css`).

## Prossimo passo esatto
- **Step 4:** Costruire il motore animazioni unificato a molle + coda con priorità + FLIP + drag fisico 1:1 con aggancio magnetico + 12 coreografie + Web Audio variato (`src/motion/*`, `src/audio/synth.ts`).

## Cosa manca in Fase 1
- Step 4: `src/motion/motionEngine.ts`, `gestureDrag.ts`, `choreographies.ts`, micro-variazioni `src/audio/synth.ts`.
- Step 5: `src/ui/handFan.ts`, `src/ui/laneRow.ts`, `src/styles/game.css`, `src/styles/sheets.css`, `src/ui/sheets.ts`, `src/ui/gameScreen.ts`.
- Step 6: Pagina laboratorio visivo `/lab` (`lab/index.html`, `src/lab/labPage.ts`, `src/styles/lab.css`, `vite.config.ts`, `public/sw.js`).
- Step 7: Suite Playwright obbligatoria (`quality-gate.spec.ts` su `360×640`, `390×844`, `430×932`, 2G/4G/Solitario, 1/8 carte, `4× CPU`), ispezione visiva screenshot + video, merge su `main` e stop in attesa del «sì».
