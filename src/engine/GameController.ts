import { Chess, type Move } from 'chess.js';
import {
  ALL_SQUARES,
  type BoardMap,
  type Color,
  type DrawReason,
  type GameStatus,
  type MoveInput,
  type MoveKind,
  type MoveRecord,
  type Piece,
  type PieceType,
  type PromotionPiece,
  type SavedGame,
  type Square,
} from './types.ts';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/**
 * The single source of truth for the game. Wraps chess.js and exposes a small,
 * never-throwing API that returns plain data the rest of the app can consume.
 */
export class GameController {
  private chess: Chess;
  private records: MoveRecord[] = [];
  private startFen: string;

  constructor(fen: string = START_FEN) {
    this.chess = new Chess();
    this.startFen = START_FEN;
    if (fen !== START_FEN && !this.loadFen(fen)) {
      throw new Error(`Invalid FEN: ${fen}`);
    }
  }

  // ---------------------------------------------------------------- queries

  fen(): string {
    return this.chess.fen();
  }

  pgn(): string {
    return this.chess.pgn();
  }

  turn(): Color {
    return this.chess.turn();
  }

  /** Initial position of the current game (useful for replaying history). */
  initialFen(): string {
    return this.startFen;
  }

  board(): BoardMap {
    const map: BoardMap = {};
    for (const sq of ALL_SQUARES) {
      const p = this.chess.get(sq);
      if (p) map[sq] = { type: p.type, color: p.color };
    }
    return map;
  }

  pieceAt(square: Square): Piece | undefined {
    const p = this.chess.get(square);
    return p ? { type: p.type, color: p.color } : undefined;
  }

  /** Legal moves, optionally only for the piece on `square`. */
  legalMoves(square?: Square): MoveInput[] {
    const moves = square
      ? this.chess.moves({ square, verbose: true })
      : this.chess.moves({ verbose: true });
    return moves.map((m) => ({
      from: m.from,
      to: m.to,
      ...(m.promotion ? { promotion: m.promotion as PromotionPiece } : {}),
    }));
  }

  /** Unique destination squares for the piece on `square`. */
  legalTargets(square: Square): Square[] {
    return [...new Set(this.chess.moves({ square, verbose: true }).map((m) => m.to))];
  }

  isLegal(input: MoveInput): boolean {
    return this.chess
      .moves({ square: input.from, verbose: true })
      .some(
        (m) =>
          m.to === input.to &&
          (m.promotion ? m.promotion === (input.promotion ?? m.promotion) : true),
      );
  }

  /** True if moving from→to is a legal pawn move that requires choosing a promotion piece. */
  needsPromotion(from: Square, to: Square): boolean {
    return this.chess
      .moves({ square: from, verbose: true })
      .some((m) => m.to === to && !!m.promotion);
  }

  status(): GameStatus {
    const c = this.chess;
    const checkmate = c.isCheckmate();
    const stalemate = c.isStalemate();
    let drawReason: DrawReason | null = null;
    if (stalemate) drawReason = 'stalemate';
    else if (c.isInsufficientMaterial()) drawReason = 'insufficient-material';
    else if (c.isThreefoldRepetition()) drawReason = 'threefold-repetition';
    else if (c.isDrawByFiftyMoves()) drawReason = 'fifty-move-rule';
    const draw = drawReason !== null;
    return {
      turn: c.turn(),
      inCheck: c.inCheck(),
      checkmate,
      stalemate,
      draw,
      drawReason,
      gameOver: checkmate || draw,
      winner: checkmate ? (c.turn() === 'w' ? 'b' : 'w') : null,
    };
  }

  history(): readonly MoveRecord[] {
    return this.records;
  }

  lastMove(): MoveRecord | undefined {
    return this.records[this.records.length - 1];
  }

  /** Pieces removed from the board, grouped by the color that lost them. */
  captured(): Record<Color, PieceType[]> {
    const out: Record<Color, PieceType[]> = { w: [], b: [] };
    for (const r of this.records) if (r.captured) out[r.captured.color].push(r.captured.type);
    return out;
  }

  pieceCount(): Record<Color, number> {
    const out: Record<Color, number> = { w: 0, b: 0 };
    for (const p of Object.values(this.board())) out[p.color]++;
    return out;
  }

  // ---------------------------------------------------------------- mutations

  /**
   * Commit a move to the rules engine. Returns the full record on success or `null`
   * if the move is illegal. A promotion without a chosen piece defaults to queen.
   */
  move(input: MoveInput): MoveRecord | null {
    const fenBefore = this.chess.fen();
    let m: Move;
    try {
      m = this.chess.move({
        from: input.from,
        to: input.to,
        promotion: input.promotion ?? (this.needsPromotion(input.from, input.to) ? 'q' : undefined),
      });
    } catch {
      return null;
    }
    const record = this.toRecord(m, fenBefore);
    this.records.push(record);
    return record;
  }

