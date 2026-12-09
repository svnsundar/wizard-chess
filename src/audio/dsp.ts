/** Pure sample generators (no AudioContext), so they can be tested in Node. */

export function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function whiteNoise(n: number, rand = Math.random): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rand() * 2 - 1;
  return out;
}

/** Brown (red) noise: integrated white noise, deep rumbling. Normalised to ±1. */
export function brownNoise(n: number, rand = Math.random): Float32Array {
  const out = new Float32Array(n);
  let last = 0;
  let peak = 1e-6;
  for (let i = 0; i < n; i++) {
    last = (last + 0.02 * (rand() * 2 - 1)) / 1.02;
    out[i] = last;
    peak = Math.max(peak, Math.abs(last));
  }
  for (let i = 0; i < n; i++) out[i] = out[i]! / peak;
  return out;
}

/**
 * A large stone hall's impulse response: decorrelated stereo noise with an exponential
 * decay, a short pre-delay, and high frequencies dying faster than lows (a one-pole
 * low-pass whose cutoff falls over time).
 */
export function hallImpulse(sampleRate: number, seconds = 3.2, decay = 3.0, seed = 1): [Float32Array, Float32Array] {
  const n = Math.floor(sampleRate * seconds);
  const pre = Math.floor(sampleRate * 0.025);
  const chans: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
  chans.forEach((ch, c) => {
    const r = rng(seed * 7 + c * 13);
    let lp = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / (n - pre);
      const env = Math.pow(1 - t, decay);
      const alpha = 0.6 - 0.55 * t; // brighter early, darker tail
      lp += alpha * (r() * 2 - 1 - lp);
      ch[i] = lp * env;
    }
  });
  return chans;
}

/**
 * Fire crackle: sparse pops of varying size over a faint hiss, `seconds` long so it
 * can loop.
 */
export function crackle(sampleRate: number, seconds = 4, seed = 3): Float32Array {
  const n = Math.floor(sampleRate * seconds);
  const out = new Float32Array(n);
  const r = rng(seed);
  for (let i = 0; i < n; i++) out[i] = (r() * 2 - 1) * 0.015;
  let i = 0;
  while (i < n) {
    i += Math.floor(sampleRate * (0.01 + r() * 0.18));
    const len = Math.floor(sampleRate * (0.002 + r() * 0.012));
    const amp = 0.15 + r() * 0.85 * (r() < 0.15 ? 1 : 0.4);
    for (let k = 0; k < len && i + k < n; k++) out[i + k] = out[i + k]! + (r() * 2 - 1) * amp * Math.pow(1 - k / len, 3);
  }
  return out;
}

/** Perceptual volume curve for a 0..1 slider. */
export const sliderGain = (v: number) => Math.max(0, Math.min(1, v)) ** 2;

/** Stereo position for a board x coordinate (−5..5 → −0.7..0.7). */
export const panFor = (x: number) => Math.max(-0.7, Math.min(0.7, x / 7));
