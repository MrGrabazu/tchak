/**
 * Draws written bars (`drumNotation`) as an SVG drum score with VexFlow. The music font
 * (Bravura) is embedded in the `vexflow/bravura` build: nothing is downloaded.
 */
import {
  Articulation,
  Beam,
  Dot,
  Formatter,
  ModifierPosition,
  Parenthesis,
  Renderer,
  Stave,
  StaveNote,
  Stem,
  Tuplet,
  Voice,
  type Note,
} from 'vexflow/bravura';
import type { NotationBar, NotationEvent, Notehead } from './drumNotation';

const HEAD_SUFFIX: Record<Notehead, string> = {
  normal: '',
  x: '/x2',
  'circle-x': '/x3',
  diamond: '/d2',
  triangle: '/t2',
};

const VEXFLOW_DURATION: Record<number, string> = {
  1: 'w',
  2: 'h',
  4: 'q',
  8: '8',
  16: '16',
  32: '32',
  64: '64',
};

const STAVE_HEIGHT = 120;
const FIRST_BAR_EXTRA = 70; // clef and time signature
const MIN_BAR_WIDTH = 120;
const EVENT_WIDTH = 26;
/** VexFlow's "end" bar line (thin + thick). */
const FINAL_BAR_LINE = 3;

function barWidth(bar: NotationBar): number {
  const events = Math.max(bar.hands.length, bar.feet.length);
  return Math.max(MIN_BAR_WIDTH, 30 + events * EVENT_WIDTH);
}

/** VexFlow notes of one voice, with their beams and tuplets. */
function buildVoice(events: NotationEvent[], bar: NotationBar, voice: 'hands' | 'feet') {
  const up = voice === 'hands';
  const notes: StaveNote[] = events.map((event) => {
    if (event.hits.length === 0) {
      const restKey = up ? 'c/5' : 'e/4';
      if (event.measureRest) {
        return new StaveNote({
          keys: [restKey],
          duration: 'wr',
          alignCenter: true,
          clef: 'percussion',
        });
      }
      const note = new StaveNote({
        keys: [restKey],
        duration: `${VEXFLOW_DURATION[event.value]}${'d'.repeat(event.dots)}r`,
        clef: 'percussion',
      });
      if (event.dots) Dot.buildAndAttach([note], { all: true });
      return note;
    }
    const note = new StaveNote({
      keys: event.hits.map(
        (h) =>
          `${h.position.step.toLowerCase()}/${h.position.octave}${HEAD_SUFFIX[h.position.head]}`,
      ),
      duration: `${VEXFLOW_DURATION[event.value]}${'d'.repeat(event.dots)}`,
      stemDirection: up ? Stem.UP : Stem.DOWN,
      clef: 'percussion',
    });
    if (event.dots) Dot.buildAndAttach([note], { all: true });
    event.hits.forEach((hit, index) => {
      if (hit.ghost) {
        note.addModifier(new Parenthesis(ModifierPosition.LEFT), index);
        note.addModifier(new Parenthesis(ModifierPosition.RIGHT), index);
      }
    });
    if (event.hits.some((h) => h.position.open)) {
      note.addModifier(new Articulation('ah').setPosition(ModifierPosition.ABOVE), 0);
    }
    if (event.hits.some((h) => h.accent)) {
      const position = up ? ModifierPosition.ABOVE : ModifierPosition.BELOW;
      note.addModifier(new Articulation('a>').setPosition(position), 0);
    }
    return note;
  });

  // Beams and tuplets, beat by beat.
  const beams: Beam[] = [];
  const tuplets: Tuplet[] = [];
  const groups = new Map<number, number[]>();
  events.forEach((e, i) => groups.set(e.group, [...(groups.get(e.group) ?? []), i]));
  for (const indexes of groups.values()) {
    const first = events[indexes[0]!]!;
    if (first.tuplet && bar.tupletSize > 0) {
      const six = bar.tupletSize === 6;
      tuplets.push(
        new Tuplet(
          indexes.map((i) => notes[i]!),
          { numNotes: six ? 6 : 3, notesOccupied: six ? 4 : 2, bracketed: true },
        ),
      );
    }
    let run: StaveNote[] = [];
    const flush = () => {
      if (run.length > 1) beams.push(new Beam(run));
      run = [];
    };
    for (const i of indexes) {
      const event = events[i]!;
      if (event.hits.length > 0 && event.value >= 8) run.push(notes[i]!);
      else flush();
    }
    flush();
  }
  return { notes, beams, tuplets };
}

