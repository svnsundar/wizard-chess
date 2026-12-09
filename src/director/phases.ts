import type { MoveRecord } from '../engine/types';

/**
 * The phases a move passes through, in order. Capture-only phases are skipped for
 * quiet moves; exactly one of `shatter` / `knockback` runs for a capture; `promote`
 * runs only for a promotion and `check` only when the move gives check (not mate:
 * mate is followed by its own ending sequence).
 */
export const PHASES = [
  'select',
  'anticipate',
  'turn',
  'travel',
  'brace',
  'strike',
  'impact',
  'shatter',
  'knockback',
  'claim',
  'promote',
  'settle',
  'check',
] as const;

export type Phase = (typeof PHASES)[number];

export type CaptureOutcome = 'shatter' | 'knockback';

/** Which blow suits which outcome. Heavy, crushing attackers shatter; sweeping ones knock back. */
export function captureOutcome(m: MoveRecord, rand: () => number = Math.random): CaptureOutcome {
  switch (m.piece) {
    case 'r': // tower crush
    case 'b': // crozier slam
      return 'shatter';
    case 'q': // spinning slash
      return 'knockback';
    case 'n':
    case 'k':
      return rand() < 0.5 ? 'shatter' : 'knockback';
    default:
      return m.kind === 'en-passant' ? 'knockback' : rand() < 0.65 ? 'shatter' : 'knockback';
  }
}

export function phasesFor(m: MoveRecord, outcome: CaptureOutcome): Phase[] {
  const isCapture = !!m.capturedSquare;
  return PHASES.filter((p) => {
    if (p === 'brace' || p === 'strike' || p === 'impact') return isCapture;
    if (p === 'shatter') return isCapture && outcome === 'shatter';
    if (p === 'knockback') return isCapture && outcome === 'knockback';
    if (p === 'promote') return !!m.promotion;
    if (p === 'check') return m.check && !m.mate;
    return true;
  });
}

/**
 * Phases of a game's ending, played as its own director command after the last move.
 * Checkmate: the checking piece delivers a finishing strike, the king's crown cracks
 * and it crumbles to its knees and breaks apart, then the camera orbits. Resignation
 * and draws: the king (both kings for a draw) quietly lays down its sword.
 */
export const ENDING_PHASES = ['finisher', 'downfall', 'aftermath', 'yield'] as const;
export type EndingPhase = (typeof ENDING_PHASES)[number];

export function endingPhasesFor(kind: 'checkmate' | 'resignation' | 'draw'): EndingPhase[] {
  return kind === 'checkmate' ? ['finisher', 'downfall', 'aftermath'] : ['yield'];
}
