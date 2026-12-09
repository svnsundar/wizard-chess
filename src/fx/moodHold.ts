/** How ominous the hall should stay right now: a king in check, or a game lost. */
export function moodHoldFor(s: { inCheck: boolean; result: { kind: string } | null; ending: string }): number {
  if (s.result && s.ending !== 'none') return s.result.kind === 'checkmate' ? 0.75 : 0.15;
  return s.inCheck ? 0.45 : 0;
}
