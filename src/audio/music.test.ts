import { describe, expect, it } from 'vitest';
import { CHOIR_RANGE, PROGRESSIONS, bassNote, midiToHz, musicMoodFor, voiceLead, type MoodInput } from './music';

const base: MoodInput = { screen: 'game', inCheck: false, result: null, ending: 'none', mode: 'ai', humanColor: 'w' };

describe('musicMoodFor', () => {
  it('follows the screen and the board', () => {
    expect(musicMoodFor({ ...base, screen: 'title' })).toBe('title');
    expect(musicMoodFor({ ...base, screen: 'waking' })).toBe('title');
    expect(musicMoodFor(base)).toBe('calm');
    expect(musicMoodFor({ ...base, inCheck: true })).toBe('tension');
  });

  it('holds tension while a checkmate plays out, then a sting for the winner', () => {
    const mate = { kind: 'checkmate', winner: 'w' } as const;
    expect(musicMoodFor({ ...base, result: mate, ending: 'playing' })).toBe('tension');
    expect(musicMoodFor({ ...base, result: mate, ending: 'done' })).toBe('victory');
    expect(musicMoodFor({ ...base, result: mate, ending: 'done', humanColor: 'b' })).toBe('defeat');
    // pass-and-play: someone always won
    expect(musicMoodFor({ ...base, result: { kind: 'checkmate', winner: 'b' }, ending: 'done', mode: 'local' })).toBe('victory');
  });

  it('quiet endings stay quiet', () => {
    expect(musicMoodFor({ ...base, result: { kind: 'resignation', winner: 'b' }, ending: 'playing' })).toBe('hush');
    expect(musicMoodFor({ ...base, result: { kind: 'draw' }, ending: 'done' })).toBe('hush');
  });
});

describe('voiceLead', () => {
  const pc = (m: number) => ((m % 12) + 12) % 12;

  it('voices every chord of every progression in range, with root and third, smoothly', () => {
    for (const [mood, prog] of Object.entries(PROGRESSIONS)) {
      let prev: number[] | null = null;
      // twice round, so the loop back to the first chord is checked too
      for (const chord of [...prog.chords, ...prog.chords]) {
        const v = voiceLead(prev, chord);
        expect(v, mood).toHaveLength(4);
        for (const m of v) {
          expect(m).toBeGreaterThanOrEqual(CHOIR_RANGE[0]);
          expect(m).toBeLessThanOrEqual(CHOIR_RANGE[1]);
          expect(chord.pcs).toContain(pc(m));
        }
        const present = new Set(v.map(pc));
        expect(present.has(chord.pcs[0]!), `${mood} root`).toBe(true);
        expect(present.has(chord.pcs[1]!), `${mood} third`).toBe(true);
        // never crossing
        expect([...v].sort((a, b) => a - b)).toEqual(v);
        if (prev) {
          // no voice leaps more than a fifth
          v.forEach((m, i) => expect(Math.abs(m - prev![i]!)).toBeLessThanOrEqual(7));
        }
        prev = v;
      }
    }
  });

  it('keeps common tones where it can', () => {
    const dm = voiceLead(null, { pcs: [2, 5, 9], len: 1 });
    const bb = voiceLead(dm, { pcs: [10, 2, 5], len: 1 });
    // D minor to B-flat major shares D and F: only the A should move (down to B-flat... or up)
    const moved = dm.filter((m, i) => m !== bb[i]).length;
    expect(moved).toBeLessThanOrEqual(2);
  });
});

describe('pitch helpers', () => {
  it('converts MIDI to Hz', () => {
    expect(midiToHz(69)).toBeCloseTo(440);
    expect(midiToHz(50)).toBeCloseTo(146.83, 1);
  });

  it('puts the bass in the octave from D2', () => {
    expect(bassNote({ pcs: [2, 5, 9], len: 1 })).toBe(38);
    expect(bassNote({ pcs: [0, 4, 7], len: 1 })).toBe(48);
    expect(bassNote({ pcs: [1, 4, 8], len: 1 })).toBe(49);
  });
});
