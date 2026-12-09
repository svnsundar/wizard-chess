import type { MoveRecord } from '../engine/types';

/**
 * The phases a move passes through, in order. Capture-only phases are skipped for
 * quiet moves; exactly one of `shatter` / `knockback` runs for a capture.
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
  'settle',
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
    return true;
  });
}
