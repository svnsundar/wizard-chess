import { describe, expect, it } from 'vitest';
import { GameController, START_FEN, boardsEqual } from './GameController';
import type { PromotionPiece, Square } from './types';

const play = (g: GameController, ...moves: string[]) => {
  for (const m of moves) {
    const r = g.moveNotation(m);
    if (!r) throw new Error(`illegal move in test setup: ${m} at ${g.fen()}`);
  }
};

describe('GameController: basics', () => {
  it('starts from the standard position with 20 legal moves', () => {
    const g = new GameController();
    expect(g.fen()).toBe(START_FEN);
    expect(g.turn()).toBe('w');
    expect(g.legalMoves()).toHaveLength(20);
    expect(g.pieceCount()).toEqual({ w: 16, b: 16 });
  });

  it('rejects illegal moves without changing state', () => {
    const g = new GameController();
    expect(g.move({ from: 'e2', to: 'e5' })).toBeNull();
    expect(g.move({ from: 'e7', to: 'e5' })).toBeNull(); // wrong side to move
    expect(g.move({ from: 'a3' as Square, to: 'a4' })).toBeNull(); // empty square
    expect(g.fen()).toBe(START_FEN);
    expect(g.history()).toHaveLength(0);
  });

  it('records SAN, LAN, ply and FEN before/after', () => {
    const g = new GameController();
    const r = g.move({ from: 'g1', to: 'f3' })!;
    expect(r).toMatchObject({ ply: 1, san: 'Nf3', lan: 'g1f3', color: 'w', piece: 'n', kind: 'normal' });
    expect(r.fenBefore).toBe(START_FEN);
    expect(r.fenAfter).toBe(g.fen());
  });

  it('lists legal targets for a square', () => {
    const g = new GameController();
    expect(g.legalTargets('b1').sort()).toEqual(['a3', 'c3']);
    expect(g.legalTargets('e1')).toEqual([]);
  });

  it('reports captures with the captured piece and square', () => {
    const g = new GameController();
    play(g, 'e4', 'd5');
    const r = g.moveNotation('exd5')!;
    expect(r.kind).toBe('capture');
    expect(r.captured).toEqual({ type: 'p', color: 'b' });
    expect(r.capturedSquare).toBe('d5');
    expect(g.captured()).toEqual({ w: [], b: ['p'] });
    expect(g.pieceCount()).toEqual({ w: 16, b: 15 });
  });
});

describe('GameController: castling', () => {
  const castleReady = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';

  it('white castles kingside', () => {
    const g = new GameController(castleReady);
    const r = g.move({ from: 'e1', to: 'g1' })!;
    expect(r.kind).toBe('castle-king');
    expect(r.san).toBe('O-O');
    expect(r.rookMove).toEqual({ from: 'h1', to: 'f1' });
    expect(g.pieceAt('g1')).toEqual({ type: 'k', color: 'w' });
    expect(g.pieceAt('f1')).toEqual({ type: 'r', color: 'w' });
    expect(g.pieceAt('h1')).toBeUndefined();
  });

  it('white castles queenside', () => {
    const g = new GameController(castleReady);
    const r = g.move({ from: 'e1', to: 'c1' })!;
    expect(r.kind).toBe('castle-queen');
    expect(r.san).toBe('O-O-O');
    expect(r.rookMove).toEqual({ from: 'a1', to: 'd1' });
    expect(g.pieceAt('c1')?.type).toBe('k');
    expect(g.pieceAt('d1')?.type).toBe('r');
    expect(g.pieceAt('a1')).toBeUndefined();
  });

  it('black castles kingside and queenside', () => {
    const k = new GameController(castleReady.replace(' w ', ' b '));
    expect(k.move({ from: 'e8', to: 'g8' })?.rookMove).toEqual({ from: 'h8', to: 'f8' });
    expect(k.pieceAt('f8')).toEqual({ type: 'r', color: 'b' });

    const q = new GameController(castleReady.replace(' w ', ' b '));
    expect(q.move({ from: 'e8', to: 'c8' })?.rookMove).toEqual({ from: 'a8', to: 'd8' });
    expect(q.pieceAt('d8')).toEqual({ type: 'r', color: 'b' });
  });

  it('forbids castling through check, out of check, or after the king moved', () => {
    // Black rook on f8 covers f1: no kingside castling through check.
    const through = new GameController('4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1');
    expect(through.move({ from: 'e1', to: 'g1' })).toBeNull();
    expect(through.move({ from: 'e1', to: 'c1' })).not.toBeNull();

    const inCheck = new GameController('4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1');
    expect(inCheck.status().inCheck).toBe(true);
    expect(inCheck.move({ from: 'e1', to: 'g1' })).toBeNull();

    const moved = new GameController(castleReady);
    play(moved, 'Kf1', 'a6', 'Ke1', 'a5');
    expect(moved.move({ from: 'e1', to: 'g1' })).toBeNull();
  });

  it('undoes castling, restoring king, rook and rights', () => {
    const g = new GameController(castleReady);
    g.move({ from: 'e1', to: 'g1' });
    g.undo();
    expect(g.fen()).toBe(castleReady);
  });
});

