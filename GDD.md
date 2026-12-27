# Meridiana — Game Design Document (GDD)

> Documento vivo di design per **Meridiana** (`v1.0.0` — bozza iniziale M0).  
> Le sezioni numeriche di bilanciamento e i risultati delle simulazioni verranno completati nelle milestone **M1** e **M5**.

## 1. Visione generale
- **Genere:** Gioco di carte strategico e di scommesse su plancia compatta (corsie).
- **Giocatori:** 1–4 giocatori:
  - **1 giocatore (Solitario):** sfida contro il **Custode** con progressione sblocchi.
  - **2 giocatori:** Umano vs IA oppure Pass-and-Play sullo stesso dispositivo.
  - **3–4 giocatori (Tutti contro tutti / FFA):** qualsiasi combinazione di giocatori umani in Pass-and-Play e IA nei posti rimanenti, con schermata privacy obbligatoria tra turni umani.
- **Durata partita:** Breve (**4 Ore**), Media (**6 Ore**), Lunga (**8 Ore**).
- **Condizione di vittoria:** Vince chi totalizza più **Sigilli** al termine dell'ultima Ora; in caso di parità, vince chi possiede più **Vex**; ulteriore parità risulta in pareggio condiviso.

## 2. Componenti e plancia
- **Mazzo standard:** 40 carte su 4 Casate (**Alba**, **Zenit**, **Tramonto**, **Notte**), valori `1–10` (2 mazzi / 80 carte in 3 e 4 giocatori).
- **Mercato nero:** Carte forti **11** (6 Vex) e **12** (8 Vex) valide per le combo; Jolly rari **Jolly Eco** (7 Vex) e **Jolly Ladro** (8 Vex), già pagati per lo schieramento.
- **Plancia:** 3 corsie in 1–2 giocatori; 4 corsie in 3–4 giocatori (in M1 verrà verificato tramite simulazione se 3 o 4 corsie sia preferibile a 3 giocatori), massimo 3 slot per giocatore per corsia.
- **Valuta e punti:** Fiches **Vex** (tagli 1, 5, 10; solo valuta fittizia, nessun acquisto o pubblicità) e punti vittoria **Sigilli**.

## 3. Struttura di un'Ora (6 fasi)
Capitale iniziale: **10 Vex**; primo giocatore casuale nell'Ora 1, rotazione oraria nelle Ore successive.
1. **Alba:** +3 Vex (tetto 30), rivelazione delle Leggi correnti e della prossima Ora, annuncio dell'Evento successivo.
2. **Draft:** Mercato con `carte necessarie + 2`; snake-draft 1 carta alla volta (Ora 1: 5 carte; Ore successive: 3 carte). Mano massima: 8 carte (eccesso scartato subito senza Vex).
3. **Mercato nero:** 3 offerte scoperte; massimo 1 acquisto a testa per Ora.
4. **Schieramento:** Gioco a turni di 1 carta in una corsia oppure passo permanente per l'Ora; massimo 1 carta coperta per Ora; costi per fascia (`1–3`: gratis, `4–6`: 1 Vex, `7–8`: 2 Vex, `9–10`: 3 Vex) con possibilità **uso doppio** (scartare carte dalla mano per 1 Vex ciascuna).
5. **Scommesse:** Apertura `1–5 Vex`, chiamata, rilancio (1 rilancio per corsia fino a `+3 Vex`), abbandono (fold), **All-in** e **Raddoppio** personale sulle corsie vinte.
6. **Rivelazione:** Risoluzione corsia per corsia dall'alto in basso secondo l'ordine fisso a 5 passaggi: (1) Valori base + *Umili*, (2) Poteri di Casata (*Alba*, *Zenit*, *Notte*, *Tramonto*), (3) Reliquie, (4) Combo (*Coppia* +4, *Scala* +7, *Affinità* +3, *Dominio* +8), (5) Jolly (*Jolly Eco*, poi *Jolly Ladro*).

