# Meridiana — Game Design Document (GDD)

> Documento di design completo per **Meridiana** (`v1.0.0` — completato **M0–M7**).  
> Tutte le regole, le calibrazioni numeriche delle simulazioni (`M1` e `M5`) e le decisioni autonome implementative sono consolidate nella versione `1.0.0`.

---

## 1. Visione generale
- **Genere:** Gioco di carte strategico e di scommesse su plancia compatta (corsie).
- **Giocatori:** 1–4 giocatori:
  - **1 giocatore (Solitario vs Custode):** sfida contro il **Custode** con bersagli crescenti per corsia, sacchetto rinforzi e progressione di sblocchi.
  - **2 giocatori:** Umano vs IA oppure Pass-and-Play sullo stesso dispositivo.
  - **3–4 giocatori (Tutti contro tutti / FFA):** qualsiasi combinazione di giocatori umani in Pass-and-Play e IA nei posti rimanenti, con schermata privacy obbligatoria tra turni umani.
- **Durata partita:** Breve (**4 Ore**), Media (**6 Ore**), Lunga (**8 Ore**).
- **Condizione di vittoria:**
  - **2–4 giocatori:** vince chi totalizza più **Sigilli** al termine dell'ultima Ora; in caso di parità, vince chi possiede più **Vex**; ulteriore parità determina un pareggio condiviso.
  - **Solitario (1 giocatore):** vittoria se al termine dell'ultima Ora si raggiungono almeno `2 × Ore` **Sigilli** (`8` in Breve, `12` in Media, `16` in Lunga).

---

## 2. Componenti e plancia
- **Mazzo standard:** 40 carte uniche su 4 Casate (**Alba**, **Zenit**, **Tramonto**, **Notte**), valori `1–10` (`40` carte in 1–2 giocatori; `2` mazzi / `80` carte con ID fisici distinti in 3–4 giocatori). Quando il mazzo di pesca si esaurisce, la pila degli scarti standard viene rimescolata deterministicamente nel mazzo senza toccare mani, plancia o Mercato nero.
- **Mercato nero:** pool composto per ogni mazzo base da **4 carte `11`** (una per Casata, costo **6 Vex**), **4 carte `12`** (una per Casata, costo **8 Vex**), **2× `Jolly Eco`** (costo **7 Vex**) e **2× `Jolly Ladro`** (costo **8 Vex**): `12` carte totali in 1–2p, `24` in 3–4p. Le carte `11` e `12` valgono per tutte le combo (*Coppia*, *Scala*, *Affinità*, *Dominio*); i Jolly hanno valore base `0`, occupano 1 slot e sono monouso per l'Ora. Tutte le carte del Mercato nero sono già pagate per lo schieramento (`0` Vex di costo di gioco) e hanno una pila di scarto separata (`blackMarketDiscard`) per evitare che rientrino nei Draft standard.
- **Plancia:**
  - **1–2 giocatori:** `3` corsie.
  - **3 giocatori:** **`3` corsie** (bloccate empiricamente in M1 tramite simulazione su 4.000 partite: rispetto a 4 corsie quasi dimezza le corsie non contese `15,53%` vs `28,91%` e aumenta le combo di Coppia del `+47%`).
  - **4 giocatori:** `4` corsie.
  - **Slot:** massimo `3` carte per giocatore per corsia (`2` sotto la Legge *Strettoia*).
- **Valuta e punti vittoria:** fiches **Vex** (tagli fittizi `1`, `5`, `10`; nessuna valuta reale, acquisto o pubblicità) e punti vittoria **Sigilli**.

---

## 3. Struttura di un'Ora (6 fasi)
Ogni giocatore inizia la partita con **10 Vex** e `0` **Sigilli**. Il primo giocatore dell'Ora 1 è estratto casualmente dal PRNG con seed; nelle Ore successive ruota in senso orario.

0. **Scelta Reliquie (inizio Ora 2 e Ora 4):**
   - Prima dell'Alba delle Ore `2` e `4`, vengono rivelate `giocatori + 2` Reliquie distinte (`4` in 2p, `5` in 3p, `6` in 4p; dando priorità a quelle non ancora possedute e completando con le rimanenti così da garantire sempre `6` offerte nell'Ora 4 in 4p). Ogni giocatore, in ordine orario dal primo giocatore, ne sceglie `1` che non possiede già (*Corona* richiede la scelta immediata della corsia bersaglio).
   - In **Solitario** vengono rivelate fino a `3` Reliquie sbloccate non ancora possedute (escluse *Lanterna* e *Scambio*).