describe('GameController: en passant', () => {
  it('captures en passant and reports the captured square', () => {
    const g = new GameController();
    play(g, 'e4', 'a6', 'e5', 'd5');
    const r = g.move({ from: 'e5', to: 'd6' })!;
    expect(r.kind).toBe('en-passant');
    expect(r.captured).toEqual({ type: 'p', color: 'b' });
    expect(r.capturedSquare).toBe('d5');
    expect(g.pieceAt('d5')).toBeUndefined();
    expect(g.pieceAt('d6')).toEqual({ type: 'p', color: 'w' });
  });

  it('black captures en passant', () => {
    const g = new GameController();
    play(g, 'a3', 'd5', 'a4', 'd4', 'e4');
    const r = g.move({ from: 'd4', to: 'e3' })!;
    expect(r.kind).toBe('en-passant');
    expect(r.capturedSquare).toBe('e4');
    expect(g.pieceAt('e4')).toBeUndefined();
  });

  it('en passant expires after one move', () => {
    const g = new GameController();
    play(g, 'e4', 'a6', 'e5', 'd5', 'h3', 'h6');
    expect(g.move({ from: 'e5', to: 'd6' })).toBeNull();
  });

  it('undo restores the captured pawn', () => {
    const g = new GameController();
    play(g, 'e4', 'a6', 'e5', 'd5');
    const before = g.fen();
    g.move({ from: 'e5', to: 'd6' });
    g.undo();
    expect(g.fen()).toBe(before);
    expect(g.pieceAt('d5')).toEqual({ type: 'p', color: 'b' });
  });
});

