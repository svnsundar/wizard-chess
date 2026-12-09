import { describe, expect, it } from 'vitest';
import { ALL_SQUARES } from '../engine/types';
import { isDarkSquare, squareToWorld, worldToSquare } from './coords';

describe('board coordinates', () => {
  it('places a1 near-left and h8 far-right', () => {
    expect(squareToWorld('a1')).toEqual([-3.5, 3.5]);
    expect(squareToWorld('h8')).toEqual([3.5, -3.5]);
  });
  it('round-trips every square, including near the edges of a tile', () => {
    for (const sq of ALL_SQUARES) {
      const [x, z] = squareToWorld(sq);
      expect(worldToSquare(x, z)).toBe(sq);
      expect(worldToSquare(x + 0.49, z - 0.49)).toBe(sq);
    }
    expect(worldToSquare(4.1, 0)).toBeNull();
    expect(worldToSquare(0, -4.1)).toBeNull();
  });
  it('a1 and h8 are dark, h1 is light', () => {
    expect(isDarkSquare('a1')).toBe(true);
    expect(isDarkSquare('h8')).toBe(true);
    expect(isDarkSquare('h1')).toBe(false);
  });
});
