import { describe, expect, it } from 'vitest';
import { FUTHARK, LABEL_GLYPHS, runeWord } from './runes';

describe('rune glyphs', () => {
  it('has a glyph for every file and rank, all inside the unit box', () => {
    for (const k of [...'abcdefgh', ...'12345678']) {
      const g = LABEL_GLYPHS[k];
      expect(g, k).toBeDefined();
      for (const stroke of g!) {
        expect(stroke.length).toBeGreaterThanOrEqual(2);
        for (const [x, y] of stroke) expect(x >= 0 && x <= 1 && y >= 0 && y <= 1).toBe(true);
      }
    }
  });
  it('rune words are deterministic', () => {
    expect(runeWord(3, 5)).toEqual(runeWord(3, 5));
    expect(runeWord(3, 5)).toHaveLength(5);
    expect(FUTHARK.length).toBeGreaterThan(10);
  });
});
