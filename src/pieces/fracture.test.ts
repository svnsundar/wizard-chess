import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FRACTURE_CELLS, proceduralGeometry } from './AssetRegistry';
import { chunksFromObject, fractureParts } from './fracture';
import type { Color, PieceType } from '../engine/types';

const mat = new THREE.MeshBasicMaterial();
const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

describe('fracture', () => {
  it('splits every statue into 20–40 chunks that together hold the whole surface', () => {
    for (const color of ['w', 'b'] as Color[]) {
      for (const type of ['p', 'r', 'n', 'b', 'q', 'k'] as PieceType[]) {
        const g = proceduralGeometry(color, type, 1);
        const parts = [g.body, g.runes, g.masonry, g.glow].filter((x): x is THREE.BufferGeometry => !!x);
        const chunks = fractureParts(
          parts.map((geometry) => ({ geometry, material: mat })),
          { count: FRACTURE_CELLS[type], seed: 3 },
        );
        expect(chunks.length, `${color}${type}`).toBeGreaterThanOrEqual(20);
        expect(chunks.length, `${color}${type}`).toBeLessThanOrEqual(40);
        const total = parts.reduce((n, p) => n + tris(p), 0);
        expect(chunks.reduce((n, c) => n + c.triangles, 0)).toBe(total);
        const box = new THREE.Box3();
        for (const p of parts) {
          p.computeBoundingBox();
          box.union(p.boundingBox!);
        }
        for (const c of chunks) {
          expect(box.containsPoint(c.center), 'centre inside the statue').toBe(true);
          expect(c.hull.length).toBeGreaterThanOrEqual(12);
          expect(c.radius).toBeLessThan(1.2);
        }
      }
    }
  });

  it('chunk geometry is centred on the chunk, and sitting it back at `center` rebuilds the statue', () => {
    const g = proceduralGeometry('w', 'k', 1);
    const chunks = fractureParts([{ geometry: g.body, material: mat }], { count: 24 });
    const surface = chunks.flatMap((c) => c.parts.slice(0, 1));
    for (const c of chunks) {
      const shell = c.parts[0]!.geometry;
      shell.computeBoundingBox();
      const mid = shell.boundingBox!.getCenter(new THREE.Vector3());
      expect(mid.length()).toBeLessThan(c.radius);
    }
    // put back together, the shells cover the same bounds as the original
    const rebuilt = new THREE.Box3();
    chunks.forEach((c, i) => {
      const s = surface[i]!.geometry.clone().translate(c.center.x, c.center.y, c.center.z);
      s.computeBoundingBox();
      rebuilt.union(s.boundingBox!);
    });
    g.body.computeBoundingBox();
    expect(rebuilt.min.distanceTo(g.body.boundingBox!.min)).toBeLessThan(1e-4);
    expect(rebuilt.max.distanceTo(g.body.boundingBox!.max)).toBeLessThan(1e-4);
  });

  it('gives every chunk a solid core so it never looks hollow', () => {
    const g = proceduralGeometry('b', 'q', 1);
    const chunks = fractureParts([{ geometry: g.body, material: mat }], { count: 30 });
    const withCore = chunks.filter((c) => c.parts.length === 2).length;
    expect(withCore / chunks.length).toBeGreaterThan(0.9);
  });

  it('is deterministic for a seed', () => {
    const g = proceduralGeometry('w', 'p', 1);
    const a = fractureParts([{ geometry: g.body, material: mat }], { count: 22, seed: 9 });
    const b = fractureParts([{ geometry: g.body, material: mat }], { count: 22, seed: 9 });
    expect(a.map((c) => c.center.toArray())).toEqual(b.map((c) => c.center.toArray()));
  });

  it('uses a pre-split model as it is: one chunk per mesh', () => {
    const root = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), mat);
      m.position.set(i * 0.3, 0.5, 0);
      root.add(m);
    }
    const chunks = chunksFromObject(root);
    expect(chunks).toHaveLength(5);
    expect(chunks[3]!.center.x).toBeCloseTo(0.9);
    expect(chunks[3]!.center.y).toBeCloseTo(0.5);
  });
});
