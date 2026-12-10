import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Weathering for the finest stand-in sculpts: pushes the surface in and out along its
 * smoothed normal with layered noise, so the statue reads as hand-carved, worn stone:
 * shallow chisel dents, chipped high spots and thin cracks. Pure geometry (no textures),
 * deterministic for a seed. Points at the same position move together, so separate parts
 * stay closed.
 */
export interface WeatherOptions {
  seed: number;
  /** Largest displacement, in board units. */
  amplitude?: number;
  /** Feature size of the dents, in cycles per board unit. */
  frequency?: number;
  /** Split edges longer than this first, so broad flat faces have vertices to carve. */
  maxEdge?: number;
}

/**
 * Split every edge longer than `maxEdge` at its midpoint (red-green refinement): a
 * triangle with one long edge becomes two, with two becomes three, with three becomes
 * four. Whether an edge splits depends only on its two end positions, so neighbouring
 * triangles always agree and no T-junctions (cracks) appear. Repeat for `passes`.
 */
export function refine(geom: THREE.BufferGeometry, maxEdge: number, passes = 2): THREE.BufferGeometry {
  let pos = Array.from((geom.index ? geom.toNonIndexed() : geom).getAttribute('position').array as Float32Array);
  const max2 = maxEdge * maxEdge;
  for (let pass = 0; pass < passes; pass++) {
    const out: number[] = [];
    let split = false;
    for (let t = 0; t < pos.length; t += 9) {
      const v = [0, 1, 2].map((i) => [pos[t + i * 3]!, pos[t + i * 3 + 1]!, pos[t + i * 3 + 2]!]);
      const long = [0, 1, 2].map((i) => {
        const a = v[i]!;
        const b = v[(i + 1) % 3]!;
        return (a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2 > max2;
      });
      const n = long.filter(Boolean).length;
      if (n === 0) {
        out.push(...v[0]!, ...v[1]!, ...v[2]!);
        continue;
      }
      split = true;
      // rotate so the pattern is canonical: one long edge at 0, or the short edge at 2
      let r = 0;
      if (n === 1) r = long.indexOf(true);
      else if (n === 2) r = (long.indexOf(false) + 1) % 3;
      const [a, b, c] = [v[r]!, v[(r + 1) % 3]!, v[(r + 2) % 3]!];
      const mid = (p: number[], q: number[]) => [(p[0]! + q[0]!) / 2, (p[1]! + q[1]!) / 2, (p[2]! + q[2]!) / 2];
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      const tri = (...p: number[][]) => out.push(...p[0]!, ...p[1]!, ...p[2]!);
      if (n === 1) {
        tri(a, ab, c);
        tri(ab, b, c);
      } else if (n === 2) {
        tri(ab, b, bc);
        tri(a, ab, bc);
        tri(a, bc, c);
      } else {
        tri(a, ab, ca);
        tri(ab, b, bc);
        tri(ca, bc, c);
        tri(ab, bc, ca);
      }
    }
    pos = out;
    if (!split) break;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function hash(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Value noise in [0, 1]. */
export function noise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const w = smooth(z - zi);
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz, seed);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}

/** Signed displacement in [-1, 1] at a point: dents, chips and cracks. */
export function weatherAt(x: number, y: number, z: number, seed: number, f: number): number {
  // broad dents and chisel facets
  let d = (noise3(x * f, y * f, z * f, seed) - 0.5) * 1.1;
  d += (noise3(x * f * 2.3, y * f * 2.3, z * f * 2.3, seed + 1) - 0.5) * 0.55;
  d += (noise3(x * f * 5.1, y * f * 5.1, z * f * 5.1, seed + 2) - 0.5) * 0.25;
  // chips: a few deep bites where a slow noise peaks
  const chip = noise3(x * f * 0.7, y * f * 0.7, z * f * 0.7, seed + 3);
  if (chip > 0.72) d -= (chip - 0.72) * 4;
  // cracks: thin grooves along the zero lines of a ridged noise
  const r = Math.abs(noise3(x * f * 1.6, y * f * 0.6, z * f * 1.6, seed + 4) - 0.5) * 2;
  if (r < 0.08) d -= (0.08 - r) * 9;
  return Math.max(-1, Math.min(1, d));
}

export function weather(geom: THREE.BufferGeometry, opts: WeatherOptions): THREE.BufferGeometry {
  const amp = opts.amplitude ?? 0.008;
  const f = opts.frequency ?? 9;
  const g = opts.maxEdge ? refine(geom, opts.maxEdge) : geom.index ? geom.toNonIndexed() : geom.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
  // average the normals of every corner sharing a position, so seams stay shut
  const key = (i: number) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const sums = new Map<string, THREE.Vector3>();
  const keys: string[] = new Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const k = (keys[i] = key(i));
    let s = sums.get(k);
    if (!s) sums.set(k, (s = new THREE.Vector3()));
    s.x += nrm.getX(i);
    s.y += nrm.getY(i);
    s.z += nrm.getZ(i);
  }
  const moved = new Map<string, THREE.Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const k = keys[i]!;
    let p = moved.get(k);
    if (!p) {
      const n = sums.get(k)!.clone().normalize();
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const d = weatherAt(x, y, z, opts.seed, f) * amp;
      p = new THREE.Vector3(x + n.x * d, y + n.y * d, z + n.z * d);
      moved.set(k, p);
    }
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  pos.needsUpdate = true;
  g.deleteAttribute('normal');
  return toCreasedNormals(g, THREE.MathUtils.degToRad(40));
}
