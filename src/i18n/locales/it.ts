import type { Messages } from '../types';

export const it: Messages = {
  app: {
    tagline: 'write your drum parts.',
    milestoneTitle: 'Traguardo 0 — base pronta',
    summary: 'Progetto «{name}» · {tempo} BPM · batteria di {count} pezzi',
    patternSummary: 'Pattern «{name}»: {bars} battute, {cells} caselle',
    next: 'Prossimo passo: traguardo 1, la griglia cliccabile e la riproduzione.',
  },
  settings: {
    language: 'Lingua',
  },
  defaults: {
    projectName: 'Senza titolo',
    firstPattern: 'Strofa',
    copyName: '{name} (copia)',
  },
  velocity: {
    ghost: 'Ghost note',
    normal: 'Normale',
    accent: 'Accento',
  },
  kit: {
    crash: 'Crash',
    ride: 'Ride',
    ride_bell: 'Campana del ride',
    hh_open: 'Hi-hat aperto',
    hh_closed: 'Hi-hat chiuso',
    hh_pedal: 'Hi-hat a pedale',
    tom_high: 'Tom alto',
    tom_mid: 'Tom medio',
    tom_floor: 'Timpano',
    snare: 'Rullante',
    rimshot: 'Rimshot / cross-stick',
    kick: 'Cassa',
  },
  fileError: {
    invalidJson: 'Questo file non è un progetto Tchak valido (JSON illeggibile).',
    notTchak: 'Questo file non è un progetto Tchak.',
    newerFormat:
      "Questo progetto è stato creato con una versione più recente di Tchak. Aggiorna l'applicazione.",
    corrupt: 'Questo progetto è incompleto o danneggiato.',
  },
};
