import type { Square } from '../engine/types';

/** One world unit per square. Board centred on the origin, white's back rank nearest +z. */
export const SQUARE_SIZE = 1;

export function squareToWorld(sq: Square): [number, number] {
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  return [(file - 3.5) * SQUARE_SIZE, (3.5 - rank) * SQUARE_SIZE];
}

export function worldToSquare(x: number, z: number): Square | null {
  const file = Math.floor(x / SQUARE_SIZE + 4);
  const rank = Math.floor(4 - z / SQUARE_SIZE);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${String.fromCharCode(97 + file)}${rank + 1}` as Square;
}

export function isDarkSquare(sq: Square): boolean {
  return (sq.charCodeAt(0) - 97 + (sq.charCodeAt(1) - 49)) % 2 === 0;
}