describe('GameController: promotion', () => {
  const promoFen = '4k3/P7/8/8/8/8/7p/4K3 w - - 0 1';
  const pieces: PromotionPiece[] = ['q', 'r', 'b', 'n'];

  it.each(pieces)('white promotes to %s', (piece) => {
    const g = new GameController(promoFen);
    expect(g.needsPromotion('a7', 'a8')).toBe(true);
    const r = g.move({ from: 'a7', to: 'a8', promotion: piece })!;
    expect(r.promotion).toBe(piece);
    expect(g.pieceAt('a8')).toEqual({ type: piece, color: 'w' });
    expect(g.pieceAt('a7')).toBeUndefined();
  });

  it.each(pieces)('black promotes to %s', (piece) => {
    const g = new GameController(promoFen.replace(' w ', ' b '));
    const r = g.move({ from: 'h2', to: 'h1', promotion: piece })!;
    expect(r.promotion).toBe(piece);
    expect(g.pieceAt('h1')).toEqual({ type: piece, color: 'b' });
  });

  it('promotes with capture', () => {
    const g = new GameController('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const r = g.move({ from: 'a7', to: 'b8', promotion: 'n' })!;
    expect(r.kind).toBe('capture');
    expect(r.captured).toEqual({ type: 'r', color: 'b' });
    expect(g.pieceAt('b8')).toEqual({ type: 'n', color: 'w' });
  });

  it('defaults to a queen when no piece is chosen', () => {
    const g = new GameController(promoFen);
    expect(g.move({ from: 'a7', to: 'a8' })?.promotion).toBe('q');
  });

  it('does not need promotion for ordinary pawn moves', () => {
    expect(new GameController().needsPromotion('e2', 'e4')).toBe(false);
  });

  it('undo turns the piece back into a pawn', () => {
    const g = new GameController(promoFen);
    g.move({ from: 'a7', to: 'a8', promotion: 'n' });
    g.undo();
    expect(g.fen()).toBe(promoFen);
  });
});

describe('GameController: check, checkmate, stalemate, draws', () => {
  it('detects check', () => {
    const g = new GameController();
    play(g, 'e4', 'f5');
    const r = g.moveNotation('Qh5+')!;
    expect(r.check).toBe(true);
    expect(r.mate).toBe(false);
    const s = g.status();
    expect(s.inCheck).toBe(true);
    expect(s.gameOver).toBe(false);
    // Only moves that resolve the check are legal.
    expect(g.legalMoves().map((m) => m.to).sort()).toEqual(['g6']);
  });

  it("detects fool's mate (black wins)", () => {
    const g = new GameController();
    play(g, 'f3', 'e5', 'g4');
    const r = g.moveNotation('Qh4#')!;
    expect(r.mate).toBe(true);
    const s = g.status();
    expect(s).toMatchObject({ checkmate: true, gameOver: true, winner: 'b', draw: false });
    expect(g.legalMoves()).toHaveLength(0);
  });

  it("detects scholar's mate (white wins)", () => {
    const g = new GameController();
    play(g, 'e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#');
    expect(g.status()).toMatchObject({ checkmate: true, winner: 'w' });
  });

  it('detects stalemate as a draw, not a loss', () => {
    const g = new GameController('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    const s = g.status();
    expect(s).toMatchObject({
      stalemate: true,
      checkmate: false,
      inCheck: false,
      draw: true,
      drawReason: 'stalemate',
      gameOver: true,
      winner: null,
    });
  });

  it('reaches stalemate through play', () => {
    const g = new GameController('7k/8/5Q2/6K1/8/8/8/8 w - - 0 1');
    play(g, 'Qf7');
    expect(g.status().stalemate).toBe(true);
  });

  it('detects insufficient material', () => {
    const g = new GameController('8/8/8/4k3/8/8/8/4KB2 w - - 0 1');
    expect(g.status()).toMatchObject({ draw: true, drawReason: 'insufficient-material' });
  });

  it('detects threefold repetition', () => {
    const g = new GameController();
    play(g, 'Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8');
    expect(g.status()).toMatchObject({ draw: true, drawReason: 'threefold-repetition' });
  });

  it('detects the fifty-move rule', () => {
    const g = new GameController('8/8/8/4k3/8/8/R7/4K3 w - - 99 80');
    play(g, 'Ra3');
    expect(g.status()).toMatchObject({ draw: true, drawReason: 'fifty-move-rule' });
  });
});

describe('GameController: undo', () => {
  it('undoes moves one ply at a time back to the start', () => {
    const g = new GameController();
    const fens = [g.fen()];
    for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']) {
      play(g, m);
      fens.push(g.fen());
    }
    for (let i = fens.length - 1; i > 0; i--) {
      expect(g.fen()).toBe(fens[i]);
      expect(g.undo()).not.toBeNull();
    }
    expect(g.fen()).toBe(START_FEN);
    expect(g.undo()).toBeNull();
  });

  it('undo after checkmate resumes play', () => {
    const g = new GameController();
    play(g, 'f3', 'e5', 'g4', 'Qh4#');
    g.undo();
    expect(g.status().gameOver).toBe(false);
    expect(g.turn()).toBe('b');
  });

  it('undo restores captured pieces', () => {
    const g = new GameController();
    play(g, 'e4', 'd5', 'exd5');
    g.undo();
    expect(g.pieceAt('d5')).toEqual({ type: 'p', color: 'b' });
    expect(g.captured()).toEqual({ w: [], b: [] });
  });
});

describe('GameController: FEN / PGN save and restore', () => {
  it('loads a FEN and rejects an invalid one without side effects', () => {
    const g = new GameController();
    play(g, 'e4');
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    expect(g.loadFen(fen)).toBe(true);
    expect(g.fen()).toBe(fen);
    expect(g.history()).toHaveLength(0);
    expect(g.loadFen('not a fen')).toBe(false);
    expect(g.loadFen('8/8/8/8/8/8/8/8 w - - 0 1')).toBe(false); // no kings
    expect(g.fen()).toBe(fen);
  });

  it('throws when constructed from an invalid FEN', () => {
    expect(() => new GameController('garbage')).toThrow();
  });

  it('round-trips a game through save()/restore() keeping history and undo', () => {
    const a = new GameController();
    play(a, 'e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'O-O');
    const saved = a.save();
    expect(saved.version).toBe(1);

    const b = new GameController();
    expect(b.restore(saved)).toBe(true);
    expect(b.fen()).toBe(a.fen());
    expect(b.history().map((r) => r.san)).toEqual(a.history().map((r) => r.san));
    expect(b.captured()).toEqual(a.captured());
    expect(boardsEqual(b.board(), a.board())).toBe(true);
    b.undo();
    a.undo();
    expect(b.fen()).toBe(a.fen());
  });

  it('round-trips a game that started from a custom FEN', () => {
    const start = '4k3/P7/8/8/8/8/7p/4K3 w - - 0 1';
    const a = new GameController(start);
    play(a, 'a8=N', 'h1=Q+');
    const b = new GameController();
    expect(b.restore(a.save())).toBe(true);
    expect(b.fen()).toBe(a.fen());
    expect(b.initialFen()).toBe(start);
    expect(b.history()).toHaveLength(2);
  });

  it('falls back to FEN when the PGN is corrupt', () => {
    const a = new GameController();
    play(a, 'd4', 'd5');
    const saved = { ...a.save(), pgn: '1. e4 e5 2. Kxe8' };
    const b = new GameController();
    expect(b.restore(saved)).toBe(true);
    expect(b.fen()).toBe(a.fen());
  });

  it('loads a PGN with en passant, castling and promotion', () => {
    const a = new GameController();
    play(a, 'e4', 'd5', 'e5', 'f5', 'exf6', 'Nh6', 'fxg7', 'e6', 'gxh8=Q', 'Qh4', 'Nf3', 'Bd7', 'Be2', 'Nc6', 'O-O', 'O-O-O');
    const b = new GameController();
    expect(b.loadPgn(a.pgn())).toBe(true);
    expect(b.fen()).toBe(a.fen());
    const kinds = b.history().map((r) => r.kind);
    expect(kinds).toContain('en-passant');
    expect(kinds).toContain('castle-king');
    expect(kinds).toContain('castle-queen');
    expect(b.history().some((r) => r.promotion === 'q')).toBe(true);
  });
});
