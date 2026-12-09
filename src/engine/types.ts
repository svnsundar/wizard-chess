import type { Square as ChessSquare } from 'chess.js';

export type Square = ChessSquare;
export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface Piece {
  type: PieceType;
  color: Color;
}

/** A sparse map of occupied squares. The canonical, rules-derived board picture. */
export type BoardMap = Partial<Record<Square, Piece>>;

export interface MoveInput {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
}

export type MoveKind =
  | 'normal'
  | 'capture'
  | 'en-passant'
  | 'castle-king'
  | 'castle-queen';

/**
 * Everything the animation layer needs to stage a move, derived from the rules engine
 * at commit time so the director never has to reason about chess.
 */
export interface MoveRecord {
  /** 1-based ply index in the game. */
  ply: number;
  san: string;
  lan: string;
  color: Color;
  piece: PieceType;
  from: Square;
  to: Square;
  kind: MoveKind;
  /** Piece removed by this move, if any. */
  captured?: Piece;
  /** Where the captured piece stood (differs from `to` for en passant). */
  capturedSquare?: Square;
  /** Piece type the pawn became. */
  promotion?: PromotionPiece;
  /** Rook leg of a castling move. */
  rookMove?: { from: Square; to: Square };
  /** Did this move give check / mate? */
  check: boolean;
  mate: boolean;
  fenBefore: string;
  fenAfter: string;
}

export type DrawReason =
  | 'stalemate'
  | 'insufficient-material'
  | 'threefold-repetition'
  | 'fifty-move-rule'
  | 'agreement';

export interface GameStatus {
  turn: Color;
  inCheck: boolean;
  checkmate: boolean;
  stalemate: boolean;
  draw: boolean;
  drawReason: DrawReason | null;
  gameOver: boolean;
  /** Set only for decisive results decided on the board. */
  winner: Color | null;
}

export type GameResult =
  | { kind: 'checkmate'; winner: Color }
  | { kind: 'resignation'; winner: Color }
  | { kind: 'draw'; reason: DrawReason };

export interface SavedGame {
  version: 1;
  fen: string;
  pgn: string;
  savedAt: number;
}

export const opposite = (c: Color): Color => (c === 'w' ? 'b' : 'w');

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;
export const ALL_SQUARES: readonly Square[] = RANKS.flatMap((r) =>
  FILES.map((f) => `${f}${r}` as Square),
);

export const PIECE_NAMES: Record<PieceType, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};
