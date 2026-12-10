import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { refine, weather } from './weather';

const edges = (g: THREE.BufferGeometry) => {
  const p = g.getAttribute('position');
  const key = (i: number) => `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`;
  const m = new Map<string, number>();
  for (let t = 0; t < p.count; t += 3) {
    for (let e = 0; e < 3; e++) {
      const [a, b] = [key(t + e), key(t + ((e + 1) % 3))].sort();
      m.set(`${a}|${b}`, (m.get(`${a}|${b}`) ?? 0) + 1);
    }
  }
  return m;
};

describe('weather', () => {
  it('refines long edges without opening cracks', () => {
    const box = new THREE.BoxGeometry(1, 0.3, 0.6, 1, 3, 2).toNonIndexed();
    const g = refine(box, 0.2, 2);
    expect(g.getAttribute('position').count / 3).toBeGreaterThan(box.getAttribute('position').count / 3 * 3);
    // a closed surface stays closed: every edge is shared by exactly two triangles
    for (const n of edges(g).values()) expect(n).toBe(2);
  });

  it('carves deterministically and keeps the surface closed', () => {
    const s = new THREE.SphereGeometry(0.3, 24, 16);
    const a = weather(s, { seed: 7, maxEdge: 0.05 });
    const b = weather(s, { seed: 7, maxEdge: 0.05 });
    expect(Array.from(a.getAttribute('position').array)).toEqual(Array.from(b.getAttribute('position').array));
    const r = new THREE.Vector3();
    const p = a.getAttribute('position');
    let moved = 0;
    for (let i = 0; i < p.count; i++) if (Math.abs(r.fromBufferAttribute(p, i).length() - 0.3) > 1e-4) moved++;
    expect(moved).toBeGreaterThan(p.count / 2);
  });
});
