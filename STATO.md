# Meridiana — Stato Lavoro (`branch: restyle`)

> File di tracciamento continuo per ripresa sicura su branch `restyle`.  
> Aggiornato ad ogni commit e push.

## Stato attuale
- **Fase corrente:** **Fase 1 — Laboratorio visivo (`/lab`) e Schermata di partita**
- **Branch attivo:** `restyle`
- **Ultimo step completato:** Step 2 + Step 3 (`sheets.css`, `sheets.ts`, `gameController.ts` riscritti da zero con eliminazione file legacy; pagina `/lab` con tutte le carte/varianti/fiche/tasti/mano 1–8/stati fascia/palco coreografie; build multi-pagina Vite + SW `v3`). `typecheck` 0 errori, `44/44` unit test passati, build iniziale `~90.71 KB` totali.

## Prossimo passo esatto
- **Step 4:** Scrivere ed eseguire la suite Playwright obbligatoria (`tests/e2e/quality-gate.spec.ts` su `360×640`, `390×844`, `430×932` con `/lab`, `2G`, `4G`, `Solitario`, `1` e `8` carte, verifica zero clipping/overlap/scroll/touch `<48px`/console error, ritorno alla Home, test fluidità con `CPU 4×`), cattura e ispezione visiva di tutti gli screenshot e del video turno completo.

## Cosa manca in Fase 1
- Step 4: `quality-gate.spec.ts` + cattura + ispezione visiva + eventuali correzioni.
- Step 5: Merge `restyle` -> `main`, deploy Pages `/Mediana/` e `/Mediana/lab/`, report finale Fase 1 e **STOP in attesa del «sì» utente**.
