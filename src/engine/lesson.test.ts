import { describe, expect, it } from 'vitest';
import { START_FEN } from './GameController';
import { lessonFor, lessonText, movePath } from './lesson';

describe('show me how it moves', () => {
  it('lists the moves of the side to move', () => {
    const l = lessonFor(START_FEN, 'g1')!;
    expect(l.piece).toBe('n');
    expect(l.targets.sort()).toEqual(['f3', 'h3']);
  });

  it('also works for the other side\'s pieces', () => {
    const l = lessonFor(START_FEN, 'e7')!;
    expect(l.color).toBe('b');
    expect(l.targets.sort()).toEqual(['e5', 'e6']);
  });

  it('returns null for an empty square', () => {
    expect(lessonFor(START_FEN, 'e4')).toBeNull();
  });

  it('explains in one line', () => {
    expect(lessonText('n', 'w', 2)).toMatch(/^White knight: Knights leap in an L.*2 squares now\.$/);
    expect(lessonText('r', 'b', 0)).toMatch(/nowhere to go/);
  });

  it('draws a knight as an L and others straight', () => {
    expect(movePath('n', 'g1', 'f3')).toEqual([[6, 0], [6, 2], [5, 2]]);
    expect(movePath('n', 'b1', 'd2')).toEqual([[1, 0], [3, 0], [3, 1]]);
    expect(movePath('b', 'c1', 'h6')).toEqual([[2, 0], [7, 5]]);
  });
});
