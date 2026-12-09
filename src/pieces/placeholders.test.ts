import { describe, expect, it } from 'vitest';
import { placeholderGeometry, pieceHeight } from './placeholders';
import type { PieceType } from '../engine/types';

describe('placeholder pieces', () => {
  const types: PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];
  it.each(types)('%s builds a valid, grounded, in-square geometry', (t) => {
    const g = placeholderGeometry(t);
    const box = g.boundingBox!;
    expect(g.getAttribute('position').count).toBeGreaterThan(100);
    expect(box.min.y).toBeCloseTo(0, 2);
    expect(Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z)).toBeLessThan(0.5);
    const pos = g.getAttribute('position').array as Float32Array;
    expect(pos.every((v) => Number.isFinite(v))).toBe(true);
  });
  it('the king is the tallest piece and the pawn the shortest', () => {
    const h = types.map((t) => pieceHeight(t));
    expect(Math.max(...h)).toBe(pieceHeight('k'));
    expect(Math.min(...h)).toBe(pieceHeight('p'));
  });
});
