import type {
  AITier,
  Card,
  ComboName,
  DurationPreset,
  EventId,
  GameMode,
  House,
  LawId,
  Phase,
  RelicId,
} from '../engine/types.ts';

export type ThemeId =
  | 'pastello-alba'
  | 'sabbia-notturna'
  | 'salvia'
  | 'ardesia'
  | 'indaco'
  | 'mono';

export const PHASE_LABELS: Readonly<Record<Phase, string>> = {
  relic_draft: 'Scelta Reliquie',
  alba: 'Alba',
  draft: 'Draft',
  mercato_nero: 'Mercato Nero',
  schieramento: 'Schieramento',
  scommesse: 'Scommesse',
  rivelazione: 'Rivelazione',
  discard_excess: 'Scarto Eccesso',
  raddoppio_choice: 'Raddoppio',
  game_over: 'Fine Partita',
};

export const HOUSE_LABELS: Readonly<Record<House, string>> = {
  alba: 'Alba',
  zenit: 'Zenit',
  tramonto: 'Tramonto',
  notte: 'Notte',
};

export const HOUSE_POWERS: Readonly<Record<House, { readonly badge: string; readonly desc: string }>> = {
  alba: { badge: '+1V', desc: 'Alla rivelazione ottieni 1 Vex' },
  zenit: { badge: '+2↑', desc: '+2 Forza se giocata a faccia in su' },
  tramonto: { badge: '↩', desc: 'Se perdi la corsia torna in mano' },
  notte: { badge: '+3●', desc: '+3 Forza se giocata coperta' },
};

export const LAW_INFO: Readonly<Record<LawId, { readonly name: string; readonly desc: string }>> = {
  quiete: { name: 'Quiete', desc: 'Nessun modificatore di corsia.' },
  inversione: { name: 'Inversione', desc: 'Vince la Forza più bassa tra chi ha almeno 1 carta.' },
  risonanza: { name: 'Risonanza', desc: 'Tutti i bonus delle combo valgono doppio.' },
  silenzio: { name: 'Silenzio', desc: 'I poteri delle Casate sono disattivati.' },
  strettoia: { name: 'Strettoia', desc: 'Massimo 2 carte per giocatore in questa corsia.' },
  umili: { name: 'Umili', desc: 'Le carte di valore 1–4 ricevono +3 Forza.' },
};

export const EVENT_INFO: Readonly<Record<EventId, { readonly name: string; readonly desc: string }>> = {
  calma: { name: 'Calma', desc: 'Nessun modificatore in questa Ora.' },
  marea_alta: { name: 'Marea alta', desc: 'I Vex base dell’Alba raddoppiano (+6 Vex).' },
  marea_bassa: { name: 'Marea bassa', desc: 'I Vex base dell’Alba si dimezzano (+2 Vex).' },
  zenit_doro: { name: 'Zenit d’oro', desc: 'La corsia dorata vale 2 Sigilli.' },
};

export const RELIC_INFO: Readonly<Record<RelicId, { readonly name: string; readonly desc: string }>> = {
  scambio: {
    name: 'Scambio',
    desc: '1 volta per Ora, al posto di schierare, scambia 1 tua carta scoperta con 1 avversaria nella stessa corsia.',
  },
  clessidra: {
    name: 'Clessidra',
    desc: 'Ottieni +1 Vex extra a ogni Alba.',
  },
  specchio: {
    name: 'Specchio',
    desc: 'Le tue combo Coppia valgono +7 Forza invece di +4.',
  },
  bussola: {
    name: 'Bussola',
    desc: 'Le tue Scale accettano un salto di 1 valore (es. 2-4-5).',
  },
  velo: {
    name: 'Velo',
    desc: 'Le tue carte giocate coperte ottengono +1 Forza.',
  },
  corona: {
    name: 'Corona',
    desc: '+4 Forza fissa nella corsia scelta all’ottenimento della Reliquia.',
  },
  fiche_doro: {
    name: 'Fiche d’oro',
    desc: 'Quando vinci una puntata contesa o contro il Custode, ricevi +2 Vex.',
  },
  lanterna: {
    name: 'Lanterna',
    desc: '1 volta per Ora puoi guardare gratuitamente 1 carta coperta avversaria.',
  },
};

export const COMBO_LABELS: Readonly<Record<ComboName, string>> = {
  coppia: 'Coppia',
  scala: 'Scala',
  affinita: 'Affinità',
  dominio: 'Dominio',
};

export const MODE_LABELS: Readonly<Record<GameMode, string>> = {
  solitaire: 'Solitario (1G vs Custode)',
  '2p': '2 Giocatori',
  '3p': '3 Giocatori (FFA)',
  '4p': '4 Giocatori (FFA)',
};

export const DURATION_LABELS: Readonly<Record<DurationPreset, string>> = {
  short: 'Breve · 4 Ore',
  medium: 'Media · 6 Ore',
  long: 'Lunga · 8 Ore',
};

export const AI_TIER_LABELS: Readonly<Record<AITier, string>> = {
  novizio: 'Novizio',
  stratega: 'Stratega',
  oracolo: 'Oracolo',
};

