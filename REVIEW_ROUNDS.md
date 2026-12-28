# Meridiana — 3 Giri Completi di Revisione (Qualità Visiva e UX)

---

## Giro 1 — Analisi visiva e test completi su screenshot `restyle_final/` + suite E2E

### I 10 difetti peggiori rilevati e corretti
1. **Tutorial spotlight fuori bersaglio al primo frame (`09_tutorial.png`):** `playDealSequence()` animava le 3 carte in volo mentre `requestAnimationFrame` calcolava il riquadro spotlight sullo slot a riposo, evidenziando uno slot ancora vuoto. **Fix:** disattivato il volo iniziale nel tutorial (`!this.tutorialActive`) così le carte nascono già allineate nello spotlight.
2. **Toast sovrapposto a bottoni in Impostazioni e Confronto Amico (`05_settings.png`, `07_friend_compare.png`):** `.micro-toast` fissato in basso (`~180px`) finiva sopra i controlli centrali dei fogli/Home e persisteva al cambio schermata. **Fix:** spostato in alto sotto la top bar (`pointer-events: none`) e azzeramento di `toastMessage` su apertura overlay, nuova partita e tutorial.
3. **Transizione schermata con `scale(0.985)` (`playScreenTransition`):** portava l'altezza reale dei pulsanti da `48px` a `47.3px` durante i primi 300ms. **Fix:** animazione basata solo su traslazione verticale `10px -> 0` + `opacity` preservando rigorosamente `>= 48.0px`.
4. **Confronto Amico con testi spezzati su 2 righe (`07_friend_compare.png`):** `AliceSole: 1 · BobNotte: 1` si spezzava male con punto sospeso. **Fix:** due righe ordinate e allineate dentro ogni scheda (`Tu` / `Amico`).
5. **12 Obiettivi con icona generica (`11_profile_stats_medals.png`):** 11 obiettivi usavano la stessa icona `info`. **Fix:** creato `src/ui/achievementArt.ts` con **12 medaglie SVG geometriche illustrate distinte**.
6. **Classifica fra amici senza il giocatore corrente (`06_friends_leaderboard.png`):** la classifica mostrava solo gli amici escludendo l'utente stesso (`Tu`). **Fix:** incluso `Tu (<username>)` evidenziato nella classifica condivisa.
7. **Icona robot su tab Amici:** `nav-tab-friends` e l'empty state usavano `bot` anziché un'icona umana per gli amici. **Fix:** aggiunta icona uniforme `friends` (due figure) in `src/ui/icons.ts`.
8. **Impostazioni ridondanti e lunghe su 360×640 (`05_settings.png`):** il blocco `Statistiche locali` duplicava la scheda Profilo allungando inutilmente il foglio. **Fix:** snellito il foglio Impostazioni concentrandolo su temi, musica, audio, vibrazione, animazioni ridotte, account e versione.
9. **Top bar a fine partita mostrava fase precedente (`10_gameover_xp.png`):** la pillola riportava `Reliquia` invece di `Finale` quando usciva il riepilogo. **Fix:** etichetta `Finale` esplicita in `view.phase === 'game_over'`.
10. **Copertura E2E partita completa con Reliquia/Scarto:** il bot di test si fermava sulla scelta Reliquia al Turno 2. **Fix:** aggiunta gestione di `relic-*` e `discard-card-*` in `tests/e2e/full-flows.spec.ts` + verificato arrivo a `gameover-sheet` con XP e medaglie.

---

## Giro 2 — Seconda passata di rifinitura su `restyle_final/`

### Difetti & migliorie applicate al Giro 2
1. **Posizionamento toast sopra la scheda `Aggiungi amico` (`06_friends_leaderboard.png`):** con `top: calc(topbar + 8px)` il toast *«Amicizia stretta!»* sfiorava l'intestazione della card `Aggiungi amico` su tab Amici. **Fix:** alzato in cima allo schermo (`top: max(var(--space-2), env(safe-area-inset-top))`) nello spazio tra profilo ed impostazioni.
2. **Persistenza toast tra tab diverse (`Home` <-> `Amici` <-> `Profilo`):** un avviso aperto in una scheda restava visibile cambiando tab. **Fix:** azzeramento di `toastMessage` al cambio tab in `onSelectTab`.
3. **Respiro Home con `Continua` su `360×640`:** ridotto il padding/altezza showcase sotto `max-height: 670px` per evitare compressioni quando è visibile anche il tasto *Continua*.
4. **Versionamento Service Worker:** aggiornato `CACHE_NAME` a `meridiana-cache-v4` in `public/sw.js` per invalidare i vecchi asset e includere i nuovi chunk/icone.
5. **Verifica completa flussi Account & Amici E2E (`full-flows.spec.ts`):** coperti live username check, errore password, amicizia per codice `MRD-`, accettazione con badge, classifica, confronto, blocco, offline con `Riprova`, rete lenta `350 ms` ed eliminazione account a doppia conferma.

---

## Giro 3 — Verifica finale, video completo e audit Lighthouse

### Controlli eseguiti al Giro 3
1. **Posizionamento contestuale di `.micro-toast` (`src/styles/game.css`):** separato il posizionamento su Home/Tab (`bottom: 92px`, sopra `.bottom-nav` senza toccare l'avatar nell'header né `Aggiungi amico`) rispetto ai modali aperti (`top: max(var(--space-2), env(safe-area-inset-top))`) e alla plancia di partita (`bottom: footer + hand + 16px`).
2. **Audit Lighthouse reale (mobile preset su preview di produzione):** **Performance `94`**, **Accessibility `100`**, **Best Practices `100`**.
3. **Suite completa verificata dopo l'ultima modifica:**
   - `npm run typecheck`: `0` errori.
   - `npm test`: `12/12` file, `47/47` test verdi (inclusi motore 1–4G, isolamento IA, contrasto AA su tutti i temi, store, progressione/12 obiettivi e adapter auth/amici).
   - `npx playwright test`: **`13/13` test E2E verdi** su `360×640`, `390×844` e `430×932` con throttling `CPU 4×`, rete assente e rete lenta.
   - Ispezione visiva diretta degli screenshot rigenerati (`01`..`11` + `lab` + `2G`/`4G`/`Solitario`) e del video turno completo `turno_completo_final.webm`.
