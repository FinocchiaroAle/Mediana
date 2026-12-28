# Meridiana — Stato Lavoro (`branch: restyle`)

> File di tracciamento continuo per ripresa sicura su branch `restyle`.  
> Aggiornato ad ogni commit e push.

## Stato attuale
- **Fase corrente:** **Fase 1 — Laboratorio visivo (`/lab`) e Schermata di partita**
- **Branch attivo:** `restyle`
- **Ultimo step completato:** Step 1 aggiornato al prompt completo (`BACKLOG.md` piano 5 fasi, scala raggi unica `12/24/999 px`, crossfade temi `400 ms`, titoli `34–44 px`, ventaglio `handFan.ts`, fasce orizzontali `laneRow.ts`, CSS `game.css`).

## Prossimo passo esatto
- **Step 2:** Costruire `src/styles/sheets.css`, `src/ui/sheets.ts` (Home con barra inferiore + Draft bilanciato + Nuova Partita + Pausa + Fine Partita + Ispettori + 4G espansa + Scommesse), riscrivere `src/ui/gameController.ts` e rimuovere i vecchi file v1/v2 superati (`layout.css`, `components.css`, `motion.css`, `gameBoard.ts`, ecc.).

## Cosa manca in Fase 1
- Step 2: `sheets.css`, `sheets.ts`, `gameController.ts`, aggiornamento `src/main.ts`, pulizia file legacy.
- Step 3: Pagina `/lab` (`lab/index.html`, `src/lab/entry.ts`, `src/lab/labPage.ts`, `src/styles/lab.css`, `vite.config.ts`, `public/sw.js` `v3`).
- Step 4: Suite Playwright obbligatoria (`quality-gate.spec.ts` su `360×640`, `390×844`, `430×932`, 2G/4G/Solitario, `1/8` carte, CPU `4×`) + cattura & ispezione screenshot/video.
- Step 5: Merge `restyle` -> `main` solo a build e test verdi, deploy Pages `/Mediana/` e `/Mediana/lab/`, report + STOP in attesa del «sì» utente.
