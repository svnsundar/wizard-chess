import { describe, expect, it } from 'vitest';
import { brownNoise, crackle, hallImpulse, panFor, sliderGain, whiteNoise } from './dsp';

const rms = (a: Float32Array, from = 0, to = a.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i]! ** 2;
  return Math.sqrt(s / (to - from));
};

describe('audio DSP', () => {
  it('noise stays in range', () => {
    for (const n of [whiteNoise(4096), brownNoise(4096)]) {
      expect(n.every((v) => v >= -1 && v <= 1)).toBe(true);
    }
  });
  it('brown noise is much smoother (lower frequency) than white noise', () => {
    const diff = (a: Float32Array) => rms(a.map((v, i) => (i ? v - a[i - 1]! : 0)));
    expect(diff(brownNoise(8000)) / rms(brownNoise(8000))).toBeLessThan(diff(whiteNoise(8000)) / rms(whiteNoise(8000)) / 5);
  });
  it('the hall impulse decays over time, is stereo and decorrelated, with a pre-delay', () => {
    const sr = 8000;
    const [l, r] = hallImpulse(sr, 2, 3);
    expect(l.length).toBe(16000);
    expect(rms(l, 0, Math.floor(sr * 0.02))).toBe(0); // pre-delay
    expect(rms(l, 400, 2000)).toBeGreaterThan(rms(l, 12000, 16000) * 10);
    let same = 0;
    for (let i = 400; i < 4000; i++) if (l[i] === r[i]) same++;
    expect(same).toBeLessThan(10);
  });
  it('crackle is mostly quiet with sharp pops', () => {
    const c = crackle(8000, 2);
    const peak = Math.max(...c.map(Math.abs));
    expect(peak).toBeGreaterThan(0.1);
    expect(rms(c)).toBeLessThan(peak / 4);
  });
  it('volume sliders feel even and stereo stays on stage', () => {
    expect(sliderGain(0)).toBe(0);
    expect(sliderGain(1)).toBe(1);
    expect(sliderGain(0.5)).toBe(0.25);
    expect(sliderGain(2)).toBe(1);
    expect(panFor(-100)).toBe(-0.7);
    expect(panFor(0)).toBe(0);
  });
});
