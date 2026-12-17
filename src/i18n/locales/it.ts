import type { Messages } from '../types';

export const it: Messages = {
  app: {
    tagline: 'write your drum parts.',
  },
  transport: {
    play: 'Riproduci',
    stop: 'Stop',
    tempo: 'Tempo',
    swing: 'Swing',
    swingOn: 'Swing su',
    eighths: 'crome',
    sixteenths: 'semicrome',
    timeSignature: 'Tempo in chiave',
    bars: 'Battute',
    grid: 'Griglia',
    metronome: 'Metronomo',
    clickEveryEighth: 'Clic su ogni croma',
    undo: 'Annulla',
    redo: 'Ripristina',
    clear: 'Svuota il pattern',
  },
  gridDivision: {
    d2: '1/8',
    d3: '1/8 terzine',
    d4: '1/16',
    d6: '1/16 sestine',
    d8: '1/32',
  },
  editor: {
    mouseHint: 'Clic: normale → accento → ghost → vuoto · Maiusc+clic: accento · Alt+clic: ghost',
    keyHint: 'Spazio: riproduci / stop · Ctrl+Z: annulla · Ctrl+Y: ripristina',
    offGrid: 'Fuori griglia',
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