1. **Alba:**
   - Ogni giocatore riceve **+3 Vex** base, modificati dall'Evento corrente (*Marea alta*: `×2` = `+6`; *Marea bassa*: `÷2` per eccesso = `+2`; *Calma*/*Zenit d'oro*: `+3`), più `+1 Vex` da **Clessidra** (applicato dopo il modificatore dell'Evento).
   - Il tetto di **30 Vex** si applica solo alle entrate dell'Alba: se un giocatore ha già `>= 30 Vex` mantiene i propri Vex; altrimenti sale fino a `min(30, vex + guadagnoAlba)`.
   - Vengono rivelate le Leggi correnti e della prossima Ora su tutte le corsie e viene annunciato l'Evento dell'Ora successiva (nell'Ora 1 l'Evento corrente è sempre *Calma*).
2. **Draft:**
   - Vengono scoperte `carte necessarie + 2` carte dal mazzo standard (`5 × N + 2` nell'Ora 1, `3 × N + 2` nelle Ore `2+`).
   - **Snake-draft** 1 carta alla volta dal primo giocatore: andata `P0 -> ... -> Pn-1`, ritorno `Pn-1 -> ... -> P0`, alternando nei giri successivi. Le `2` carte rimaste passano negli scarti standard.
   - **Limite mano (8 carte):** eventuale eccesso al termine del Draft (o dopo un acquisto al Mercato nero o un rientro di *Tramonto*) viene scartato immediatamente senza ricevere Vex.
3. **Mercato nero:**
   - Vengono scoperte **3 offerte** (senza rimpiazzo durante l'Ora). In senso orario dal primo giocatore, ciascuno può acquistare al massimo `1` carta pagandone il costo in Vex (l'uso doppio non si applica al Mercato nero). Le offerte invendute vanno negli scarti del Mercato nero.
4. **Schieramento:**
   - Turni in senso orario; chi passa (`PASS_SCHIERAMENTO`) non rientra più nella fase per l'Ora corrente.
   - Un giocatore può giocare `1` carta in una corsia con slot disponibili (massimo **1 carta coperta** per Ora; i Jolly possono essere giocati **solo scoperti**), oppure usare **Scambio** (1/Ora al posto dello schieramento) o usare **Lanterna** (azione gratuita 1/Ora prima di agire).
   - **Costi di schieramento:** `1–3` = gratis (`0 Vex`), `4–6` = `1 Vex`, `7–8` = `2 Vex`, `9–10` = `3 Vex`, carte Mercato nero / Jolly = `0 Vex`. Le carte coperte pagano comunque il proprio costo di schieramento.
   - **Uso doppio:** quando si paga un costo di schieramento o una scommessa (*Open*, *Call*, *Raise*, *All-in*), è possibile scartare dalla mano altre `k` carte (`k <= importo dovuto`, mai la carta stessa appena giocata) riducendo di `1 Vex` ciascuna i gettoni dovuti (senza generare Vex extra).
5. **Scommesse:**
   - **2–4 giocatori:** giro orario dal primo giocatore. Un giocatore può **Aprire** (`1–5 Vex` oppure *All-in*) su una corsia non ancora scommessa dove possiede almeno `1` carta e almeno `1` avversario possiede almeno `1` carta (evitando farming su corsie deserte), oppure **Passare**. Quando una corsia viene aperta, gli altri contendenti con carte in quella corsia rispondono in senso orario con **Call**, **Raise** (`+1..+3 Vex` oppure *All-in*, massimo **1 rilancio per corsia**; chi aveva già chiamato ha diritto a 1 risposta post-rilancio) o **Fold** (esce dalla contesa della corsia rinunciando ai propri Vex già nel piatto). Quando la contesa della corsia si chiude, eventuale eccesso non coperto del miglior scommettitore rispetto al secondo maggiore contributore viene rimborsato immediatamente. Se tutti gli avversari foldano con `0`, la puntata ritorna all'apertura (nessun piatto conteso, nessun bonus All-in né *Fiche d'oro*). Con *All-in* coperto e vittoria della corsia, il banco aggiunge un bonus pari alla puntata coperta del vincitore. Le scommesse muovono solo Vex.
   - **Solitario:** il giocatore può aprire `1–5 Vex` o *All-in* su ciascuna corsia dove ha almeno `1` carta (1 puntata per corsia) oppure passare per avviare la Rivelazione.
6. **Rivelazione:**
   - Le corsie vengono risolte in sequenza dall'alto (`0`) in basso secondo l'**ordine fisso a 5 passaggi**:
     1. **Valori base + *Umili*** (`+3` a carte standard `1–4`; Jolly sempre `0`).
     2. **Poteri di Casata** (disattivati sotto *Silenzio*): **Alba** (`+1 Vex` alla rivelazione), **Zenit** (`+2 Forza` se scoperta), **Notte** (`+3 Forza` se coperta), **Tramonto** (se la corsia è persa strettamente contro un altro contendente o contro il Custode, torna in mano al proprietario rispettando il limite di 8 carte).
     3. **Reliquie:** **Velo** (`+1 Forza` per ogni propria carta coperta nella corsia), **Corona** (`+4 Forza` nella corsia scelta all'ottenimento, se presente almeno 1 carta).
     4. **Combo** (calcolate solo su carte non-Jolly; raddoppiate sotto *Risonanza*): **Coppia** (`+4`, `+7` con *Specchio*; vale `1` volta anche con 3 carte uguali), **Scala** (`+7`, 3 valori consecutivi; con *Bussola* ammesso al massimo 1 salto di 1 come `2-4-5`), **Affinità** (`+3`, 2 carte stessa Casata), **Dominio** (`+8`, 3 carte stessa Casata, sostituisce *Affinità*).
     5. **Jolly:** prima **Jolly Eco** (raddoppia la combo singola di valore più alto nella corsia; 2 Eco raddoppiano 2 combo o sommano `+1×` alla maggiore), poi **Jolly Ladro** (copia il miglior bonus combo post-Eco di un avversario non foldato nella corsia, `0` se assente).
   - **Assegnazione Sigilli e Piatto:** chi ha Forza maggiore (o minore sotto *Inversione*, tra i non-foldati con `>= 1` carta) conquista **1 Sigillo** (**2 Sigilli** nell'ultima Ora o su corsia *Zenit d'oro*, non cumulabili) + il piatto (gestito a livelli di main/side pot in 3–4p). In caso di **parità** al primo posto: nessun Sigillo, ciascun giocatore recupera la propria puntata, eventuali Vex lasciati da giocatori foldati o perdenti nel livello vengono divisi equamente tra i pari merito (resto di divisione scartato al banco).
   - **Raddoppio personale:** dopo aver vinto un piatto conteso (eccetto nell'ultima Ora), il vincitore sceglie se incassarlo subito o lasciarlo sulla corsia come **Raddoppio**. Nell'Ora successiva su quella corsia: se schiera almeno `1` carta, non folda e vince di nuovo, incassa `2×` (il banco aggiunge `+1×`); in caso di parità al 1° posto recupera `1×`; in caso di sconfitta, fold o `0` carte schierate, la posta è persa al banco.

---

## 4. Leggi, Eventi, Reliquie e Solitario (Custode)
- **6 Leggi di corsia:** *Quiete* (nessun modificatore), *Inversione* (vince la Forza più bassa tra chi ha `>= 1` carta e non ha foldato), *Risonanza* (bonus combo del passaggio 4 `×2`), *Silenzio* (poteri di Casata disattivati), *Strettoia* (massimo 2 carte per giocatore nella corsia), *Umili* (`+3 Forza` alle carte `1–4`).
- **4 Eventi globali (annunciati 1 Ora prima):** *Calma* (nessun effetto), *Marea alta* (Vex di Alba `×2`), *Marea bassa* (Vex di Alba `÷2` per eccesso), *Zenit d'oro* (corsia indicata vale 2 Sigilli).
- **8 Reliquie (draft a inizio Ora 2 e 4):**
  - *Scambio* (1/Ora in Schieramento al posto di giocare una carta: scambia 1 propria carta scoperta con 1 carta scoperta avversaria nella stessa corsia; funziona anche sotto *Strettoia*).
  - *Clessidra* (`+1 Vex` a ogni Alba).
  - *Specchio* (*Coppia* vale `+7` invece di `+4`).
  - *Bussola* (*Scala* ammette al massimo 1 salto di `1`).
  - *Velo* (carte coperte `+1 Forza`).
  - *Corona* (`+4 Forza` nella corsia scelta al momento del draft).
  - *Fiche d'oro* (`+2 Vex` ogni volta che si vince una scommessa contesa o contro il Custode).
  - *Lanterna* (1/Ora gratuita in Schieramento o Scommesse: guarda 1 carta coperta avversaria senza rivelarla agli altri; non disponibile in Solitario).
- **Solitario (Custode):**
  - Il Custode non gioca carte; ogni corsia mostra il bersaglio base dall'inizio dell'Ora (`baseTarget + oraSlope × (ora - 1) + offsetCorsia[-2, 0, +2]`).
  - Formula calibrata in M1: `baseTarget = 7`, `oraSlope = 1` (corsia 1 `5..12`, corsia 2 `7..14`, corsia 3 `9..16` dalle Ore 1 alle 8) e obiettivo **`2 × Ore` Sigilli** (`8 / 12 / 16`).
  - In Rivelazione, se il giocatore ha schierato almeno `1` carta sulla corsia, il Custode pesca un rinforzo dal sacchetto `{0, 0, 2, 2, 4, 4}` (rimescolato solo a esaurimento). In condizioni normali vince solo `Forza > bersaglio + rinforzo`; sotto *Inversione* vince solo `Forza < max(1, bersaglio - rinforzo)` (la parità esatta perde). Vincere paga `2×` la puntata in Vex (`+2 Vex` con *Fiche d'oro*).
  - **Progressione sblocchi Solitario:** si parte con `4` Reliquie (*Clessidra*, *Specchio*, *Velo*, *Corona*) e `1` Jolly (*Jolly Eco*); ogni vittoria contro il Custode sblocca in ordine *Bussola* -> *Fiche d'oro* -> *Jolly Ladro* (nelle modalità 2–4p tutto è sbloccato fin da subito).

---

## 5. Direzione visiva (Material Design 3)
- **6 temi CSS:** *Pastello Alba* (predefinito chiaro), *Sabbia Notturna*, *Salvia*, *Ardesia*, *Indaco*, *Mono*, conformi a WCAG AA (`>= 4,5:1` testo normale, `>= 3:1` testo grande e icone).
- **Accessibilità cromatica:** gradienti dedicati + SVG geometrici per Casata (`16×16`/`20×20`), bordo doppio oro per `11–12`, bande diagonali e badge `ECO`/`LADRO` per i Jolly, proporzione carte `5:7`.

---

## Risultati delle simulazioni (M1 e M5)
> Dati reali raccolti dal simulatore headless deterministico `npm run sim` (`tests/sim/run.ts`, seed base `20261227`, **13.500 partite** complete in **37,66 s** su Node `v26.15.0`) con bot completamente ciechi limitati a `PublicGameView` + `getLegalActions`.

### 1. Equità dei posti e vantaggio del primo giocatore (2p / 3p / 4p)

| Modalità | Partite | S0 | S1 | S2 | S3 | Spread max | Vittorie 1° gioc. Ora 1 | Pareggi | Target |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **2p (3 corsie)** | 2.500 | 51,56% | 48,44% | — | — | 3,12 pp | 49,04% | 40 | 45%–55% ✅ |
| **3p (3 corsie — scelta finale)** | 2.000 | 33,38% | 34,03% | 32,58% | — | 1,45 pp | 34,81% | 65 | 28%–38% ✅ |
| **3p (4 corsie — confronto)** | 2.000 | 32,73% | 33,73% | 33,55% | — | 1,00 pp | 33,75% | 55 | 28%–38% ✅ |
| **4p (4 corsie)** | 2.500 | 25,60% | 24,10% | 25,64% | 24,66% | 1,54 pp | 26,03% | 96 | 20%–30% ✅ |

### 2. Confronto 3 vs 4 corsie a 3 giocatori (2.000 partite ciascuno)

| Metrica | 3p · 3 corsie (Bloccata) | 3p · 4 corsie | Valutazione |
|---|---:|---:|---|
| Spread tra i posti | **1,45 pp** | 1,00 pp | Entrambe ampiamente entro 28%–38% |
| Corsie non contese (`<= 1` gioc.) | **15,53%** | 28,91% | 3 corsie quasi dimezza gli scontri vuoti |
| Pareggi su corsia | 3,86% | 2,68% | Tasso sano e competitivo |
| Sigilli medi del vincitore | 9,32 | 11,74 | — |
| Azioni medie / partita | 202,8 | 204,7 | Durata pressoché identica |
| Combo / partita (Coppia / Scala / Affinità / Dominio) | **3,59 / 0,27 / 9,06 / 1,71** | 2,44 / 0,14 / 7,09 / 1,01 | **+47% di Coppie** con 3 corsie |

**Esito:** scelta bloccata su **3 corsie per 3 giocatori** (`DEFAULT_LANES_BY_MODE['3p'] = 3`), poiché con 3 carte pescate per Ora nel Draft consente di costruire vere combo ed evita quasi un terzo di corsie vuote.

### 3. Economia di gioco: combo, scommesse abbandonate, durata media

| Modalità | Azioni/partita | Sigilli vincitore | Vex vincitore | Corsie in parità | Fold / Risposta | Corsie scommesse con fold | All-in totali | Raddoppio (lasciati / vinti) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **2p (3 corsie)** | 131,5 | 12,28 | 1,72 | 1,90% | 81,18% | 79,92% | 2.211 | 0,81% (9 vinti) |
| **3p (3 corsie)** | 202,8 | 9,32 | 1,87 | 3,86% | 82,65% | 88,79% | 2.935 | 0,90% (16 vinti) |
| **4p (4 corsie)** | 279,6 | 9,65 | 1,86 | 3,91% | 83,72% | 90,66% | 4.614 | 1,77% (57 vinti) |

Frequenze combo medie per partita (Coppia / Scala / Affinità / Dominio / Jolly Eco / Jolly Ladro):
- **2p:** `1,27 / 0,13 / 4,44 / 0,65 / 0,09 / 0,01`
- **3p (3 corsie):** `3,59 / 0,27 / 9,06 / 1,71 / 0,22 / 0,09`
- **4p (4 corsie):** `4,83 / 0,34 / 12,30 / 2,52 / 0,20 / 0,12`

### 4. Forza delle Casate e delle Reliquie
- **Casate (tasso vittoria corsia quando presenti):**
  - **2p:** Alba `56,15%`, Zenit `58,97%`, Tramonto `62,53%`, Notte `60,35%`
  - **3p (3 corsie):** Alba `40,99%`, Zenit `44,46%`, Tramonto `49,77%`, Notte `44,44%`
  - **4p:** Alba `38,69%`, Zenit `41,83%`, Tramonto `48,62%`, Notte `41,85%`
- **Reliquie (delta tasso vittoria partita rispetto alla baseline `1/N`):**
  - **2p (`50%`):** Clessidra `+2,78 pp` (`n=2.053`), Corona `+9,29 pp` (`n=1.969`), Velo `+4,41 pp` (`n=635`), Fiche d'oro `-0,91 pp` (`n=1.428`), Bussola `-5,75 pp` (`n=1.843`), Specchio `-7,27 pp` (`n=2.062`), Scambio `+10,00 pp` (`n=10`), Lanterna `n=0` (non scelta dall'euristica).
  - **3p (`33,33%`):** Clessidra `+5,78 pp` (`n=2.000`), Corona `+2,04 pp` (`n=1.971`), Bussola `-0,33 pp` (`n=1.999`), Fiche d'oro `-0,46 pp` (`n=1.999`), Velo `-2,03 pp` (`n=1.989`), Specchio `-5,05 pp` (`n=2.000`), Scambio `+3,57 pp` (`n=42`).
  - **4p (`25%`):** Corona `+4,83 pp` (`n=3.378`), Clessidra `+1,44 pp` (`n=3.458`), Bussola `-0,67 pp` (`n=3.413`), Fiche d'oro `-0,07 pp` (`n=3.277`), Velo `-2,22 pp` (`n=2.961`), Specchio `-3,54 pp` (`n=3.457`), Scambio `+0,89 pp` (`n=56`).
  - **Nessuna Reliquia dominante:** nelle modalità principali a campione elevato (`n >= 1.400`), tutti gli scostamenti restano entro `±9,3 pp`.

### 5. Calibrazione Solitario (prima / dopo) e raggiungibilità (1.500 + 1.500 partite)

| Configurazione | Complessivo | Breve (4 Ore, goal 8) | Media (6 Ore, goal 12) | Lunga (8 Ore, goal 16) |
|---|---:|---:|---:|---:|
| **Baseline** (`base=6, slope=2`) | **36,73%** (551/1500) | 70,20% (`8,39` Sigilli) | 33,80% (`10,74` Sigilli) | **6,20%** (`11,74` Sigilli) ❌ |
| **Calibrata** (`base=7, slope=1`) | **50,87%** (763/1500) | **72,60%** (`8,64` Sigilli) | **51,00%** (`11,68` Sigilli) | **29,00%** (`14,23` Sigilli) ✅ |

Nella configurazione Baseline la modalità Lunga (`6,20%`) risultava sotto la fascia target `25%–75%` perché il bersaglio del Custode raggiungeva `22 + rinforzo` nell'Ora 8 a fronte di sole `3` carte pescate per Ora. La curva calibrata (`7 + 1 × (ora - 1)`) mantiene intatto l'obiettivo `2 × Ore` e colloca **tutte e tre le durate** nella fascia `25%–75%`, con media complessiva al **50,87%**.

### 6. Validazione IA: Planning vs Random (M1) e Scala 3-Tier (M5)
- **Batch G — Planning vs Random (1.500 partite):**
  - `2p` (1 Planning vs 1 Random, `1.000` partite): **93,80%** (target `>= 85%` ✅)
  - `3p` (1 Planning vs 2 Random, `250` partite): **84,60%** (baseline casuale `33,33%`)
  - `4p` (1 Planning vs 3 Random, `250` partite): **75,60%** (baseline casuale `25,00%`)
  - **Complessivo su 1.500 partite:** **89,23%** (`>= 85%` ✅)
- **Scala competitiva IA a 3 livelli (Stratega > Novizio >= 65%, Oracolo > Stratega >= 65%, Worker <= 1 s):** verificata su `tests/sim/ai-benchmark.ts` (modalità 2p Media, posti alternati per equità):
  - **Stratega vs Novizio (`500` partite):** `422` vittorie Stratega, `72` Novizio, `6` pareggi → **85,00%** (target `>= 65%` ✅; latenza P95 `0,04 ms`, max `1,17 ms`).
  - **Oracolo vs Stratega (`400` partite):** `276` vittorie Oracolo, `118` Stratega, `6` pareggi → **69,75%** (target `>= 65%` ✅; latenza P95 `0,46 ms`, max `2,49 ms`).

---

## Decisioni autonome
> Registro delle scelte progettuali e risoluzioni di ambiguità adottate autonomamente durante le milestone M0–M7.

| ID | Milestone | Ambito | Decisione adottata e motivazione |
|---|---|---|---|
| `DEC-M0-01` | M0 | Repository e PDF preesistenti | I 4 file PDF preesistenti nella root (`LEZIONE 1.pdf`, `LEZIONE 2.pdf`, `Manuale_Trabocchetti_Esame_C11.pdf`, `Scheda_Fase2_Calisthenics.pdf`) restano intatti e non tracciati tramite `.gitignore` (`*.pdf`, `*.PDF`). |
| `DEC-M0-02` | M0 | Ramo e normalizzazione fine riga | Il repository è inizializzato esplicitamente su `main` (`git init -b main`) con `.gitattributes` (`* text=auto eol=lf`, `*.pdf binary`) per neutralizzare `init.defaultbranch=master` e `core.autocrlf=true` dell'ambiente Windows. |
| `DEC-M0-03` | M0 | Toolchain TS strict & simulazione nativa | `typescript` fissato a `^5.8.0` (evitando breaking API di `typescript@7.1.2`), `vitest` + `@vitest/coverage-v8` allineati a `5.1.2`, `@playwright/test` al posto di `playwright` nudo; `npm run sim` esegue `node tests/sim/run.ts` usando il supporto nativo `strip` di Node v26 con `allowImportingTsExtensions`, `verbatimModuleSyntax` ed `erasableSyntaxOnly`. |
| `DEC-M0-04` | M0 | Base URL GitHub Pages e CI | `vite.config.ts` imposta `base: process.env.VITE_BASE ?? './'` per funzionare sia in locale sia su sottopercorsi GitHub Pages; il workflow `.github/workflows/deploy.yml` è pianificato in `M7_FINAL` (`F34`). |
| `DEC-M1-01` | M1 | Casate e pool del Mercato nero (`AMB-01`) | Il pool del Mercato nero contiene per ogni mazzo base 4× `11` (uno per Casata), 4× `12` (uno per Casata), 2× `Jolly Eco` e 2× `Jolly Ladro` (= 12 carte in 1–2p, 24 in 3–4p), con pila di scarto separata (`blackMarketDiscard`) così che le carte forti non contaminino il mazzo standard al rimescolamento. |
| `DEC-M1-02` | M1 | Ordine d'acquisto e scarto invendute al Mercato nero (`AMB-02`) | Ordine orario dal primo giocatore, un turno ciascuno, massimo 1 acquisto per giocatore, nessun rimpiazzo delle 3 offerte durante l'Ora; le offerte non acquistate passano a `blackMarketDiscard`. |
| `DEC-M1-03` | M1 | Schieramento dei Jolly (`AMB-03`) | I Jolly (`Jolly Eco` e `Jolly Ladro`) possono essere giocati esclusivamente scoperti per impedire errori di gioco a valore zero e mantenere il bluff centrato sulle carte numerate e su *Notte*. |
| `DEC-M1-04` | M1 | Portata del tetto di 30 Vex (`AMB-04`) | Il tetto di `30 Vex` si applica unicamente alle entrate della fase *Alba* (`vex >= 30 ? vex : min(30, vex + albaGain)`). Piatti vinti, bonus All-in, Raddoppio, *Alba* (+1) e *Fiche d'oro* possono superare 30 Vex. |
| `DEC-M1-05` | M1 | Interazione Eventi d'Alba con *Clessidra* (`AMB-05`) | Nell'Ora 1 l'Evento corrente è sempre *Calma*; nelle Ore successive *Marea alta* (`×2`) e *Marea bassa* (`÷2` per eccesso) modificano prima i 3 Vex base (`6` o `2`) e poi *Clessidra* aggiunge `+1 Vex` (`7` o `3`). |
| `DEC-M1-06` | M1 | Sequenza esatta dello snake-draft (`AMB-06`) | Rispetto al primo giocatore dell'Ora: giri dispari in senso orario (`P0 -> ... -> Pn-1`), giri pari in senso antiorario (`Pn-1 -> ... -> P0`); le 2 carte residue vanno negli scarti standard. |
| `DEC-M1-07` | M1 | Esaurimento del mazzo standard (`AMB-07`) | Se il mazzo si esaurisce durante il Draft o altre pesche, la pila degli scarti standard viene rimescolata deterministicamente con il PRNG di partita senza alterare mani, corsie o Mercato nero. |
| `DEC-M1-08` | M1 | Tempistica e limiti dell'uso doppio (`AMB-08`) | L'uso doppio è consentito solo al pagamento di un costo di schieramento (`1–3`) o di una scommessa (*Open*, *Call*, *Raise*, *All-in*) scartando altre carte della mano (`k <= importo dovuto`), senza mai poter scartare la carta appena giocata né generare Vex eccedenti. |
| `DEC-M1-09` | M1 | Costo di schieramento delle carte coperte (`AMB-09`) | Una carta giocata coperta paga comunque il proprio costo di schieramento in Vex (riducibile con uso doppio), generando letture strategiche sulla spesa visibile agli avversari. |
| `DEC-M1-10` | M1 | Tempistica di *Lanterna* e *Scambio* e sicurezza ID (`AMB-10`) | *Scambio* sostituisce una giocata in Schieramento (1/Ora, anche sotto *Strettoia* perché invariante per slot). *Lanterna* è gratuita 1/Ora in Schieramento o Scommesse (non in Solitario) e identifica la carta bersaglio tramite `targetSlotIndex` per evitare qualsiasi fuga di `card.id` in `PublicGameView` prima dell'osservazione. |
| `DEC-M1-11` | M1 | Scelta corsia per *Corona* e garanzia pool Reliquie (`AMB-11`, `GAP-05`) | La corsia bersaglio di *Corona* si sceglie immediatamente al draft della Reliquia; in 2–4p l'offerta `giocatori + 2` dà priorità alle Reliquie non possedute da nessuno e completa con le altre per garantire sempre 6 offerte distinte anche nell'Ora 4 a 4 giocatori. |
| `DEC-M1-12` | M1 | Flusso multi-corsia della fase Scommesse (`AMB-12`) | Ciclo esterno orario (*Open* `1–5` / *All-in* su corsia non scommessa e contesa da almeno 2 giocatori con carte, oppure *Pass*); all'apertura, sotto-ciclo orario tra i contendenti della corsia (*Call*, *Raise* max 1/corsia `+1..+3` o *All-in*, *Fold*) con ritorno alla prima corsia aperta successiva dopo la chiusura. |
| `DEC-M1-13` | M1 | Eccesso scoperto All-in e side pot (`AMB-13`, `GAP-07`) | Alla chiusura di una corsia, l'eventuale eccesso del miglior scommettitore sopra il secondo contributore più alto torna immediatamente al proprietario; i piatti multi-livello (main/side pot) si risolvono per fasce indipendenti e il bonus All-in del banco equivale alla puntata coperta del vincitore (nessun bonus se tutti gli avversari foldano a 0). |
| `DEC-M1-14` | M1 | Semantica del *Raddoppio* (`AMB-14`, `GAP-08`) | Dopo la vittoria di un piatto conteso prima dell'ultima Ora, il premio entra in custodia temporanea (`pendingRaddoppio`) fino alla scelta *Incassa* / *Lascia come Raddoppio*; nell'Ora seguente paga `2×` su vittoria con `>= 1` carta, `1×` su parità al 1° posto e si perde su sconfitta, fold o `0` carte. |
| `DEC-M1-15` | M1 | Condizione di attivazione di *Fiche d'oro* (`AMB-15`) | Assegna `+2 Vex` una sola volta per corsia vinta con un piatto effettivamente conteso (almeno 2 contributori `> 0` in 2–4p, oppure qualsiasi puntata vinta contro il Custode in Solitario). |
| `DEC-M1-16` | M1 | Regole combo: tris, *Bussola* e *Risonanza* (`AMB-16`) | Ogni tipo di combo si applica al massimo 1 volta per corsia per giocatore (`5-5-5` = 1 *Coppia* + *Dominio*); *Bussola* ammette al più un salto di 1 (`c - a <= 3`, es. `2-4-5`, non `2-4-6`); *Risonanza* raddoppia i bonus del passaggio 4; i Jolly non formano combo. |
| `DEC-M1-17` | M1 | Interazione *Jolly Eco* e *Jolly Ladro* (`AMB-17`) | In sequenza stretta: prima *Jolly Eco* raddoppia la combo singola più alta del proprietario (con 2 Eco raddoppia 2 combo distinte o somma `+1×` alla maggiore), poi *Jolly Ladro* copia il miglior totale combo post-Eco tra gli avversari non foldati nella corsia. |
| `DEC-M1-18` | M1 | *Tramonto* in parità ed eccesso di mano (`AMB-18`, `GAP-03`) | *Tramonto* rientra in mano solo in caso di sconfitta stretta (mai in parità); qualsiasi superamento delle 8 carte (da Draft, Mercato nero o rientro *Tramonto*) attiva lo stato `discard_excess` prima di proseguire. |
| `DEC-M1-19` | M1 | *Inversione* con giocatori foldati e corsie vuote (`AMB-19`) | I giocatori foldati restano esclusi dall'assegnazione di Sigillo e piatto anche sotto *Inversione*; corsie vuote non assegnano Sigilli; corsie con 1 solo contendente non foldato assegnano regolarmente il Sigillo. |
| `DEC-M1-20` | M1 | *Inversione* e parità nel Solitario vs Custode (`AMB-20`) | Sotto *Inversione*, il rinforzo `k` abbassa la soglia (`max(1, bersaglio - k)`) e il giocatore vince con `Forza < soglia`; la parità esatta (`===`) perde sempre la puntata e non assegna Sigilli. |
| `DEC-M1-21` | M1 | Sblocchi iniziali e progressivi in Solitario (`AMB-21`) | Avvio in Solitario con 4 Reliquie (*Clessidra*, *Specchio*, *Velo*, *Corona*) e 1 Jolly (*Jolly Eco*); le vittorie sbloccano in ordine *Bussola* -> *Fiche d'oro* -> *Jolly Ladro* (*Lanterna* e *Scambio* restano escluse dal Solitario). |
| `DEC-M1-22` | M1 | Configurabilità delle corsie in 3 giocatori (`AMB-22`) | Il motore parametrizza `laneCount` (`3 \| 4`) in `GameConfig` per consentire test e confronti riproducibili su 3 e 4 corsie. |
| `DEC-M1-23` | M1 | Polarità del tema *Mono* (`AMB-23`) | Definito come tema chiaro ad altissimo contrasto (`#F7F7F7` superficie, `#141414` testo/primario, `#FFFFFF` carte, `>= 12:1` contrasto) pronto per l'implementazione CSS in M2. |
| `DEC-M1-24` | M1 | Isolamento PDF e `PublicGameView` per M2–M6 (`AMB-24`, `GAP-01`) | I 4 PDF restano in root fuori da `public/`; `toPublicView(state, viewerId)` restituisce `legalActions: []` ai giocatori non attivi e maschera carte coperte/mazzi/sacchetto Custode a garanzia dell'integrità dell'IA. |
| `DEC-M1-25` | M1 | Numero definitivo di corsie a 3 giocatori | Sulla base di 4.000 partite simulate (`2.000` a 3 corsie vs `2.000` a 4 corsie), si bloccano **`3` corsie in 3 giocatori** (`DEFAULT_LANES_BY_MODE['3p'] = 3`): spread tra i posti `1,45 pp`, corsie non contese ridotte dal `28,91%` al `15,53%` e `+47%` di Coppie per partita. |
| `DEC-M1-26` | M1 | Calibrazione curva Solitario (prima -> dopo) | La formula baseline (`baseTarget=6, oraSlope=2, goal=2×Ore`) portava al `36,73%` complessivo e appena al `6,20%` nella durata Lunga (`8` Ore). La calibrazione (`baseTarget=7, oraSlope=1, goal=2×Ore`) porta tutte le durate nella fascia `25%–75%`: **Breve `72,60%`**, **Media `51,00%`**, **Lunga `29,00%`**, **Complessivo `50,87%`**. |
| `DEC-M5-01` | M5 | Budget Monte Carlo e prior puntate di Oracolo | `Oracolo` usa un budget temporale rigido di `280 ms` per chiamata su `PublicGameView` (con fallback a `Stratega` e guardia `900 ms` lato Web Worker), ricostruendo il pool di carte non viste e pesando le carte coperte avversarie con la lettura della taglia delle puntate (invertita sotto *Inversione*). |
| `DEC-M7-01` | M7 | Allineamento Uso Doppio ai test E2E | La verifica E2E dell'*Uso Doppio* (`T1-FA05-04`) applica esattamente la regola `DEC-M1-08` (sconto di `-1 Vex` sul costo di una carta a pagamento o di una puntata reale), selezionando lo sconto in plancia dopo aver scelto carta e bersaglio. |
| `DEC-M7-02` | M7 | Test reale di aggiornamento Service Worker (`dist/sw.js`) | Poiché `page.route` e `context.route` in Playwright non intercettano i fetch interni del processo browser Chromium durante `reg.update()`, i test di aggiornamento PWA usano il helper `withModifiedDistSw` in `tests/e2e/helpers.ts`, modificando temporaneamente `dist/sw.js` su disco e ripristinandolo in `finally`. |
| `DEC-M7-03` | M7 | Verifica carte coperte avversarie con primo giocatore casuale | L'asserzione pass-and-play sulle carte coperte avversarie (`T1-FA05-03`) seleziona `[data-owner="opponent"][data-face-down="true"]` invece di un indice giocatore fisso `0`, rispettando l'estrazione casuale del primo giocatore nell'Ora 1 (`GDD.md` §3). |
| `DEC-M7-04` | M7 | Disambiguazione selettori e sincronizzazione E2E UI (`data-active-seat`) | `top-bar` espone l'attributo `data-active-seat` (`human` \| `ai` \| `reveal`) per evitare race condition tra timer IA (`0 ms`) e driver E2E tra *Scelta Reliquie* e *Draft*; i selettori di *Coperta* escludono esplicitamente le carte *Notte* (la cui descrizione `aria-label` contiene `"coperta"`). |
| `DEC-V2-01` | v2.0 | Redesign Dark Matte, 4 temi & font `Outfit` | Interfaccia riscritta in stile tattile caldo (`Biscotto` predefinito `#171210` + `Grafite`, `Oceano`, `Smeraldo`), font locale `Outfit`, 3 fasce verticali (`2×2` in 4G), fiches 3D SVG e viewport zero-scroll `100dvh`. |
| `DEC-V2-02` | v2.0 | Regole semplificate di default & terminologia «Turno» | `GameConfig.rules` mantiene `true` come default nel motore per preservare tutti i test/simulazioni M1–M5, mentre la UI imposta *Regole avanzate* (`Leggi`, `Eventi`, `Raddoppio`) su `false` di default con toggle dedicato in *Nuova Partita*; tutta la UI usa il termine **«Turno»** ed elimina sigle criptiche. |
| `DEC-V2-03` | v2.0 | DOM persistente per `card.id`, molle WAAPI & tutorial giocato | Introdotti motore a molle armoniche WAAPI (`snappy`/`soft`/`juicy`), drag con inclinazione inerziale, ispezione carta via pressione prolungata (~400 ms), `popstate` per il tasto Indietro Android e tutorial guidato giocato in 5 passi con spotlight. |
