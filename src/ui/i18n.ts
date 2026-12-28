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

export type ThemeId = 'biscotto' | 'grafite' | 'oceano' | 'smeraldo';

export interface ThemeMeta {
  readonly id: ThemeId;
  readonly name: string;
  readonly desc: string;
  readonly themeColor: string;
  readonly swatches: readonly [string, string, string, string];
}

export const THEMES: readonly ThemeMeta[] = [
  {
    id: 'biscotto',
    name: 'Biscotto',
    desc: 'Espresso caldo opaco',
    themeColor: '#171210',
    swatches: ['#171210', '#2c201a', '#bb8e6f', '#f5ebdf'],
  },
  {
    id: 'grafite',
    name: 'Grafite',
    desc: 'Pietra scura neutra',
    themeColor: '#111214',
    swatches: ['#111214', '#24272c', '#d8dce3', '#f3f5f8'],
  },
  {
    id: 'oceano',
    name: 'Oceano',
    desc: 'Abisso blu velluto',
    themeColor: '#0f1621',
    swatches: ['#0f1621', '#1e2c42', '#89b2de', '#edf4fc'],
  },
  {
    id: 'smeraldo',
    name: 'Smeraldo',
    desc: 'Giada e bosco cupo',
    themeColor: '#0f1714',
    swatches: ['#0f1714', '#1f3029', '#80c49e', '#ecf7f1'],
  },
];

export const PHASE_LABELS: Readonly<Record<Phase, string>> = {
  relic_draft: 'Reliquia',
  alba: 'Alba',
  draft: 'Draft',
  mercato_nero: 'Mercato Nero',
  schieramento: 'Schieramento',
  scommesse: 'Scommesse',
  rivelazione: 'Rivelazione',
  discard_excess: 'Scarto',
  raddoppio_choice: 'Raddoppio',
  game_over: 'Fine Partita',
};

export const HOUSE_LABELS: Readonly<Record<House, string>> = {
  alba: 'Alba',
  zenit: 'Zenit',
  tramonto: 'Tramonto',
  notte: 'Notte',
};

export const HOUSE_POWERS: Readonly<
  Record<House, { readonly short: string; readonly full: string }>
> = {
  alba: { short: '+1 Vex', full: 'Alla rivelazione ti dona +1 fiche Vex.' },
  zenit: { short: '+2 Forza', full: 'Guadagna +2 Forza extra se schierata scoperta.' },
  tramonto: { short: 'Ritorna', full: 'Se perdi la fascia torna subito in mano (max 8).' },
  notte: { short: '+3 Coperta', full: 'Guadagna +3 Forza extra se schierata coperta.' },
};

export const LAW_INFO: Readonly<Record<LawId, { readonly name: string; readonly desc: string }>> = {
  quiete: { name: 'Quiete', desc: 'Nessun effetto speciale.' },
  inversione: { name: 'Inversione', desc: 'Vince la Forza più bassa (almeno 1 carta).' },
  risonanza: { name: 'Risonanza', desc: 'I bonus delle combo raddoppiano.' },
  silenzio: { name: 'Silenzio', desc: 'I poteri delle Casate sono spenti.' },
  strettoia: { name: 'Strettoia', desc: 'Massimo 2 carte per giocatore.' },
  umili: { name: 'Umili', desc: 'Le carte di valore 1–4 ricevono +3 Forza.' },
};

export const EVENT_INFO: Readonly<Record<EventId, { readonly name: string; readonly desc: string }>> = {
  calma: { name: 'Calma', desc: 'Nessun modificatore al Turno.' },
  marea_alta: { name: 'Marea alta', desc: 'Rendita iniziale Turno raddoppiata (+6 Vex).' },
  marea_bassa: { name: 'Marea bassa', desc: 'Rendita iniziale Turno dimezzata (+2 Vex).' },
  zenit_doro: { name: 'Zenit d’oro', desc: 'La fascia dorata vale 2 Sigilli.' },
};

