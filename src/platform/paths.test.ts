import { describe, expect, it } from 'vitest';
import { baseName, safeFileName, withExtension } from './paths';

describe('baseName', () => {
  it.each([
    ['C:\\songs\\groove.tchak', 'groove'],
    ['/home/me/my.song.tchak', 'my.song'],
    ['groove', 'groove'],
    ['.hidden', '.hidden'],
  ])('%s → %s', (path, name) => {
    expect(baseName(path)).toBe(name);
  });
});

describe('withExtension', () => {
  it('adds a missing extension', () => {
    expect(withExtension('C:\\songs\\groove', 'tchak')).toBe('C:\\songs\\groove.tchak');
  });

  it('keeps an existing one, whatever its case', () => {
    expect(withExtension('groove.MID', 'mid')).toBe('groove.MID');
  });
});

describe('safeFileName', () => {
  it('replaces characters Windows refuses', () => {
    expect(safeFileName('Verse 1/2: "intro"?', 'x')).toBe('Verse 1-2- -intro--');
  });

  it('drops trailing dots and spaces', () => {
    expect(safeFileName('Outro... ', 'x')).toBe('Outro');
  });

  it('falls back when nothing is left', () => {
    expect(safeFileName('  ', 'Untitled')).toBe('Untitled');
  });
});
