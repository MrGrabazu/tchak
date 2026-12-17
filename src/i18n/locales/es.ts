import type { Messages } from '../types';

export const es: Messages = {
  app: {
    tagline: 'write your drum parts.',
    milestoneTitle: 'Hito 0 — base lista',
    summary: 'Proyecto «{name}» · {tempo} BPM · batería de {count} piezas',
    patternSummary: 'Patrón «{name}»: {bars} compases, {cells} casillas',
    next: 'Siguiente paso: hito 1, la cuadrícula interactiva y la reproducción.',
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