## 4. Leggi, Eventi, Reliquie e Solitario (Custode)
- **6 Leggi:** *Quiete*, *Inversione*, *Risonanza*, *Silenzio*, *Strettoia*, *Umili*.
- **4 Eventi:** *Calma*, *Marea alta*, *Marea bassa*, *Zenit d'oro*.
- **8 Reliquie (scelte a inizio Ora 2 e Ora 4):** *Scambio*, *Clessidra*, *Specchio*, *Bussola*, *Velo*, *Corona*, *Fiche d'oro*, *Lanterna*.
- **Solitario vs Custode:** Bersaglio di Forza per corsia, sacchetto rinforzi `{0, 0, 2, 2, 4, 4}`, vincita `2×` Vex, obiettivo base `2 × Ore` Sigilli (da calibrare in M1 nella fascia `25%–75%`).

## 5. Direzione visiva (Material Design 3)
- **6 temi CSS:** *Pastello Alba* (predefinito chiaro), *Sabbia Notturna*, *Salvia*, *Ardesia*, *Indaco*, *Mono*, conformi a WCAG AA.
- **Accessibilità cromatica:** Gradienti dedicati + SVG geometrici per Casata, bordo doppio oro per 11–12, bande diagonali e badge `ECO`/`LADRO` per i Jolly, scala `5:7`.

## Risultati delle simulazioni (M1 e M5)
> *Sezione riservata ai dati reali delle >= 10.000 partite simulate in M1 e alla validazione IA in M5.*

- Vantaggio del primo giocatore (2p / 3p / 4p): `[Da compilare in M1]`
- Confronto 3 vs 4 corsie a 3 giocatori: `[Da compilare in M1]`
- Frequenza combo, scommesse abbandonate, durata media: `[Da compilare in M1]`
- Forza Casate e Reliquie: `[Da compilare in M1]`
- Calibrazione Solitario (prima / dopo): `[Da compilare in M1]`
- Scala competitiva IA (Novizio / Stratega / Oracolo): `[Da compilare in M5]`

## Decisioni autonome
> Registro delle scelte progettuali e risoluzioni di ambiguità adottate autonomamente durante le milestone M0–M7.

| ID | Milestone | Ambito | Decisione adottata e motivazione |
|---|---|---|---|
| `DEC-M0-01` | M0 | Repository e PDF preesistenti | I 4 file PDF preesistenti nella root (`LEZIONE 1.pdf`, `LEZIONE 2.pdf`, `Manuale_Trabocchetti_Esame_C11.pdf`, `Scheda_Fase2_Calisthenics.pdf`) restano intatti e non tracciati tramite `.gitignore` (`*.pdf`, `*.PDF`). |
| `DEC-M0-02` | M0 | Ramo e normalizzazione fine riga | Il repository è inizializzato esplicitamente su `main` (`git init -b main`) con `.gitattributes` (`* text=auto eol=lf`, `*.pdf binary`) per neutralizzare `init.defaultbranch=master` e `core.autocrlf=true` dell'ambiente Windows. |
| `DEC-M0-03` | M0 | Toolchain TS strict & simulazione nativa | `typescript` fissato a `^5.8.0` (evitando breaking API di `typescript@7.1.2`), `vitest` + `@vitest/coverage-v8` allineati a `5.1.2`, `@playwright/test` al posto di `playwright` nudo; `npm run sim` esegue `node tests/sim/run.ts` usando il supporto nativo `strip` di Node v26 con `allowImportingTsExtensions`, `verbatimModuleSyntax` ed `erasableSyntaxOnly`. |
| `DEC-M0-04` | M0 | Base URL GitHub Pages e CI | `vite.config.ts` imposta `base: process.env.VITE_BASE ?? './'` per funzionare sia in locale sia su sottopercorsi GitHub Pages; il workflow `.github/workflows/deploy.yml` è pianificato in `M7_FINAL` (`F34`). |
