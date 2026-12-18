import { describe, expect, it } from 'vitest';
import { PPQ, createPattern, createProject, setHit, type Project } from '../model';
import { exportMusicXml, type MusicXmlOptions } from './musicxml';

function demo(): Project {
  let verse = createPattern({ name: 'Verse', bars: 1 });
  verse = setHit(verse, 'kick', 0, 'normal');
  verse = setHit(verse, 'snare', PPQ, 'accent');
  verse = setHit(verse, 'hh_open', PPQ * 2, 'normal');
  verse = setHit(verse, 'snare', PPQ * 3, 'ghost');
  let bridge = createPattern({ name: 'Bridge', bars: 1, timeSignature: [6, 8] });
  bridge = setHit(bridge, 'kick', 0, 'normal');
  return {
    ...createProject({ name: 'Demo & co' }),
    tempo: 120,
    patterns: [verse, bridge],
    song: [
      { patternId: verse.id, repeat: 2 },
      { patternId: bridge.id, repeat: 1 },
    ],
  };
}

const options: MusicXmlOptions = {
  scope: { kind: 'song' },
  title: 'Demo & co',
  partName: 'Drums',
  elementName: (e) => e.id,
};

const count = (text: string, part: string) => text.split(part).length - 1;

describe('exportMusicXml', () => {
  it('writes a percussion part with one instrument per kit element', () => {
    const xml = exportMusicXml(demo(), options);
    expect(xml).toMatch(/^<\?xml/);
    expect(xml).toContain('<work-title>Demo &amp; co</work-title>');
    expect(xml).toContain('<sign>percussion</sign>');
    expect(count(xml, '<score-instrument ')).toBe(12);
    // General MIDI notes are counted from 1 in MusicXML: kick 36 → 37.
    expect(xml).toContain('<midi-unpitched>37</midi-unpitched>');
    expect(xml).toContain('<per-minute>120</per-minute>');
  });

  it('writes out the song, with time signature changes', () => {
    const xml = exportMusicXml(demo(), options);
    expect(count(xml, '<measure ')).toBe(3);
    expect(count(xml, '<beat-type>')).toBe(2);
    expect(xml).toContain('<beats>6</beats><beat-type>8</beat-type>');
    expect(count(xml, '<backup>')).toBe(3);
    expect(xml).toContain('<bar-style>light-heavy</bar-style>');
  });

  it('writes noteheads, accents, ghost notes and the open hi-hat', () => {
    const project = demo();
    const xml = exportMusicXml(project, {
      ...options,
      scope: { kind: 'pattern', patternId: project.patterns[0]!.id },
    });
    expect(count(xml, '<measure ')).toBe(1);
    expect(xml).toContain('<display-step>C</display-step><display-octave>5</display-octave>');
    expect(xml).toContain('<accent/>');
    expect(xml).toContain('<notehead parentheses="yes">normal</notehead>');
    expect(xml).toContain('<notehead>x</notehead>');
    expect(xml).toContain('<technical><open/></technical>');
  });

  it('keeps every voice of a bar the same length as the bar', () => {
    const xml = exportMusicXml(demo(), options);
    const measures = xml.split('<measure ').slice(1);
    const lengths = [PPQ * 4, PPQ * 4, PPQ * 3];
    measures.forEach((measure, i) => {
      const [hands = '', feet = ''] = measure.split('<backup>');
      const total = (voice: string) =>
        voice
          .split('<note>')
          .slice(1)
          .filter((n) => !n.includes('<chord/>'))
          .reduce((sum, n) => sum + Number(/<duration>(\d+)</.exec(n)?.[1] ?? 0), 0);
      expect(total(hands)).toBe(lengths[i]);
      expect(total(feet.replace(/^<duration>\d+<\/duration><\/backup>/, ''))).toBe(lengths[i]);
    });
  });
});
