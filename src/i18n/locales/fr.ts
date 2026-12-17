import type { Messages } from '../types';

export const fr: Messages = {
  app: {
    tagline: 'write your drum parts.',
    milestoneTitle: 'Jalon 0 — socle en place',
    summary: 'Projet « {name} » · {tempo} BPM · kit de {count} éléments',
    patternSummary: 'Pattern « {name} » : {bars} mesures, {cells} cases',
    next: 'Prochaine étape : jalon 1, la grille cliquable et la lecture.',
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
