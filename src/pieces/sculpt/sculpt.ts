import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * A tiny sculpting kit for procedural statues. Every helper returns a non-indexed
 * BufferGeometry with position + normal only (UVs are projected later), already placed
 * in the piece's local space: y up, base at y = 0, facing -z (toward the enemy).
 */

export type V3 = [number, number, number];

/** Detail level multiplier: 1 = LOD0, ~0.45 = LOD1. */
export interface Detail {
  k: number;
}
export const seg = (d: Detail, n: number, min = 3) => Math.max(min, Math.round(n * d.k));

export interface Placement {
  pos?: V3;
  /** Euler rotation in radians (XYZ). */
  rot?: V3;
  scale?: V3 | number;
}

export function place<T extends THREE.BufferGeometry>(g: T, p: Placement = {}): T {
  if (p.scale !== undefined) {
    const s: V3 = typeof p.scale === 'number' ? [p.scale, p.scale, p.scale] : p.scale;
    g.scale(s[0], s[1], s[2]);
  }
  if (p.rot) {
    g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rot[0], p.rot[1], p.rot[2])));
  }
  if (p.pos) g.translate(p.pos[0], p.pos[1], p.pos[2]);
  return g;
}

/** Normalise to non-indexed position+normal so anything can be merged with anything. */
export function clean(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) {
    if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
  }
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  out.clearGroups();
  return out;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts.map(clean), false);
  if (!g) throw new Error('merge failed');
  return g;
}

// ------------------------------------------------------------------ primitives

/** Surface of revolution from [radius, y] pairs. */
export function lathe(profile: [number, number][], d: Detail, segments = 28, p: Placement = {}, phi: [number, number] = [0, Math.PI * 2]) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y));
  return place(clean(new THREE.LatheGeometry(pts, seg(d, segments, 6), phi[0], phi[1])), p);
}

/** A thin double-sided shell of revolution (capes, hoods, robes opening at the front). */
export function shell(
  profile: [number, number][],
  d: Detail,
  thickness: number,
  phiStart: number,
  phiLength: number,
  segments = 24,
  p: Placement = {},
) {
  const outer = lathe(profile, d, segments, {}, [phiStart, phiLength]);
  const inner = lathe(
    profile.map(([r, y]) => [Math.max(1e-4, r - thickness), y]),
    d,
    segments,
    {},
    [phiStart, phiLength],
  );
  flip(inner);
  return place(merge([outer, inner]), p);
}

export function ellipsoid(r: V3, d: Detail, p: Placement = {}, w = 16, h = 10) {
  const g = clean(new THREE.SphereGeometry(1, seg(d, w, 6), seg(d, h, 4)));
  g.scale(r[0], r[1], r[2]);
  return place(g, p);
}

/** Part of a sphere (helmet domes, pauldrons). */
export function dome(r: number, d: Detail, thetaLength = Math.PI / 2, p: Placement = {}, scale: V3 = [1, 1, 1]) {
  const g = clean(new THREE.SphereGeometry(r, seg(d, 16, 6), seg(d, 8, 3), 0, Math.PI * 2, 0, thetaLength));
  g.scale(...scale);
  return place(g, p);
}

export function cylinder(rTop: number, rBottom: number, h: number, d: Detail, p: Placement = {}, radial = 12) {
  const g = clean(new THREE.CylinderGeometry(rTop, rBottom, h, seg(d, radial, 4)));
  return place(g, p);
}

export function cone(r: number, h: number, d: Detail, p: Placement = {}, radial = 8) {
  const g = clean(new THREE.ConeGeometry(r, h, seg(d, radial, 3)));
  return place(g, p);
}

export function box(w: number, h: number, dd: number, p: Placement = {}) {
  return place(clean(new THREE.BoxGeometry(w, h, dd)), p);
}

export function roundedBox(w: number, h: number, dd: number, radius: number, d: Detail, p: Placement = {}) {
  return place(clean(new RoundedBoxGeometry(w, h, dd, Math.max(1, seg(d, 2, 1)), radius)), p);
}

export function torus(r: number, tube: number, d: Detail, arc = Math.PI * 2, p: Placement = {}) {
  return place(clean(new THREE.TorusGeometry(r, tube, seg(d, 6, 3), seg(d, 20, 6), arc)), p);
}

/** Extrude a 2D outline (x right, y up) along +z by `depth`, centred on z. */
export function extrude(points: [number, number][], depth: number, d: Detail, p: Placement = {}, bevel = 0.01) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: Math.max(1, seg(d, 2, 1)),
    curveSegments: seg(d, 8, 3),
  });
  g.translate(0, 0, -depth / 2);
  return place(clean(g), p);
}