export const THEME_LABELS: Readonly<Record<ThemeId, { readonly name: string; readonly desc: string }>> = {
  'pastello-alba': { name: 'Pastello Alba', desc: 'Chiaro · Terracotta morbido' },
  'sabbia-notturna': { name: 'Sabbia Notturna', desc: 'Scuro · Carbone e pesca' },
  salvia: { name: 'Salvia', desc: 'Chiaro · Verde polvere' },
  ardesia: { name: 'Ardesia', desc: 'Scuro · Blu-grigio e menta' },
  indaco: { name: 'Indaco', desc: 'Chiaro · Lilla e indaco' },
  mono: { name: 'Mono', desc: 'Alto contrasto · Scala di grigi' },
};

export function describeCardItalian(card: Card, faceDown = false): string {
  if (card.kind === 'jolly_eco') {
    return 'Jolly Eco, costo 0 Vex, raddoppia una combo nella corsia';
  }
  if (card.kind === 'jolly_ladro') {
    return 'Jolly Ladro, costo 0 Vex, copia il miglior bonus combo avversario';
  }
  const houseName = card.house !== null ? HOUSE_LABELS[card.house] : '';
  const prefix = faceDown ? 'Carta coperta: ' : '';
  const power = card.house !== null ? `, ${HOUSE_POWERS[card.house].desc}` : '';
  return `${prefix}${card.value} ${houseName}${power}`;
}

export interface RulesSection {
  readonly id: string;
  readonly title: string;
  readonly body: readonly string[];
}

export const RULES_SECTIONS: readonly RulesSection[] = [
  {
    id: 'fasi',
    title: 'Fasi dell’Ora',
    body: [
      'Ogni partita dura 4, 6 o 8 Ore. Si parte con 10 Vex e il primo giocatore ruota in senso orario.',
      '1. Alba: +3 Vex (tetto 30 alle entrate d’Alba), si scoprono Leggi correnti/prossime e l’Evento successivo.',
      '2. Draft: mercato scoperto con +2 carte extra, scelta a serpentina (5 carte nell’Ora 1, 3 nelle successive; mano max 8).',
      '3. Mercato nero: 3 offerte scoperte; ciascuno può acquistarne al massimo 1 (costo di schieramento già pagato).',
      '4. Schieramento: a turni gioca 1 carta in una corsia (max 1 coperta per Ora) oppure Passa. Uso doppio: scarta carte dalla mano per pagare costi (1 Vex a carta).',
      '5. Scommesse: apri 1–5 Vex o All-in su una corsia contesa; gli altri possono chiamare, rilanciare (max 1 rilancio fino a +3 Vex) o lasciare.',
      '6. Rivelazione: si risolve dall’alto in basso. La vittoria assegna 1 Sigillo (2 nell’ultima Ora o con Zenit d’oro) e il piatto.',
    ],
  },
  {
    id: 'forza',
    title: 'Forza, Casate e Combo',
    body: [
      'Ordine fisso: (1) Valori base + Umili → (2) Poteri Casata → (3) Reliquie → (4) Combo → (5) Jolly.',
      'Casate: Alba (+1 Vex alla rivelazione), Zenit (+2 Forza scoperta), Tramonto (torna in mano se perdi), Notte (+3 Forza coperta).',
      'Combo: Coppia (+4), Scala 3 valori consecutivi (+7), Affinità 2 stessa Casata (+3), Dominio 3 stessa Casata (+8, sostituisce Affinità).',
      'Jolly: prima Jolly Eco (raddoppia una tua combo), poi Jolly Ladro (copia il miglior bonus combo avversario non foldato).',
    ],
  },
  {
    id: 'leggi-eventi',
    title: 'Leggi ed Eventi',
    body: [
      'Leggi di corsia: Quiete (nessun effetto), Inversione (vince la Forza più bassa), Risonanza (combo ×2), Silenzio (poteri Casata disattivati), Strettoia (max 2 carte per giocatore), Umili (+3 Forza alle carte 1–4).',
      'Eventi annunciati un’Ora prima: Calma, Marea alta (Alba ×2 = +6 Vex), Marea bassa (Alba ÷2 per eccesso = +2 Vex), Zenit d’oro (corsia indicata vale 2 Sigilli).',
    ],
  },
  {
    id: 'reliquie-scommesse',
    title: 'Reliquie, All-in e Raddoppio',
    body: [
      'All’inizio delle Ore 2 e 4 si scoprono Reliquie (giocatori + 2) e ciascuno ne sceglie 1.',
      'All-in: eccesso non coperto restituito subito; se qualcuno vede e vinci, il banco aggiunge un premio pari alla puntata coperta.',
      'Raddoppio: dopo aver vinto un piatto prima dell’ultima Ora, puoi lasciarlo sulla corsia; se la vinci di nuovo nell’Ora successiva incassi il doppio.',
    ],
  },
  {
    id: 'custode',
    title: 'Solitario: il Custode',
    body: [
      'Sfidi il Custode su 3 corsie con bersaglio Forza visibile (parte da 7 con scarti -2 / 0 / +2 per corsia e +1 ogni Ora). Obiettivo: 2 × Ore Sigilli (8, 12 o 16).',
      'Puoi scommettere 1–5 Vex o All-in su una corsia: in Rivelazione il Custode pesca un rinforzo dal sacchetto {0, 0, 2, 2, 4, 4}. Se superi il totale vinci 2× i Vex.',
      'Le vittorie contro il Custode sbloccano progressivamente Bussola, Fiche d’oro e Jolly Ladro.',
    ],
  },
];
