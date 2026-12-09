import { describe, expect, it } from 'vitest';
import { BRAZIERS, HALL, TORCHES, buildFloor, buildHallStone } from './hallGeometry';

describe('hall geometry', () => {
  const g = buildHallStone();
  it('builds one merged, finite mesh with UVs and normals within budget', () => {
    const pos = g.getAttribute('position');
    expect(pos.count / 3).toBeGreaterThan(1000);
    expect(pos.count / 3).toBeLessThan(120_000);
    expect(g.getAttribute('uv').count).toBe(pos.count);
    expect(g.getAttribute('normal').count).toBe(pos.count);
    expect((pos.array as Float32Array).every(Number.isFinite)).toBe(true);
  });
  it('keeps the board area clear of architecture', () => {
    g.computeBoundingBox();
    const pos = g.getAttribute('position').array as Float32Array;
    for (let i = 0; i < pos.length; i += 3) {
      const [x, y, z] = [pos[i]!, pos[i + 1]!, pos[i + 2]!];
      // nothing inside the volume above the board and its border (12 x 12, up to 6 high)
      const inside = Math.abs(x) < 6.5 && Math.abs(z) < 6.5 && y < 6;
      expect(inside, `${x},${y},${z}`).toBe(false);
    }
  });
  it('vaults arch over the nave instead of dipping below the floor', () => {
    const pos = g.getAttribute('position').array as Float32Array;
    for (let i = 0; i < pos.length; i += 3) expect(pos[i + 1]!).toBeGreaterThanOrEqual(HALL.floorY - 0.01);
  });
  it('places braziers and torches between the board and the arcades', () => {
    for (const [x, z] of BRAZIERS) {
      expect(Math.abs(x)).toBeGreaterThan(6.5);
      expect(Math.abs(x)).toBeLessThan(HALL.arcadeX - 1);
      expect(Math.abs(z)).toBeLessThan(8);
    }
    expect(TORCHES.length).toBeGreaterThan(4);
  });
  it('floor spans hall and corridor', () => {
    const f = buildFloor();
    f.computeBoundingBox();
    expect(f.boundingBox!.min.z).toBeLessThanOrEqual(HALL.corridorEnd);
    expect(f.boundingBox!.max.y).toBeCloseTo(HALL.floorY);
  });
});
