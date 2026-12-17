import { setHit } from './project';
import { PPQ, ticksPerBar } from './time';
import type { Pattern } from './types';

/**
 * Basic rock beat on every bar of a 4/4 pattern: hi-hat 8ths (accent on the beats),
 * kick on 1, 3 and the "and" of 3, snare on 2 and 4.
 * First entry of the future starter-groove library.
 */
export function basicRockGroove(pattern: Pattern): Pattern {
  let p: Pattern = { ...pattern, hits: [] };
  const bar = ticksPerBar(pattern.timeSignature);
  const eighth = PPQ / 2;
  for (let b = 0; b < pattern.bars; b++) {
    const start = b * bar;
    for (let i = 0; i < 8; i++) {
      p = setHit(p, 'hh_closed', start + i * eighth, i % 2 === 0 ? 'accent' : 'normal');
    }
    for (const beat of [0, 2, 2.5]) p = setHit(p, 'kick', start + beat * PPQ, 'normal');
    for (const beat of [1, 3]) p = setHit(p, 'snare', start + beat * PPQ, 'accent');
  }
  return p;
}