/**
 * Sweep a circle of varying radius along a smooth curve through `points`
 * (limbs, horns, shafts, tails). `radius(t)` for t in 0..1. Ends are capped.
 */
export function sweep(points: V3[], radius: (t: number) => number, d: Detail, lengthSegs = 12, radial = 8, p: Placement = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((v) => new THREE.Vector3(...v)), false, 'centripetal');
  const L = seg(d, lengthSegs, 2);
  const R = seg(d, radial, 4);
  const frames = curve.computeFrenetFrames(L, false);
  const pos: number[] = [];
  const nor: number[] = [];
  const centers: THREE.Vector3[] = [];
  const ringAt = (i: number) => {
    const t = i / L;
    const c = curve.getPointAt(t);
    centers.push(c);
    const n = frames.normals[i]!;
    const b = frames.binormals[i]!;
    const r = radius(t);
    return Array.from({ length: R }, (_, j) => {
      const a = (j / R) * Math.PI * 2;
      const dir = new THREE.Vector3().addScaledVector(n, Math.cos(a)).addScaledVector(b, Math.sin(a));
      return { p: new THREE.Vector3().copy(c).addScaledVector(dir, r), n: dir };
    });
  };
  const rings = Array.from({ length: L + 1 }, (_, i) => ringAt(i));
  type V = { p: THREE.Vector3; n: THREE.Vector3 };
  const push = (...vs: V[]) =>
    vs.forEach((v) => {
      pos.push(v.p.x, v.p.y, v.p.z);
      nor.push(v.n.x, v.n.y, v.n.z);
    });
  // smooth shading: normals point straight out from the centreline
  for (let i = 0; i < L; i++) {
    for (let j = 0; j < R; j++) {
      const a = rings[i]![j]!;
      const b = rings[i]![(j + 1) % R]!;
      const c = rings[i + 1]![j]!;
      const e = rings[i + 1]![(j + 1) % R]!;
      // counter-clockwise seen from outside: (T x B) would face inward, so go a→b→c
      push(a, b, c, b, e, c);
    }
  }
  // caps, shaded along the curve tangent
  for (const [i, dir] of [
    [0, -1],
    [L, 1],
  ] as const) {
    const n = curve.getTangentAt(i / L).multiplyScalar(dir);
    const center: V = { p: centers[i]!, n };
    for (let j = 0; j < R; j++) {
      const a = { p: rings[i]![j]!.p, n };
      const b = { p: rings[i]![(j + 1) % R]!.p, n };
      if (dir > 0) push(center, a, b);
      else push(center, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return place(g, p);
}

/** A straight tapered limb between two points (sweep with two control points). */
export function limb(a: V3, b: V3, r0: number, r1: number, d: Detail, radial = 8) {
  const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  return sweep([a, mid, b], (t) => r0 + (r1 - r0) * t, d, 3, radial);
}

/** Reverse triangle winding in place; by default also negates normals (turns a surface inside out). */
export function flip(g: THREE.BufferGeometry, negateNormals = true): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  for (const attr of [pos, nor]) {
    if (!attr) continue;
    const a = attr.array as Float32Array;
    for (let i = 0; i < attr.count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const t = a[(i + 1) * 3 + k]!;
        a[(i + 1) * 3 + k] = a[(i + 2) * 3 + k]!;
        a[(i + 2) * 3 + k] = t;
      }
    }
  }
  if (nor && negateNormals) {
    const a = nor.array as Float32Array;
    for (let i = 0; i < a.length; i++) a[i] = -a[i]!;
  }
  return g;
}

/** Ring of `n` copies of a part around the y axis. */
export function ring(n: number, radius: number, make: (x: number, z: number, angle: number) => THREE.BufferGeometry, offset = 0) {
  return Array.from({ length: n }, (_, i) => {
    const a = offset + (i / n) * Math.PI * 2;
    return make(Math.sin(a) * radius, Math.cos(a) * radius, a);
  });
}

/** Mirror a list of parts across x (for symmetric details). */
export function mirrorX(parts: THREE.BufferGeometry[]): THREE.BufferGeometry[] {
  // scale(-1) mirrors positions and normals but also reverses winding: restore winding only.
  return parts.map((g) => flip(g.clone().scale(-1, 1, 1), false));
}

export function triangleCount(g: THREE.BufferGeometry): number {
  return g.index ? g.index.count / 3 : g.getAttribute('position').count / 3;
}
