import type { Messages } from '../types';

export const fr: Messages = {
  app: {
    tagline: 'write your drum parts.',
  },
  transport: {
    play: 'Lecture',
    stop: 'Stop',
    tempo: 'Tempo',
    swing: 'Swing',
    swingOn: 'Swing sur',
    eighths: 'croches',
    sixteenths: 'doubles',
    timeSignature: 'Métrique',
    bars: 'Mesures',
    grid: 'Grille',
    metronome: 'Métronome',
    clickEveryEighth: 'Clic sur chaque croche',
    undo: 'Annuler',
    redo: 'Rétablir',
    clear: 'Vider le pattern',
  },
  gridDivision: {
    d2: '1/8',
    d3: '1/8 triolets',
    d4: '1/16',
    d6: '1/16 sextolets',
    d8: '1/32',
  },
  editor: {
    mouseHint: 'Clic : normale → accent → ghost → vide · Maj+clic : accent · Alt+clic : ghost',
    keyHint: 'Espace : lecture / stop · Ctrl+Z : annuler · Ctrl+Y : rétablir',
    offGrid: 'Hors grille',
  },
  settings: {
    language: 'Langue',
  },
  defaults: {
    projectName: 'Sans titre',
    firstPattern: 'Couplet',
    copyName: '{name} (copie)',
  },
  velocity: {
    ghost: 'Ghost note',
    normal: 'Normale',
    accent: 'Accent',
  },
  kit: {
    crash: 'Crash',
    ride: 'Ride',
    ride_bell: 'Cloche de ride',
    hh_open: 'Charley ouvert',
    hh_closed: 'Charley fermé',
    hh_pedal: 'Charley pied',
    tom_high: 'Tom aigu',
    tom_mid: 'Tom médium',
    tom_floor: 'Tom basse',
    snare: 'Caisse claire',
    rimshot: 'Rimshot / cross-stick',
    kick: 'Grosse caisse',
  },
  fileError: {
    invalidJson: "Ce fichier n'est pas un projet Tchak valide (JSON illisible).",
    notTchak: "Ce fichier n'est pas un projet Tchak.",
    newerFormat: "Ce projet vient d'une version plus récente de Tchak. Mets l'application à jour.",
    corrupt: 'Ce projet est incomplet ou corrompu.',
  },
};
