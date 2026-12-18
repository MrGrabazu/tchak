// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VELOCITIES,
  PPQ,
  createDefaultKit,
  createPattern,
  groovePattern,
  grooveById,
  setHit,
  type Pattern,
} from '../model';
import { notatePattern } from './drumNotation';
import { drawScore } from './renderScore';

const kit = createDefaultKit();

/** Draws a pattern; returns the SVG markup. Throws if VexFlow refuses the notation. */
function render(pattern: Pattern, width = 900): string {
  const element = document.createElement('div');
  drawScore(element, notatePattern(pattern, kit, DEFAULT_VELOCITIES), width);
  return element.innerHTML;
}

describe('drawScore', () => {
  it('draws every starter groove', () => {
    for (const id of ['rock', 'funk', 'shuffle', 'ballad68', 'blues128', 'metal', 'bossa']) {
      const groove = grooveById(id);
      expect(groove, id).toBeDefined();
      const svg = render(groovePattern(groove!, id));
      expect(svg, id).toContain('<svg');
    }
  });

  it('draws triplets, sextuplets, 32nds, odd meters and empty bars', () => {
    let triplets = createPattern({ bars: 2, gridDivision: 3 });
    for (let i = 0; i < 12; i += 1) triplets = setHit(triplets, 'ride', i * (PPQ / 3), 'normal');
    triplets = setHit(triplets, 'snare', PPQ / 3, 'ghost');
    render(triplets);

    let sextuplets = createPattern({ bars: 1, gridDivision: 6 });
    for (let i = 0; i < 6; i += 1)
      sextuplets = setHit(sextuplets, 'snare', i * (PPQ / 6), 'accent');
    render(sextuplets);

    let thirtySeconds = createPattern({ bars: 1, gridDivision: 8 });
    thirtySeconds = setHit(thirtySeconds, 'hh_open', PPQ / 8, 'normal');
    thirtySeconds = setHit(thirtySeconds, 'kick', (PPQ * 5) / 8, 'normal');
    render(thirtySeconds);

    let sevenEight = createPattern({ bars: 2, timeSignature: [7, 8] });
    sevenEight = setHit(sevenEight, 'kick', 0, 'normal');
    sevenEight = setHit(sevenEight, 'snare', PPQ, 'normal');
    render(sevenEight);

    render(createPattern({ bars: 4 }));
  });

  it('wraps long patterns onto several lines', () => {
    let long = createPattern({ bars: 16 });
    for (let i = 0; i < 16 * 8; i += 1) long = setHit(long, 'hh_closed', i * (PPQ / 2), 'normal');
    const svg = render(long, 600);
    const height = Number(/height="(\d+(\.\d+)?)"/.exec(svg)?.[1] ?? 0);
    expect(height).toBeGreaterThan(400);
  });
});
