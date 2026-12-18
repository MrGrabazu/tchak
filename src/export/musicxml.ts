/**
 * MusicXML export (partwise, version 4.0): a drum staff that opens in MuseScore, Guitar Pro,
 * Sibelius, Dorico…
 *
 * One part, percussion clef, two voices (hands up, feet down), one instrument per kit element
 * with its General MIDI note. The song is written bar after bar (repeats written out).
 */
import { PPQ, isCompound, type KitElement, type Pattern, type Project } from '../model';
import {
  notatePattern,
  type NotationBar,
  type NotationEvent,
  type NotationHit,
} from '../notation/drumNotation';
import type { MidiScope } from './midi';

export interface MusicXmlOptions {
  scope: MidiScope;
  /** Title of the score (translated by the UI if needed). */
  title: string;
  /** Name of the drum part ("Drums", translated). */
  partName: string;
  /** Display name of a kit element (translated). */
  elementName: (element: KitElement) => string;
}

const TYPE_NAMES: Record<number, string> = {
  1: 'whole',
  2: 'half',
  4: 'quarter',
  8: 'eighth',
  16: '16th',
  32: '32nd',
  64: '64th',
};

const NOTEHEADS: Record<NotationHit['position']['head'], string> = {
  normal: 'normal',
  x: 'x',
  'circle-x': 'circle-x',
  diamond: 'diamond',
  triangle: 'triangle',
};

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function patternsOf(project: Project, scope: MidiScope): Pattern[] {
  const byId = new Map(project.patterns.map((p) => [p.id, p]));
  if (scope.kind === 'pattern') {
    const pattern = byId.get(scope.patternId);
    if (!pattern) throw new Error(`Pattern not found: ${scope.patternId}`);
    return [pattern];
  }
  return project.song.flatMap((s) => {
    const pattern = byId.get(s.patternId);
    return pattern ? Array<Pattern>(s.repeat).fill(pattern) : [];
  });
}

/** Writes the score. */
export function exportMusicXml(project: Project, options: MusicXmlOptions): string {
  const bars: NotationBar[] = patternsOf(project, options.scope).flatMap((p) =>
    notatePattern(p, project.kit, project.velocities),
  );
  const instrumentId = new Map(project.kit.map((e, i) => [e.id, `P1-I${i + 1}`]));

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8" standalone="no"?>',
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
    '<score-partwise version="4.0">',
    `  <work><work-title>${escapeXml(options.title)}</work-title></work>`,
    '  <identification><encoding><software>Tchak</software></encoding></identification>',
    '  <part-list>',
    '    <score-part id="P1">',
    `      <part-name>${escapeXml(options.partName)}</part-name>`,
  ];
  for (const element of project.kit) {
    const id = instrumentId.get(element.id)!;
    lines.push(
      `      <score-instrument id="${id}"><instrument-name>${escapeXml(options.elementName(element))}</instrument-name></score-instrument>`,
    );
  }
  for (const element of project.kit) {
    const id = instrumentId.get(element.id)!;
    lines.push(
      `      <midi-instrument id="${id}"><midi-channel>10</midi-channel><midi-unpitched>${element.midiNote + 1}</midi-unpitched></midi-instrument>`,
    );
  }
  lines.push('    </score-part>', '  </part-list>', '  <part id="P1">');

  let previous: NotationBar | null = null;
  bars.forEach((bar, index) => {
    lines.push(`    <measure number="${index + 1}">`);
    const [beats, unit] = bar.timeSignature;
    const newSignature =
      !previous || previous.timeSignature[0] !== beats || previous.timeSignature[1] !== unit;
    if (index === 0) {
      lines.push(
        '      <attributes>',
        `        <divisions>${PPQ}</divisions>`,
        '        <key><fifths>0</fifths></key>',
        `        <time><beats>${beats}</beats><beat-type>${unit}</beat-type></time>`,
        '        <clef><sign>percussion</sign><line>2</line></clef>',
        '      </attributes>',
      );
      lines.push(...tempoDirection(project.tempo, bar));
    } else if (newSignature) {
      lines.push(
        `      <attributes><time><beats>${beats}</beats><beat-type>${unit}</beat-type></time></attributes>`,
      );
    }
    lines.push(...voiceXml(bar.hands, 1, 'up', instrumentId));
    lines.push(`      <backup><duration>${bar.ticks}</duration></backup>`);
    lines.push(...voiceXml(bar.feet, 2, 'down', instrumentId));
    if (index === bars.length - 1) {
      lines.push('      <barline location="right"><bar-style>light-heavy</bar-style></barline>');
    }
    lines.push('    </measure>');
    previous = bar;
  });

  lines.push('  </part>', '</score-partwise>', '');
  return lines.join('\n');
}