/** Where a bar was drawn: its note area, in the SVG's pixels (for the playback cursor). */
export interface DrawnBar {
  x: number;
  width: number;
  y: number;
  height: number;
}

/**
 * Draws the bars into `element` (replacing its content), wrapping lines at `width`.
 * Returns where each bar was drawn, in bar order.
 */
export function drawScore(element: HTMLElement, bars: NotationBar[], width: number): DrawnBar[] {
  const drawn: DrawnBar[] = [];
  element.innerHTML = '';
  const renderer = new Renderer(element as HTMLDivElement, Renderer.Backends.SVG);
  const context = renderer.getContext();

  // Lay bars out in lines.
  const lines: { bar: NotationBar; index: number; width: number }[][] = [[]];
  let used = 0;
  bars.forEach((bar, index) => {
    const line = lines.at(-1)!;
    const w = barWidth(bar) + (line.length === 0 ? FIRST_BAR_EXTRA : 0);
    if (line.length > 0 && used + w > width) {
      lines.push([{ bar, index, width: barWidth(bar) + FIRST_BAR_EXTRA }]);
      used = barWidth(bar) + FIRST_BAR_EXTRA;
    } else {
      line.push({ bar, index, width: w });
      used += w;
    }
  });
  renderer.resize(width, lines.length * STAVE_HEIGHT + 20);

  let previous: NotationBar | null = null;
  lines.forEach((line, row) => {
    // Full lines are stretched to the width; a short last line keeps its natural size.
    const natural = line.reduce((sum, b) => sum + b.width, 0);
    const stretch = row < lines.length - 1 || natural > width * 0.6 ? (width - 10) / natural : 1;
    let x = 5;
    line.forEach(({ bar, index, width: w }, n) => {
      const staveWidth = w * stretch;
      const stave = new Stave(x, 10 + row * STAVE_HEIGHT, staveWidth);
      const [beats, unit] = bar.timeSignature;
      const signatureChanged =
        !previous || previous.timeSignature[0] !== beats || previous.timeSignature[1] !== unit;
      if (n === 0) stave.addClef('percussion');
      if (n === 0 || signatureChanged) stave.addTimeSignature(`${beats}/${unit}`);
      if (n === 0) stave.setMeasure(index + 1);
      if (index === bars.length - 1) stave.setEndBarType(FINAL_BAR_LINE);
      stave.setContext(context).draw();
      const top = stave.getYForLine(0);
      const bottom = stave.getYForLine(4);
      drawn[index] = {
        x: stave.getNoteStartX(),
        width: Math.max(0, stave.getNoteEndX() - stave.getNoteStartX()),
        y: top - 24,
        height: bottom - top + 48,
      };

      const hands = buildVoice(bar.hands, bar, 'hands');
      const feet = buildVoice(bar.feet, bar, 'feet');
      const voices = [hands, feet].map((v) =>
        new Voice({ numBeats: beats, beatValue: unit })
          .setMode(Voice.Mode.SOFT)
          .addTickables(v.notes as Note[]),
      );
      new Formatter()
        .joinVoices(voices)
        .format(voices, Math.max(40, stave.getNoteEndX() - stave.getNoteStartX() - 10));
      voices.forEach((v) => v.draw(context, stave));
      [...hands.beams, ...feet.beams].forEach((b) => b.setContext(context).draw());
      [...hands.tuplets, ...feet.tuplets].forEach((t) => t.setContext(context).draw());

      x += staveWidth;
      previous = bar;
    });
  });
  return drawn;
}