export const RELIC_INFO: Readonly<Record<RelicId, { readonly name: string; readonly desc: string }>> = {
  scambio: {
    name: 'Scambio',
    desc: '1 volta per Turno, scambia 1 tua carta scoperta con una avversaria nella stessa fascia.',
  },
  clessidra: { name: 'Clessidra', desc: 'Ricevi +1 fiche Vex extra all’inizio di ogni Turno.' },
  specchio: { name: 'Specchio', desc: 'Le tue combo Coppia valgono +7 Forza invece di +4.' },
  bussola: { name: 'Bussola', desc: 'Le tue Scale accettano un salto di 1 valore (es. 2–4–5).' },
  velo: { name: 'Velo', desc: 'Le tue carte schierate coperte ottengono +1 Forza.' },
  corona: { name: 'Corona', desc: '+4 Forza fissa nella fascia scelta quando ottieni questa Reliquia.' },
  fiche_doro: { name: 'Fiche d’oro', desc: 'Ogni puntata contesa vinta assegna +2 Vex extra.' },
  lanterna: {
    name: 'Lanterna',
    desc: '1 volta per Turno puoi sbirciare gratuitamente 1 carta coperta avversaria.',
  },
};

export const COMBO_LABELS: Readonly<Record<ComboName, string>> = {
  coppia: 'Coppia',
  scala: 'Scala',
  affinita: 'Affinità',
  dominio: 'Dominio',
};

export const MODE_LABELS: Readonly<Record<GameMode, string>> = {
  solitaire: 'Solitario',
  '2p': '2 Giocatori',
  '3p': '3 Giocatori',
  '4p': '4 Giocatori',
};

export const MODE_SUBLABELS: Readonly<Record<GameMode, string>> = {
  solitaire: 'Vs Custode',
  '2p': 'Duello',
  '3p': '3 fasce FFA',
  '4p': '4 fasce FFA',
};

export const DURATION_LABELS: Readonly<Record<DurationPreset, { readonly name: string; readonly turns: string }>> = {
  short: { name: 'Breve', turns: '4 Turni' },
  medium: { name: 'Media', turns: '6 Turni' },
  long: { name: 'Lunga', turns: '8 Turni' },
};

export const AI_TIER_LABELS: Readonly<Record<AITier, string>> = {
  novizio: 'Novizio',
  stratega: 'Stratega',
  oracolo: 'Oracolo',
};

export function describeCardItalian(card: Card, faceDown = false): string {
  if (card.kind === 'jolly_eco') {
    return 'Jolly Eco: raddoppia la tua combo più alta nella fascia (costo gioco 0 Vex).';
  }
  if (card.kind === 'jolly_ladro') {
    return 'Jolly Ladro: copia il miglior bonus combo avversario nella fascia (costo gioco 0 Vex).';
  }
  const houseName = card.house !== null ? HOUSE_LABELS[card.house] : '';
  const prefix = faceDown ? 'Coperta · ' : '';
  const power = card.house !== null ? ` — ${HOUSE_POWERS[card.house].full}` : '';
  return `${prefix}${card.value} ${houseName}${power}`;
}

export interface GuideSection {
  readonly title: string;
  readonly summary: string;
}

export const QUICK_GUIDE_SECTIONS: readonly GuideSection[] = [
  {
    title: 'Obiettivo del gioco',
    summary:
      'Schiera fino a 3 carte per fascia, combina Casate e valori per accumulare Forza, scommetti fiche Vex e vinci più Sigilli entro l’ultimo Turno (che vale sempre doppio!).',
  },
  {
    title: 'Le 4 Casate',
    summary:
      'Alba (+1 Vex alla rivelazione), Zenit (+2 Forza se scoperta), Tramonto (torna in mano se perdi la fascia), Notte (+3 Forza se coperta).',
  },
  {
    title: 'Combo di fascia',
    summary:
      'Coppia (+4, 2 valori uguali) · Scala (+7, 3 valori consecutivi) · Affinità (+3, 2 della stessa Casata) · Dominio (+8, 3 della stessa Casata).',
  },
  {
    title: 'Doppio Uso & Mercato Nero',
    summary:
      'Scarta carte dalla mano durante Schieramento o Scommesse per pagare costi (+1 Vex per carta). Nel Mercato Nero trovi 11, 12 e Jolly già pronti senza costi extra di posa.',
  },
  {
    title: 'Regole Avanzate (opzionali)',
    summary:
      'Attivale in Nuova Partita per aggiungere Leggi speciali di fascia, Eventi globali ad ogni Turno e scelta Raddoppio sui piatti vinti.',
  },
];
