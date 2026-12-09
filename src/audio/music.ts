/**
 * The score, as pure data and functions (no AudioContext), so it can be tested in Node.
 *
 * The music is generative: slow choir pads in D minor over a cavern drone, with a chord
 * progression for each mood of the game. `musicMoodFor` picks the mood from the game
 * and scene state; `voiceLead` moves the four choir voices to each new chord by the
 * smallest steps, the way a real choir would sing it.
 */

export type MusicMood =
  /** Title screen: sparse, hushed, the statues asleep. */
  | 'title'
  /** Normal play: slow, dark choir pads. */
  | 'calm'
  /** A king in check, or a checkmate playing out: low, dissonant, a heartbeat pulse. */
  | 'tension'
  /** A quiet ending (resignation, draw) or just before a sting: drone only. */
  | 'hush'
  /** The person won (or anyone won, in pass-and-play): a rising major cadence, once. */
  | 'victory'
  /** The person lost to the computer: a dark, falling cadence, once. */
  | 'defeat';

export interface MoodInput {
  screen: 'title' | 'waking' | 'game';
  inCheck: boolean;
  result: { kind: 'checkmate' | 'resignation'; winner: 'w' | 'b' } | { kind: 'draw' } | null;
  ending: 'none' | 'playing' | 'done';
  mode: 'ai' | 'local' | 'online';
  humanColor: 'w' | 'b';
}

export function musicMoodFor(s: MoodInput): MusicMood {
  if (s.screen !== 'game') return 'title';
  if (s.result) {
    if (s.ending !== 'done') return s.result.kind === 'checkmate' ? 'tension' : 'hush';
    if (s.result.kind === 'draw') return 'hush';
    if (s.mode === 'local') return 'victory';
    return s.result.winner === s.humanColor ? 'victory' : 'defeat';
  }
  return s.inCheck ? 'tension' : 'calm';
}

/** A chord: pitch classes (0 = C), the first is the root. */
export interface Chord {
  pcs: number[];
  /** Seconds this chord lasts before the next one begins. */
  len: number;
}

export interface Progression {
  chords: Chord[];
  /** Play once, then continue with another mood's progression. */
  then?: MusicMood;
  /** Choir loudness (0..1) and attack time. */
  level: number;
  attack: number;
  /** Drone loudness (0..1). */
  drone: number;
  /** Chance per chord of a distant bell. */
  bell: number;
  /** Heartbeat pulse (seconds between beats), or 0. */
  pulse: number;
  /** No choir at all, only the drone. */
  choir: boolean;
}

const D = 2,
  E = 4,
  F = 5,
  G = 7,
  A = 9,
  Bb = 10,
  C = 0,
  Eb = 3,
  Fs = 6,
  B = 11,
  Cs = 1;

const ch = (len: number, ...pcs: number[]): Chord => ({ pcs, len });

export const PROGRESSIONS: Record<MusicMood, Progression> = {
  title: {
    chords: [ch(11, D, F, A), ch(11, Bb, D, F, A), ch(11, G, Bb, D), ch(11, D, F, A, E)],
    level: 0.6,
    attack: 4,
    drone: 0.8,
    bell: 0.3,
    pulse: 0,
    choir: true,
  },
  calm: {
    chords: [
      ch(8, D, F, A),
      ch(8, Bb, D, F),
      ch(8, F, A, C),
      ch(8, C, E, G),
      ch(8, D, F, A),
      ch(8, G, Bb, D),
      ch(8, Bb, D, F, A),
      ch(8, A, Cs, E),
    ],
    level: 0.75,
    attack: 3,
    drone: 0.7,
    bell: 0.25,
    pulse: 0,
    choir: true,
  },
  tension: {
    chords: [ch(5, D, F, A), ch(5, Eb, G, Bb), ch(5, C, Eb, G), ch(5, D, F, Bb), ch(5, Eb, G, Bb, D), ch(5, D, F, A)],
    level: 0.85,
    attack: 1.6,
    drone: 1,
    bell: 0,
    pulse: 1.6,
    choir: true,
  },
  hush: {
    chords: [ch(10, D, A)],
    level: 0,
    attack: 3,
    drone: 0.55,
    bell: 0,
    pulse: 0,
    choir: false,
  },
  victory: {
    chords: [ch(4, G, B, D), ch(4, A, Cs, E), ch(9, D, Fs, A)],
    then: 'title',
    level: 1,
    attack: 1.2,
    drone: 0.6,
    bell: 1,
    pulse: 0,
    choir: true,
  },
  defeat: {
    chords: [ch(4.5, Bb, D, F), ch(4.5, G, Bb, D), ch(9, D, F, A)],
    then: 'hush',
    level: 0.8,
    attack: 1.8,
    drone: 1,
    bell: 0,
    pulse: 0,
    choir: true,
  },
};

