import { describe, expect, it } from 'vitest';
import { describeEnding } from './ending';
import { GameController } from './GameController';

describe('describeEnding', () => {
  it("scholar's mate: the queen that mated strikes the black king", () => {
    const g = new GameController();
    let last = null;
    for (const san of ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']) last = g.moveNotation(san);
    const e = describeEnding({ kind: 'checkmate', winner: 'w' }, g.fen(), last);
    expect(e.attacker).toBe('f7');
    expect(e.losers).toEqual(['b']);
    expect(e.kings).toEqual({ w: 'e1', b: 'e8' });
  });

  it('a discovered mate picks the checking piece, not the one that moved', () => {
    // the knight on b8 steps away and uncovers the rook on a8 along the back rank
    const g = new GameController('RN5k/6pp/8/8/8/8/8/7K w - - 0 1');
    const last = g.moveNotation('Nd7#');
    expect(last).not.toBeNull();
    const status = g.status();
    expect(status.checkmate).toBe(true);
    const e = describeEnding({ kind: 'checkmate', winner: 'w' }, g.fen(), last);
    expect(e.attacker).toBe('a8');
  });

  it('resignation: only the loser yields; a draw: both kings', () => {
    const fen = new GameController().fen();
    expect(describeEnding({ kind: 'resignation', winner: 'b' }, fen).losers).toEqual(['w']);
    expect(describeEnding({ kind: 'resignation', winner: 'b' }, fen).attacker).toBeNull();
    expect(describeEnding({ kind: 'draw', reason: 'agreement' }, fen).losers).toEqual(['w', 'b']);
  });
});
