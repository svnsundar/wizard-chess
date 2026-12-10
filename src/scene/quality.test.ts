import { describe, expect, it } from 'vitest';
import { QUALITY, QUALITY_ORDER, fpsBounds, guessQuality, stepQuality } from './quality';

describe('quality presets', () => {
  it('cost rises monotonically from low to ultra', () => {
    const cost = (q: (typeof QUALITY_ORDER)[number]) => {
      const p = QUALITY[q];
      return p.fireLights + p.particles * 4 + Number(p.post.enabled) * 3 + Number(p.post.ao) * 3 + Number(p.post.dof) * 2 + p.dpr[1];
    };
    for (let i = 1; i < QUALITY_ORDER.length; i++) {
      expect(cost(QUALITY_ORDER[i]!)).toBeGreaterThan(cost(QUALITY_ORDER[i - 1]!));
    }
  });
  it('steps within bounds', () => {
    expect(stepQuality('low', -1)).toBe('low');
    expect(stepQuality('high', -1)).toBe('medium');
    expect(stepQuality('ultra', 1)).toBe('ultra');
  });
  it('guesses conservatively for weak GPUs', () => {
    expect(guessQuality('ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 vs_5_0 ps_5_0)')).toBe('medium');
    expect(guessQuality('Google SwiftShader')).toBe('low');
    expect(guessQuality('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)')).toBe('high');
    expect(guessQuality(null)).toBe('high');
  });
});

describe('frame rate target', () => {
  it('keeps the original 38–75 band at 60 fps and scales down for 30 and 15', () => {
    expect(fpsBounds(60)).toEqual([37.8, 75]);
    expect(fpsBounds(30)).toEqual([18.9, 37.5]);
    expect(fpsBounds(15)).toEqual([9.5, 18.8]);
  });
});
