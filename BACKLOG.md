# Meridiana — Backlog Completo (Piano a Piccoli Passi, Fasi 1 → 5)

> Branch attivo: **`restyle`**. Si porta su `main` solo a build e test verdi.  
> **Nota integrità classifiche:** le statistiche partita arrivano dal dispositivo e sono falsificabili lato client; la classifica vale **solo fra amici**.

---

## Fase 1 — Laboratorio visivo (`/lab`) e Schermata di partita *(in corso — STOP prima della Fase 2)*
1. **Token e base mobile (`tokens.css`, `base.css`, `index.html`):** griglia da `4 px`, scala raggi unica (`12 px` carte/slot, `999 px` tasti pieni a pillola, `24 px` pannelli/fasce/dock), crossfade temi `400 ms`, profondità 3 livelli con filo di luce e grana, font locale `Outfit` (`>= 12 px` ovunque, testo `>= 14 px`, numeri chiave `>= 24 px`, titoli `32–56 px`), `100dvh` + `safe-area` + `theme-color` identici al fondo `--bg`.
2. **Carte, dorso meridiana, fiche e icone:** 1 componente carta in 6 varianti (`mano`, `fascia`, `ingrandita`, `coperta`, `disabilitata`, `selezionata`), illustrazioni SVG progressive per valore, `11/12` dorate, Jolly olografici interattivi, dorso quadrante meridiana, fiche poker SVG (`>= 28 px`) impilate, 1 famiglia di icone uniformi (`stroke-width: 2`).
3. **Motore animazioni & drag (`src/motion/`):** gestore unico con 3 molle (`snappy`, `soft`, `juicy`), coda con priorità, FLIP reale, `skipAll` sincronizzato con lo stato, drag `1:1` con inerzia/inclinazione/aggancio magnetico sullo slot, pressione lunga su carta/fascia/Custode, Web Audio con micro-variazioni.
4. **Plancia orizzontale & `/lab`:** budget `360×640` (`48 + 3×118 + 24 + 108 + 56 px`, zero scroll), ventaglio matematico `1–8` carte senza tagli, 4G compatte con espansione al tocco, Solitario Custode orizzontale, Draft a griglia bilanciata con mano visibile, pagina `/lab` con tutte le animazioni avviabili da un tasto, suite Playwright (`360×640`, `390×844`, `430×932`, `4× CPU`), verifica screenshot/video e attesa **"sì"** utente.

---

## Fase 2 — Gioco completo, Coreografie, Audio e Tutorial
1. **Splash meridiana & Benvenuto Ospite:** splash animato `<= 1,5 s` (saltabile al tocco) che disegna la meridiana; schermata iniziale con *Continua*, *Gioca*, *Impara giocando*, *Impostazioni* e barra inferiore (`Home`, `Amici`, `Profilo`) nascosta in partita.
2. **Rifinitura completa 12 coreografie & timing target:** transizioni morphing tra schermate (`300 ms`), flip in volo coperta, lancio fiche (`500 ms`), rivelazione con vignetta (`700 ms/carta`), linea luminosa combo (`500 ms`), inondazione vittoria + Sigillo (`800 ms`), uscita sconfitta (`500 ms`), arco del sole & cambio cielo (`900 ms`), pioggia fine partita e medaglie/XP.
3. **Audio & Vibrazione completi:** variazione timbrica per ogni evento + musica/ambiente opzionale e toggle in Impostazioni.
4. **Tutorial giocato (`~2 min`):** 5+ passi guidati (scegli -> posa -> combo -> punta -> rivela -> vinci), spotlight preciso, `<= 12` parole per passo, avanzamento solo agendo, saltabile/ripetibile, zero dipendenza dall'account.

---

## Fase 3 — Account, Profilo e Sincronizzazione (Supabase)
1. **Guida configurazione utente + migrazioni SQL (`supabase/migrations/`):** tabella `profiles`, `match_results`, `achievements`, `saves` con RLS rigorosa (nessuna email esposta, `delete_account` RPC sicura, sola `anon` key pubblica nel client).
2. **Caricamento lazy `supabase-js`:** gioco 100% offline/ospite senza rete; modulo account caricato solo su richiesta.
3. **Accesso & Registrazione:** `Accedi`, `Registrati` (username `3–16` unico live, email, password min 8 con mostra/nascondi, avatar), `Continua con Google`, `Gioca come ospite`, recupero password condizionato a SMTP configurato.
4. **Profilo & Progressione:** avatar geometrico componibile (forma/colore/simbolo), codice amico copiabile, livello & barra XP animata, statistiche complete, ultime `20` partite, `>= 12` obiettivi con medaglie + sblocchi Solitario, migrazione automatica dati ospite al primo signup, elimina account a doppia conferma.

---

## Fase 4 — Amici, Presenza e Classifica
1. **Migrazioni `friendships` & `blocks` + RLS testata:** limite richieste, una sola riga per coppia, visibilità protetta post-blocco.
2. **Flusso Amici:** ricerca username/codice amico, invio/accetta/rifiuta/annulla richieste con badge contatore sulla barra, lista amici con presenza online/ultimo accesso, profilo amico con confronto statistiche, classifica fra amici per vittorie e livello (documentata come locale/sociale), rimuovi e blocca, stati vuoti illustrati e gestione elegante offline / pausa free-tier Supabase.

---

## Fase 5 — Rifinitura (3 Giri Completi di Revisione)
1. **Giro 1:** partita completa end-to-end (Ospite + Account + 2G + 4G + Solitario), cattura di ogni stato, lista **10 difetti peggiori**, correzione immediata.
2. **Giro 2:** ripetizione test + controllo rete assente/lenta + flussi amicizia/blocco/eliminazione account + lista **10 difetti peggiori**, correzione.
3. **Giro 3 & Rilascio finale:** ultimo giro completo + CPU rallentata `4×` + ispezione visiva integrale screenshot/video + merge finale verificato su `main`.
