import * as THREE from 'three';
import { canvas, crack, mottle, normalFromHeight, rng, toTexture, type MaterialMaps } from './canvasMaps';

/**
 * Procedural stone surfaces for the hall, built from a shared recipe: lay out blocks,
 * draw colour and height separately, derive a normal map from the height.
 */

export interface BlockOpts {
  size: number;
  seed: number;
  rows: number;
  /** Block length range in units of row height. */
  minLen: number;
  maxLen: number;
  base: [number, number, number];
  variance: number;
  mortar: string;
  mortarWidth: number;
  cracks: number;
  bevel: number;
}

export function blocks(o: BlockOpts): MaterialMaps {
  const [col, cg] = canvas(o.size);
  const [hgt, hg] = canvas(o.size);
  const [rough, rg] = canvas(o.size);
  const r = rng(o.seed);
  const rowH = o.size / o.rows;

  cg.fillStyle = o.mortar;
  cg.fillRect(0, 0, o.size, o.size);
  hg.fillStyle = '#000';
  hg.fillRect(0, 0, o.size, o.size);
  rg.fillStyle = '#ddd';
  rg.fillRect(0, 0, o.size, o.size);

  for (let row = 0; row < o.rows; row++) {
    let x = -r() * rowH * o.maxLen;
    const y = row * rowH;
    while (x < o.size) {
      const len = rowH * (o.minLen + r() * (o.maxLen - o.minLen));
      const m = o.mortarWidth;
      const j = (r() - 0.5) * o.variance;
      const [cr, cgc, cb] = o.base.map((c) => Math.max(0, Math.min(255, c + j + (r() - 0.5) * 8)));
      // Draw wrapped so the texture tiles horizontally.
      for (const ox of [0, -o.size]) {
        const bx = x + ox + m / 2;
        const by = y + m / 2;
        const bw = len - m;
        const bh = rowH - m;
        cg.fillStyle = `rgb(${cr},${cgc},${cb})`;
        cg.fillRect(bx, by, bw, bh);
        mottle(cg, r, bx, by, bw, bh, 26, 0.09);
        // Height: raised block with bevelled, chipped edges.
        const grad = hg.createLinearGradient(bx, by, bx, by + bh);
        grad.addColorStop(0, '#9a9a9a');
        grad.addColorStop(o.bevel, '#e0e0e0');
        grad.addColorStop(1 - o.bevel, '#d8d8d8');
        grad.addColorStop(1, '#8a8a8a');
        hg.fillStyle = grad;
        hg.fillRect(bx, by, bw, bh);
        mottle(hg, r, bx, by, bw, bh, 18, 0.25, false);
        // Edge darkening (grime in the joints)
        cg.strokeStyle = 'rgba(0,0,0,0.25)';
        cg.lineWidth = m * 0.8;
        cg.strokeRect(bx, by, bw, bh);
        rg.fillStyle = `rgb(${200 + r() * 40 | 0},${200 + r() * 40 | 0},${200 + r() * 40 | 0})`;
        rg.fillRect(bx, by, bw, bh);
      }
      x += len;
    }
  }
  for (let i = 0; i < o.cracks; i++) crack(cg, hg, r, r() * o.size, r() * o.size, o.size * (0.05 + r() * 0.12));

  const normal = normalFromHeight(hgt, 2.5);
  return { map: toTexture(col, true), normalMap: toTexture(normal, false), roughnessMap: toTexture(rough, false) };
}

const cache = new Map<string, MaterialMaps>();
const cached = (key: string, make: () => MaterialMaps) => {
  let m = cache.get(key);
  if (!m) cache.set(key, (m = make()));
  return m;
};

/** Ashlar wall blocks (pillars, arches, walls). */
export const wallMaps = () =>
  cached('wall', () =>
    blocks({ size: 512, seed: 11, rows: 6, minLen: 1.2, maxLen: 2.4, base: [108, 104, 99], variance: 30, mortar: '#2a2622', mortarWidth: 5, cracks: 6, bevel: 0.12 }),
  );

/** Big worn flagstones for the floor. */
export const floorMaps = () =>
  cached('floor', () =>
    blocks({ size: 512, seed: 23, rows: 3, minLen: 0.9, maxLen: 1.6, base: [104, 104, 106], variance: 26, mortar: '#191817', mortarWidth: 6, cracks: 10, bevel: 0.06 }),
  );

/** Smooth dressed stone for the board border. */
export const borderMaps = () =>
  cached('border', () =>
    blocks({ size: 512, seed: 31, rows: 2, minLen: 1.4, maxLen: 2.4, base: [118, 112, 102], variance: 18, mortar: '#2d2924', mortarWidth: 4, cracks: 5, bevel: 0.05 }),
  );

export function stoneMaterial(maps: MaterialMaps, opts: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({
    map: maps.map,
    normalMap: maps.normalMap,
    roughnessMap: maps.roughnessMap,
    roughness: 1,
    metalness: 0,
    normalScale: new THREE.Vector2(1, 1),
    ...opts,
  });
}
