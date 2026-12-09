import { Chess } from 'chess.js';
import type { Color, PieceType, Square } from './types';

/** One line on how each kind of piece moves, for "Show me how it moves". */
export const HOW_IT_MOVES: Record<PieceType, string> = {
  p: 'Pawns march one square forward (two on their first move) and capture one square diagonally forward.',
  n: 'Knights leap in an L: two squares one way and one to the side, jumping over anything in between.',
  b: 'Bishops glide any distance diagonally, but cannot jump over other pieces.',
  r: 'Rooks charge any distance straight along a row or column, but cannot jump over other pieces.',
  q: 'The queen moves any distance in a straight line or along a diagonal: the strongest piece.',
  k: 'The king steps one square in any direction, never into danger, and can castle with a rook.',
};

export const PIECE_NAMES: Record<PieceType, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

/**
 * Where the piece on `square` could move right now. For the side not to move, the
 * position is looked at as if it were that side's turn (en passant dropped), so you can
 * study the opponent's pieces too. Returns null when there is no piece there.
 */
export function lessonFor(fen: string, square: Square): { piece: PieceType; color: Color; targets: Square[] } | null {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  const piece = chess.get(square);
  if (!piece) return null;
  let targets: Square[] = [];
  try {
    if (piece.color !== chess.turn()) {
      const parts = fen.split(' ');
      parts[1] = piece.color;
      parts[3] = '-';
      chess = new Chess(parts.join(' '), { skipValidation: true });
    }
    targets = [...new Set(chess.moves({ square, verbose: true }).map((m) => m.to as Square))];
  } catch {
    targets = [];
  }
  return { piece: piece.type as PieceType, color: piece.color as Color, targets };
}

export function lessonText(piece: PieceType, color: Color, targets: number): string {
  const who = `${color === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[piece]}`;
  const now = targets === 0 ? 'It has nowhere to go right now.' : `It can reach ${targets} square${targets === 1 ? '' : 's'} now.`;
  return `${who}: ${HOW_IT_MOVES[piece]} ${now}`;
}

const file = (s: Square) => s.charCodeAt(0) - 97;
const rank = (s: Square) => Number(s[1]) - 1;

/**
 * The path a piece takes to a target, as board coordinates (file, rank) from 0–7: a
 * straight line for most pieces, an L (long leg first) for a knight. Castling is drawn
 * as the king's two-square slide.
 */
export function movePath(piece: PieceType, from: Square, to: Square): [number, number][] {
  const a: [number, number] = [file(from), rank(from)];
  const b: [number, number] = [file(to), rank(to)];
  if (piece !== 'n') return [a, b];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const corner: [number, number] = Math.abs(dx) > Math.abs(dy) ? [b[0], a[1]] : [a[0], b[1]];
  return [a, corner, b];
}
