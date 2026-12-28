# Meridiana — Stato Lavoro (`branch: restyle`)

> File di tracciamento continuo per ripresa sicura su branch `restyle`.  
> Aggiornato ad ogni commit e push.

## Stato attuale
- **Fase corrente:** **Fase 1 — Laboratorio visivo (`/lab`) e Schermata di partita**
- **Branch attivo:** `restyle`
- **Ultimo step completato:** Step 4 (motore fisico molle + coda con priorità + FLIP + tap-to-skip `motionEngine.ts`, drag 1:1 con aggancio magnetico `gestureDrag.ts`, 12 coreografie `choreographies.ts`, audio Web Audio con micro-variazioni `synth.ts`).

## Prossimo passo esatto
- **Step 5:** Ventaglio matematico `1–8` carte (`handFan.ts`), fasce orizzontali impilate `>= 118px` (`laneRow.ts`, 4G espandibili, Solitario Custode), CSS partita & modali (`game.css`, `sheets.css`), e schermate (`sheets.ts`, `gameScreen.ts`).

## Cosa manca in Fase 1
- Step 5: `handFan.ts`, `laneRow.ts`, `game.css`, `sheets.css`, `sheets.ts`, `gameScreen.ts`.
- Step 6: Pagina `/lab` (`lab/index.html`, `src/lab/labPage.ts`, `src/styles/lab.css`, `vite.config.ts`, `public/sw.js`).
- Step 7: Suite Playwright (`quality-gate.spec.ts` su `360×640`, `390×844`, `430×932`, 2G/4G/Solitario, `1/8` carte, CPU `4×`), ispezione screenshot & video, merge su `main` e stop in attesa del «sì».