/** Choir range (MIDI): D3 to E4ish, a low, dark men's and women's chorus. */
export const CHOIR_RANGE: [number, number] = [50, 70];

export const midiToHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** The root's MIDI note in the bass octave (D2 = 38 .. C#3 = 49). */
export const bassNote = (chord: Chord) => 38 + ((chord.pcs[0]! - D + 12) % 12);

const pc = (m: number) => ((m % 12) + 12) % 12;

/** Every note in [lo, hi] whose pitch class is in `pcs`. */
function candidates(pcs: number[], [lo, hi]: [number, number]): number[] {
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) if (pcs.includes(pc(m))) out.push(m);
  return out;
}

/**
 * Move `prev` (one MIDI note per voice) onto `chord` by the smallest total motion,
 * keeping every voice in range, covering the root and third (and the rest of the
 * chord's notes where there are enough voices), and keeping voices from crossing.
 * With no previous chord, a close voicing above the bottom of the range is used.
 */
export function voiceLead(prev: number[] | null, chord: Chord, voices = 4, range: [number, number] = CHOIR_RANGE): number[] {
  const cands = candidates(chord.pcs, range);
  if (cands.length === 0) return [];
  if (!prev || prev.length !== voices) {
    const start = cands.findIndex((m) => pc(m) === chord.pcs[0]);
    return Array.from({ length: voices }, (_, i) => cands[Math.min(cands.length - 1, Math.max(0, start) + i)]!);
  }
  // the notes that must be present: root and third first, then the rest
  const required = chord.pcs.slice(0, Math.min(voices, chord.pcs.length));
  let best: number[] | null = null;
  let bestCost = Infinity;
  // small search: each voice tries the candidates within an octave of where it was
  const options = prev.map((p) => cands.filter((m) => Math.abs(m - p) <= 7));
  const pick: number[] = [];
  const walk = (i: number) => {
    if (i === voices) {
      const present = new Set(pick.map(pc));
      if (!required.every((r) => present.has(r))) return;
      let cost = 0;
      for (let v = 0; v < voices; v++) cost += Math.abs(pick[v]! - prev[v]!);
      // prefer not to stack two voices on the same note
      cost += (voices - new Set(pick).size) * 3;
      if (cost < bestCost) {
        bestCost = cost;
        best = [...pick];
      }
      return;
    }
    for (const m of options[i]!.length ? options[i]! : cands) {
      if (i > 0 && m < pick[i - 1]!) continue; // no crossing
      pick.push(m);
      walk(i + 1);
      pick.pop();
    }
  };
  walk(0);
  return best ?? voiceLead(null, chord, voices, range);
}

/** Formant centres and gains for the choir's vowels (Hz, linear gain). */
export const VOWELS = {
  ah: [
    [700, 1],
    [1220, 0.5],
    [2600, 0.18],
  ],
  oh: [
    [450, 1],
    [800, 0.45],
    [2830, 0.1],
  ],
  oo: [
    [325, 1],
    [700, 0.3],
    [2530, 0.06],
  ],
} as const satisfies Record<string, readonly (readonly [number, number])[]>;

export type Vowel = keyof typeof VOWELS;
