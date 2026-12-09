import { describe, expect, it } from 'vitest';
import { shake } from './shake';

describe('camera shake', () => {
  it('a light footfall barely moves the camera, a heavy landing jolts it, and it decays', () => {
    const peak = (amount: number) => {
      shake.reset();
      shake.add(amount);
      let m = 0;
      for (let t = 0; t < 0.2; t += 1 / 120) {
        const o = shake.step(1 / 120, t + 1);
        m = Math.max(m, Math.abs(o.x) + Math.abs(o.y));
      }
      return m;
    };
    const light = peak(0.12);
    const heavy = peak(0.6);
    expect(light).toBeLessThan(0.004);
    expect(heavy).toBeGreaterThan(light * 10);
    shake.reset();
    shake.add(1);
    for (let i = 0; i < 120; i++) shake.step(1 / 60, i / 60);
    expect(shake.trauma()).toBe(0);
  });
});