  /** Play a move given in SAN ("Nf3") or UCI/LAN ("g1f3", "e7e8q"). */
  moveNotation(notation: string): MoveRecord | null {
    const uci = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(notation);
    if (uci) {
      return this.move({
        from: uci[1] as Square,
        to: uci[2] as Square,
        ...(uci[3] ? { promotion: uci[3] as PromotionPiece } : {}),
      });
    }
    const fenBefore = this.chess.fen();
    try {
      const m = this.chess.move(notation);
      const record = this.toRecord(m, fenBefore);
      this.records.push(record);
      return record;
    } catch {
      return null;
    }
  }

  /** Take back the last ply. Returns the record that was undone. */
  undo(): MoveRecord | null {
    if (this.records.length === 0) return null;
    const m = this.chess.undo();
    if (!m) return null;
    return this.records.pop() ?? null;
  }

  reset(): void {
    this.chess.reset();
    this.records = [];
    this.startFen = START_FEN;
  }

  /** Load a position. Clears move history. Returns false (and changes nothing) if invalid. */
  loadFen(fen: string): boolean {
    const probe = new Chess();
    try {
      probe.load(fen);
    } catch {
      return false;
    }
    this.chess = probe;
    this.records = [];
    this.startFen = probe.fen();
    return true;
  }

  /** Load a game from PGN, rebuilding the full move history. */
  loadPgn(pgn: string): boolean {
    const probe = new Chess();
    try {
      probe.loadPgn(pgn);
    } catch {
      return false;
    }
    const headerFen = probe.getHeaders()['FEN'];
    const verbose = probe.history({ verbose: true });
    const replay = new GameController(headerFen ?? START_FEN);
    for (const m of verbose) {
      if (!replay.move({ from: m.from, to: m.to, ...(m.promotion ? { promotion: m.promotion as PromotionPiece } : {}) })) {
        return false;
      }
    }
    this.chess = replay.chess;
    this.records = replay.records;
    this.startFen = replay.startFen;
    return true;
  }

  save(): SavedGame {
    return { version: 1, fen: this.fen(), pgn: this.pgn(), savedAt: Date.now() };
  }

  /**
   * Restore a saved game. Prefers PGN (keeps history and undo); falls back to FEN if
   * the PGN is unusable or disagrees with the saved position.
   */
  restore(saved: SavedGame): boolean {
    if (saved.pgn.trim() && this.loadPgn(saved.pgn) && this.fen() === saved.fen) return true;
    return this.loadFen(saved.fen);
  }

  // ---------------------------------------------------------------- internals

  private toRecord(m: Move, fenBefore: string): MoveRecord {
    let kind: MoveKind = 'normal';
    let capturedSquare: Square | undefined;
    let rookMove: MoveRecord['rookMove'];
    const rank = m.color === 'w' ? '1' : '8';

    if (m.isKingsideCastle()) {
      kind = 'castle-king';
      rookMove = { from: `h${rank}` as Square, to: `f${rank}` as Square };
    } else if (m.isQueensideCastle()) {
      kind = 'castle-queen';
      rookMove = { from: `a${rank}` as Square, to: `d${rank}` as Square };
    } else if (m.isEnPassant()) {
      kind = 'en-passant';
      capturedSquare = `${m.to[0]}${m.from[1]}` as Square;
    } else if (m.isCapture()) {
      kind = 'capture';
      capturedSquare = m.to;
    }

    return {
      ply: this.records.length + 1,
      san: m.san,
      lan: m.lan,
      color: m.color,
      piece: m.piece,
      from: m.from,
      to: m.to,
      kind,
      ...(m.captured ? { captured: { type: m.captured, color: m.color === 'w' ? 'b' : 'w' } } : {}),
      ...(capturedSquare ? { capturedSquare } : {}),
      ...(m.promotion ? { promotion: m.promotion as PromotionPiece } : {}),
      ...(rookMove ? { rookMove } : {}),
      check: this.chess.inCheck(),
      mate: this.chess.isCheckmate(),
      fenBefore,
      fenAfter: m.after,
    };
  }
}

/** Compare two board maps square by square. */
export function boardsEqual(a: BoardMap, b: BoardMap): boolean {
  for (const sq of ALL_SQUARES) {
    const pa = a[sq];
    const pb = b[sq];
    if (!pa !== !pb) return false;
    if (pa && pb && (pa.type !== pb.type || pa.color !== pb.color)) return false;
  }
  return true;
}

/** Board picture from the placement field of a FEN (no validation beyond shape). */
export function boardFromFen(fen: string): BoardMap {
  const map: BoardMap = {};
  const rows = (fen.split(' ')[0] ?? '').split('/');
  rows.forEach((row, i) => {
    const rank = 8 - i;
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      const sq = `${'abcdefgh'[file]}${rank}` as Square;
      const lower = ch.toLowerCase() as PieceType;
      map[sq] = { type: lower, color: ch === lower ? 'b' : 'w' };
      file++;
    }
  });
  return map;
}
