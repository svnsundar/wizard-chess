/**
 * Hit-stop: for a few dozen milliseconds after a heavy blow lands, the world freezes
 * (rubble, dust and sparks hold still) so the impact reads. The choreography holds its
 * own poses for the same time.
 */
let until = 0;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export const hitStop = {
  trigger(ms: number, at = now()) {
    until = Math.max(until, at + ms);
  },
  active(at = now()): boolean {
    return at < until;
  },
  /** Multiply frame dt by this: 0 during a hit-stop, 1 otherwise. */
  scale(at = now()): number {
    return at < until ? 0 : 1;
  },
  reset() {
    until = 0;
  },
};
