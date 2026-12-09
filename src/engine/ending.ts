import { Chess } from 'chess.js';
import { boardFromFen } from './GameController';
import { ALL_SQUARES, opposite, type Color, type GameResult, type MoveRecord, type Square } from './types';

/**
 * Everything the animation layer needs to stage the end of a game, derived from the
 * rules engine so the director never has to reason about chess.
 */
export interface Ending {
  result: GameResult;
  /** Where each king stands on the final board. */
  kings: Partial<Record<Color, Square>>;
  /** Kings that fall (checkmate) or lay down their swords (resignation: the loser's; draw: both). */
  losers: Color[];
  /** Checkmate only: the piece that delivers the finishing strike (a checking piece). */
  attacker: Square | null;
}

export function describeEnding(result: GameResult, fen: string, lastMove?: MoveRecord | null): Ending {
  const board = boardFromFen(fen);
  const kings: Ending['kings'] = {};
  for (const sq of ALL_SQUARES) {
    const p = board[sq];
    if (p?.type === 'k') kings[p.color] = sq;
  }
  const losers: Color[] =
    result.kind === 'draw' ? ['w', 'b'] : [opposite(result.winner)];
  let attacker: Square | null = null;
  if (result.kind === 'checkmate') {
    const king = kings[opposite(result.winner)];
    if (king) {
      let checkers: Square[] = [];
      try {
        checkers = new Chess(fen).attackers(king, result.winner);
      } catch {
        checkers = [];
      }
      // the piece that just moved strikes if it gives check itself (not a discovered check)
      attacker = lastMove && checkers.includes(lastMove.to) ? lastMove.to : (checkers[0] ?? null);
    }
  }
  return { result, kings, losers, attacker };
}
