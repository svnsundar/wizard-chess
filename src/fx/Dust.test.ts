import { describe, expect, it } from 'vitest';
import { createDustPool } from './Dust';

describe('dust pool', () => {
  it('spawns on emit, spreads out from the source, then fades away completely', () => {
    const pool = createDustPool(500, () => 0.5);
    pool.emit('ring', 1, 2);
    pool.update(0.01);
    expect(pool.alive).toBeGreaterThan(20);
    for (let i = 0; i < 30; i++) pool.update(1 / 30);
    // after a second the ring has spread well beyond its start radius
    let maxR = 0;
    for (let i = 0; i < 500; i++) {
      if (pool.alpha[i]! > 0) maxR = Math.max(maxR, Math.hypot(pool.pos[i * 3]! - 1, pool.pos[i * 3 + 2]! - 2));
    }
    expect(maxR).toBeGreaterThan(0.6);
    for (let i = 0; i < 300; i++) pool.update(1 / 30);
    expect(pool.alive).toBe(0);
  });
  it('recycles the oldest particles when full, never growing', () => {
    const pool = createDustPool(50);
    for (let i = 0; i < 20; i++) pool.emit('burst', 0, 0);
    pool.update(0.01);
    expect(pool.alive).toBeLessThanOrEqual(50);
  });
  it('dust stays above the floor', () => {
    const pool = createDustPool(200);
    pool.emit('sift', 0, 0, { y: 1.2 });
    for (let i = 0; i < 120; i++) pool.update(1 / 30);
    // a sift spawns 16 particles into the first slots
    for (let i = 0; i < 16; i++) expect(pool.pos[i * 3 + 1]!).toBeGreaterThanOrEqual(0.01);
  });
});
