/**
 * Camera shake with a "trauma" model: impacts add trauma, which decays over time; the
 * visible shake grows with trauma squared, so light footfalls give a micro-shake and
 * a rook's stomp or a knight's landing gives a real jolt. Also drives a small "tremor"
 * that makes pieces on the board quiver.
 */
let trauma = 0;
let tremor = 0;

export const shake = {
  add(amount: number) {
    trauma = Math.min(1, trauma + amount);
  },
  /** Make the board tremble (rook stomps). */
  tremble(amount: number) {
    tremor = Math.min(1, tremor + amount);
  },
  /** Advance by dt seconds; returns the camera offset to apply this frame. */
  step(dt: number, time: number): { x: number; y: number; z: number; roll: number } {
    trauma = Math.max(0, trauma - dt * 1.6);
    tremor = Math.max(0, tremor - dt * 2.2);
    const s = trauma * trauma;
    const n = (f: number, p: number) => Math.sin(time * f + p) * 0.6 + Math.sin(time * f * 2.13 + p * 1.7) * 0.4;
    return { x: s * 0.09 * n(41, 0), y: s * 0.07 * n(37, 3.1), z: s * 0.05 * n(29, 5.3), roll: s * 0.012 * n(23, 1.3) };
  },
  /** Current board tremor 0..1, for pieces to quiver. */
  tremor: () => tremor,
  trauma: () => trauma,
  reset() {
    trauma = 0;
    tremor = 0;
  },
};
