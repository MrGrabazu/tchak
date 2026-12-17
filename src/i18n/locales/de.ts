import type { Messages } from '../types';

export const de: Messages = {
  app: {
    tagline: 'write your drum parts.',
  },
  transport: {
    play: 'Abspielen',
    stop: 'Stopp',
    tempo: 'Tempo',
    swing: 'Swing',
    swingOn: 'Swing auf',
    eighths: 'Achtel',
    sixteenths: 'Sechzehntel',
    timeSignature: 'Taktart',
    bars: 'Takte',
    grid: 'Raster',
    metronome: 'Metronom',
    clickEveryEighth: 'Klick auf jede Achtel',
    undo: 'Rückgängig',
    redo: 'Wiederholen',
    clear: 'Pattern leeren',
  },
  gridDivision: {
    d2: '1/8',
    d3: '1/8-Triolen',
    d4: '1/16',
    d6: '1/16-Sextolen',
    d8: '1/32',
  },
  editor: {
    mouseHint: 'Klick: normal → Akzent → Ghost → leer · Umschalt+Klick: Akzent · Alt+Klick: Ghost',
    keyHint: 'Leertaste: Abspielen / Stopp · Strg+Z: rückgängig · Strg+Y: wiederholen',
    offGrid: 'Außerhalb des Rasters',
  },
  settings: {
    language: 'Sprache',
  },
  defaults: {
    projectName: 'Ohne Titel',
    firstPattern: 'Strophe',
    copyName: '{name} (Kopie)',
  },
  velocity: {
    ghost: 'Ghost Note',
    normal: 'Normal',
    accent: 'Akzent',
  },
  kit: {
    crash: 'Crash',
    ride: 'Ride',
    ride_bell: 'Ride-Glocke',
    hh_open: 'Hi-Hat offen',
    hh_closed: 'Hi-Hat geschlossen',
    hh_pedal: 'Hi-Hat Pedal',
    tom_high: 'Hängetom hoch',
    tom_mid: 'Hängetom tief',
    tom_floor: 'Standtom',
    snare: 'Snare',
    rimshot: 'Rimshot / Cross-Stick',
    kick: 'Bassdrum',
  },
  fileError: {
    invalidJson: 'Diese Datei ist kein gültiges Tchak-Projekt (JSON nicht lesbar).',
    notTchak: 'Diese Datei ist kein Tchak-Projekt.',
    newerFormat:
      'Dieses Projekt wurde mit einer neueren Tchak-Version erstellt. Bitte aktualisiere die App.',
    corrupt: 'Dieses Projekt ist unvollständig oder beschädigt.',
  },
};