/** Tempo mark: quarter = tempo, or dotted quarter in 6/8, 9/8, 12/8. */
function tempoDirection(tempo: number, bar: NotationBar): string[] {
  const compound = isCompound(bar.timeSignature);
  const perMinute = Math.round(compound ? tempo / 1.5 : tempo);
  return [
    '      <direction placement="above">',
    `        <direction-type><metronome><beat-unit>quarter</beat-unit>${compound ? '<beat-unit-dot/>' : ''}<per-minute>${perMinute}</per-minute></metronome></direction-type>`,
    `        <sound tempo="${Math.round(tempo * 100) / 100}"/>`,
    '      </direction>',
  ];
}

function voiceXml(
  events: NotationEvent[],
  voice: number,
  stem: 'up' | 'down',
  instrumentId: Map<string, string>,
): string[] {
  const lines: string[] = [];
  events.forEach((event, i) => {
    // Tuplet brackets: from the first to the last event of a tuplet beat.
    const startsTuplet = event.tuplet && events[i - 1]?.group !== event.group;
    const endsTuplet = event.tuplet && events[i + 1]?.group !== event.group;
    const common = (chord: boolean, body: string[], notations: string[]) => {
      const tuplet = [
        ...(startsTuplet && !chord ? ['<tuplet type="start" bracket="yes"/>'] : []),
        ...(endsTuplet && !chord ? ['<tuplet type="stop"/>'] : []),
      ];
      const allNotations = [...tuplet, ...notations];
      return [
        '      <note>',
        ...(chord ? ['        <chord/>'] : []),
        ...body,
        ...(allNotations.length ? [`        <notations>${allNotations.join('')}</notations>`] : []),
        '      </note>',
      ];
    };
    const rhythm = (id?: string) => [
      `        <duration>${Math.round(event.ticks)}</duration>`,
      ...(id ? [`        <instrument id="${id}"/>`] : []),
      `        <voice>${voice}</voice>`,
      ...(event.measureRest ? [] : [`        <type>${TYPE_NAMES[event.value]}</type>`]),
      ...(event.dots ? ['        <dot/>'] : []),
      ...(event.tuplet
        ? [
            '        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>',
          ]
        : []),
    ];

    if (event.hits.length === 0) {
      const rest = event.measureRest ? '<rest measure="yes"/>' : '<rest/>';
      lines.push(...common(false, [`        ${rest}`, ...rhythm()], []));
      return;
    }
    event.hits.forEach((hit, n) => {
      const { step, octave, head, open } = hit.position;
      const notations = [
        ...(hit.accent ? ['<articulations><accent/></articulations>'] : []),
        ...(open ? ['<technical><open/></technical>'] : []),
      ];
      const notehead = hit.ghost
        ? `<notehead parentheses="yes">${NOTEHEADS[head]}</notehead>`
        : head === 'normal'
          ? ''
          : `<notehead>${NOTEHEADS[head]}</notehead>`;
      lines.push(
        ...common(
          n > 0,
          [
            `        <unpitched><display-step>${step}</display-step><display-octave>${octave}</display-octave></unpitched>`,
            ...rhythm(instrumentId.get(hit.element)),
            `        <stem>${stem}</stem>`,
            ...(notehead ? [`        ${notehead}`] : []),
          ],
          notations,
        ),
      );
    });
  });
  return lines;
}
