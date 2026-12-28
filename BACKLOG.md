# Meridiana — Backlog Post-v1.0

> Rilascio **`v1.0.0` completato (M0–M7)**: l'app resta al 100% client-side, offline e senza backend. Le idee seguenti rappresentano possibili evoluzioni future successive alla `v1.0.0`.

## 1. Multigiocatore online (Priorità alta)
- Stanze private tramite codice invito e sincronizzazione basata sulle azioni deterministiche del motore `(state, action)`.
- Matchmaking asincrono o in tempo reale per 2–4 giocatori con timer di turno configurabile e gestione riconnessione.

## 2. Account giocatore e profili cloud (Priorità media)
- Autenticazione opzionale per sincronizzare statistiche (`1p/2p/3p/4p`), sblocchi del Custode e preferenze tra più dispositivi mantenendo il funzionamento ospite offline.

## 3. Classifiche e stagioni (Priorità media)
- Classifiche globali e tra amici basate su punteggio Elo / Glicko-2 separato per formato (2p, 3p, 4p) e sfide giornaliere contro il Custode con seme condiviso.

## 4. Modalità Campagna (Priorità media)
- Campagna narrativa in solitario attraverso le 4 Casate (**Alba**, **Zenit**, **Tramonto**, **Notte**) con regole speciali per scenario, boss Custodi tematici e Reliquie esclusive sbloccabili.

## 5. Strumenti avanzati e qualità della vita (Priorità bassa)
- Esportazione e condivisione replay deterministici tramite seme + lista azioni JSON.
- Analizzatore post-partita con grafico dell'andamento di Forza, Vex e probabilità stimate dall'Oracolo.
- Nuove Leggi, Eventi ed espansioni opzionali attivabili dal menu di configurazione partita.
