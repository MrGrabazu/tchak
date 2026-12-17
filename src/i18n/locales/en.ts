/**
 * English: the reference locale. Every other locale must have exactly the same keys
 * (enforced by the `Messages` type and by `i18n.test.ts`).
 *
 * Placeholders use `{name}` and are filled by `t(key, { name })`.
 */
export const en = {
  app: {
    tagline: 'write your drum parts.',
  },
  transport: {
    play: 'Play',
    stop: 'Stop',
    tempo: 'Tempo',
    swing: 'Swing',
    swingOn: 'Swing on',
    eighths: '8ths',
    sixteenths: '16ths',
    timeSignature: 'Time signature',
    bars: 'Bars',
    grid: 'Grid',
    metronome: 'Metronome',
    clickEveryEighth: 'Click every eighth',
    undo: 'Undo',
    redo: 'Redo',
    clear: 'Clear pattern',
  },
  gridDivision: {
    d2: '1/8',
    d3: '1/8 triplets',
    d4: '1/16',
    d6: '1/16 sextuplets',
    d8: '1/32',
  },
  editor: {
    mouseHint: 'Click: normal → accent → ghost → empty · Shift+click: accent · Alt+click: ghost',
    keyHint: 'Space: play / stop · Ctrl+Z: undo · Ctrl+Y: redo',
    offGrid: 'Off the grid',
  },
  settings: {
    language: 'Language',
  },
  defaults: {
    projectName: 'Untitled',
    firstPattern: 'Verse',
    copyName: '{name} (copy)',
  },
  velocity: {
    ghost: 'Ghost note',
    normal: 'Normal',
    accent: 'Accent',
  },
  kit: {
    crash: 'Crash',
    ride: 'Ride',
    ride_bell: 'Ride bell',
    hh_open: 'Open hi-hat',
    hh_closed: 'Closed hi-hat',
    hh_pedal: 'Hi-hat pedal',
    tom_high: 'High tom',
    tom_mid: 'Mid tom',
    tom_floor: 'Floor tom',
    snare: 'Snare',
    rimshot: 'Rimshot / cross-stick',
    kick: 'Kick',
  },
  fileError: {
    invalidJson: 'This file is not a valid Tchak project (unreadable JSON).',
    notTchak: 'This file is not a Tchak project.',
    newerFormat: 'This project was made with a newer version of Tchak. Please update the app.',
    corrupt: 'This project is incomplete or corrupt.',
  },
} as const;
