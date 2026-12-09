/**
 * The hall's mood: 0 is the normal warm firelight, 1 is full dread (a deep red cast,
 * as when a king is in check or falls). `hold` is a level that lasts while a condition
 * does (the king stays in check); `flare` is a surge that fades on its own.
 */
export function createMood() {
  let level = 0;
  let surge = 0;
  return {
    flare(amount: number) {
      surge = Math.max(surge, amount);
    },
    /** Advance by dt seconds toward max(hold, surge); returns the current level. */
    step(dt: number, hold: number): number {
      surge *= Math.exp(-dt * 0.9);
      const target = Math.min(1, Math.max(hold, surge));
      // darken quickly, recover slowly
      const rate = target > level ? 3 : 1.1;
      level += (target - level) * (1 - Math.exp(-dt * rate));
      return level;
    },
    get level() {
      return level;
    },
    reset() {
      level = 0;
      surge = 0;
    },
  };
}

export const mood = createMood();
