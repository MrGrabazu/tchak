import type { Messages } from '../types';

export const es: Messages = {
  app: {
    tagline: 'write your drum parts.',
  },
  transport: {
    play: 'Reproducir',
    stop: 'Detener',
    tempo: 'Tempo',
    swing: 'Swing',
    swingOn: 'Swing en',
    eighths: 'corcheas',
    sixteenths: 'semicorcheas',
    timeSignature: 'Compás',
    bars: 'Compases',
    grid: 'Cuadrícula',
    metronome: 'Metrónomo',
    clickEveryEighth: 'Clic en cada corchea',
    undo: 'Deshacer',
    redo: 'Rehacer',
    clear: 'Vaciar el patrón',
  },
  gridDivision: {
    d2: '1/8',
    d3: '1/8 tresillos',
    d4: '1/16',
    d6: '1/16 seisillos',
    d8: '1/32',
  },
  editor: {
    mouseHint: 'Clic: normal → acento → fantasma → vacío · Mayús+clic: acento · Alt+clic: fantasma',
    keyHint: 'Espacio: reproducir / detener · Ctrl+Z: deshacer · Ctrl+Y: rehacer',
    offGrid: 'Fuera de la cuadrícula',
  },
  settings: {
    language: 'Idioma',
  },
  defaults: {
    projectName: 'Sin título',
    firstPattern: 'Estrofa',
    copyName: '{name} (copia)',
  },
  velocity: {
    ghost: 'Nota fantasma',
    normal: 'Normal',
    accent: 'Acento',
  },
  kit: {
    crash: 'Crash',
    ride: 'Ride',
    ride_bell: 'Campana del ride',
    hh_open: 'Hi-hat abierto',
    hh_closed: 'Hi-hat cerrado',
    hh_pedal: 'Hi-hat de pedal',
    tom_high: 'Tom agudo',
    tom_mid: 'Tom medio',
    tom_floor: 'Tom de suelo',
    snare: 'Caja',
    rimshot: 'Rimshot / cross-stick',
    kick: 'Bombo',
  },
  fileError: {
    invalidJson: 'Este archivo no es un proyecto Tchak válido (JSON ilegible).',
    notTchak: 'Este archivo no es un proyecto Tchak.',
    newerFormat:
      'Este proyecto se creó con una versión más reciente de Tchak. Actualiza la aplicación.',
    corrupt: 'Este proyecto está incompleto o dañado.',
  },
};
