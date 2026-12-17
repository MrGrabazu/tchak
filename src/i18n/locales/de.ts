import type { Messages } from '../types';

export const de: Messages = {
  app: {
    tagline: 'write your drum parts.',
    milestoneTitle: 'Meilenstein 0 — Grundgerüst steht',
    summary: 'Projekt „{name}“ · {tempo} BPM · Set mit {count} Teilen',
    patternSummary: 'Pattern „{name}“: {bars} Takte, {cells} Felder',
    next: 'Nächster Schritt: Meilenstein 1, das klickbare Raster und die Wiedergabe.',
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
