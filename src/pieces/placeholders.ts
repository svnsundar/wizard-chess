import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PieceType } from '../engine/types';

/**
 * Phase 2 placeholder pieces: simple lathed silhouettes on a rune plinth, sized so the
 * army reads like the mockup (pieces about 1–2 squares tall). Phase 4 replaces these
 * with detailed procedural stand-ins and GLB loading through the AssetRegistry.
 * Every geometry faces -z (toward black) with its base at y = 0.
 */

type Profile = [number, number][];

const PLINTH: Profile = [
  [0, 0],
  [0.41, 0],
  [0.42, 0.03],
  [0.42, 0.07],
  [0.39, 0.1],
  [0.37, 0.1],
  [0.37, 0.14],
  [0.33, 0.17],
];

function lathe(profile: Profile, segments = 40): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
  const g = new THREE.LatheGeometry(pts, segments);
  g.deleteAttribute('uv');
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, ry = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.deleteAttribute('uv');
  g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

function cone(r: number, h: number, x: number, y: number, z: number, seg = 8): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, h, seg);
  g.deleteAttribute('uv');
  g.translate(x, y + h / 2, z);
  return g;
}

function ringOf(n: number, radius: number, make: (x: number, z: number, a: number) => THREE.BufferGeometry) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return make(Math.sin(a) * radius, Math.cos(a) * radius, a);
  });
}

function pawn(): THREE.BufferGeometry[] {
  return [
    lathe([
      ...PLINTH,
      [0.26, 0.22],
      [0.2, 0.32],
      [0.16, 0.55],
      [0.2, 0.6],
      [0.21, 0.64],
      [0.13, 0.68],
      [0.17, 0.76],
      [0.18, 0.86],
      [0.15, 0.94],
      [0.19, 0.95], // kettle-helm brim
      [0.12, 1.0],
      [0, 1.04],
    ]),
    // spear
    box(0.03, 1.05, 0.03, 0.24, 0.62, -0.05),
    cone(0.045, 0.14, 0.24, 1.14, -0.05, 6),
    // round shield
    (() => {
      const g = new THREE.CylinderGeometry(0.17, 0.17, 0.04, 20);
      g.deleteAttribute('uv');
      g.rotateZ(Math.PI / 2);
      g.translate(-0.22, 0.55, -0.02);
      return g;
    })(),
  ];
}

function rook(): THREE.BufferGeometry[] {
  return [
    lathe([
      ...PLINTH,
      [0.31, 0.2],
      [0.29, 0.3],
      [0.26, 0.95],
      [0.32, 1.0],
      [0.32, 1.08],
      [0.25, 1.08],
      [0.25, 1.02],
      [0, 1.02],
    ], 8),
    ...ringOf(8, 0.29, (x, z, a) => box(0.1, 0.14, 0.08, x, 1.15, z, a)),
    // arched door
    box(0.14, 0.26, 0.06, 0, 0.34, -0.27),
    // sentry on top
    lathe([[0, 1.02], [0.08, 1.02], [0.06, 1.2], [0.07, 1.26], [0, 1.3]], 12),
  ];
}

function knight(): THREE.BufferGeometry[] {
  // Rearing horse head + neck in profile, extruded sideways.
  const s = new THREE.Shape();
  const P: [number, number][] = [
    [0.2, 0.2], [0.24, 0.55], [0.18, 0.85], [0.1, 1.05], [0.02, 1.18],
    [-0.1, 1.22], [-0.2, 1.12], [-0.34, 1.0], [-0.36, 0.92], [-0.24, 0.9],
    [-0.12, 0.92], [-0.08, 0.72], [-0.2, 0.45], [-0.22, 0.2],
  ];
  s.moveTo(P[0]![0], P[0]![1]);
  for (const [x, y] of P.slice(1)) s.lineTo(x, y);
  s.closePath();
  const head = new THREE.ExtrudeGeometry(s, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  head.deleteAttribute('uv');
  head.translate(0, 0, -0.11);
  head.rotateY(Math.PI / 2); // profile x → world -z (faces the enemy)
  return [
    lathe([...PLINTH, [0.28, 0.22], [0, 0.24]]),
    head,
    // ears
    cone(0.03, 0.1, -0.05, 1.18, 0.02, 5),
    cone(0.03, 0.1, 0.05, 1.18, 0.02, 5),
    // raised lance
    box(0.03, 1.0, 0.03, 0.2, 0.95, 0.1),
  ];
}

function bishop(): THREE.BufferGeometry[] {
  return [
    lathe([
      ...PLINTH,
      [0.3, 0.22],
      [0.22, 0.6],
      [0.17, 0.95],
      [0.2, 0.99],
      [0.12, 1.03],
      [0.15, 1.12],
      [0.15, 1.22],
      [0.12, 1.34],
      [0.06, 1.44],
      [0, 1.48],
    ]),
    // crozier
    box(0.03, 1.35, 0.03, -0.26, 0.75, -0.04),
    (() => {
      const g = new THREE.TorusGeometry(0.07, 0.018, 6, 16, Math.PI * 1.4);
      g.deleteAttribute('uv');
      g.rotateY(Math.PI / 2);
      g.translate(-0.26, 1.48, -0.1);
      return g;
    })(),
  ];
}

function queen(): THREE.BufferGeometry[] {
  return [
    lathe([
      ...PLINTH,
      [0.32, 0.2],
      [0.25, 0.5],
      [0.16, 0.95],
      [0.13, 1.05],
      [0.18, 1.14],
      [0.2, 1.2],
      [0.12, 1.24],
      [0.14, 1.34],
      [0.14, 1.42],
      [0.11, 1.48],
      [0.15, 1.5],
      [0.15, 1.55],
      [0, 1.55],
    ]),
    ...ringOf(7, 0.13, (x, z) => cone(0.03, 0.12, x, 1.55, z, 5)),
    // sword
    box(0.035, 0.95, 0.015, 0.26, 0.85, -0.08),
  ];
}

function king(): THREE.BufferGeometry[] {
  return [
    lathe([
      ...PLINTH,
      [0.34, 0.2],
      [0.27, 0.55],
      [0.19, 1.0],
      [0.15, 1.12],
      [0.21, 1.22],
      [0.23, 1.3],
      [0.14, 1.34],
      [0.16, 1.46],
      [0.16, 1.54],
      [0.13, 1.6],
      [0.18, 1.63],
      [0.17, 1.7],
      [0, 1.7],
    ]),
    ...ringOf(5, 0.15, (x, z) => cone(0.035, 0.12, x, 1.7, z, 4)),
    box(0.05, 0.26, 0.05, 0, 1.83, 0),
    box(0.17, 0.05, 0.05, 0, 1.87, 0),
    // planted greatsword in front
    box(0.05, 0.85, 0.02, 0, 0.62, -0.3),
    box(0.26, 0.04, 0.05, 0, 1.0, -0.3),
  ];
}

const BUILDERS: Record<PieceType, () => THREE.BufferGeometry[]> = {
  p: pawn,
  r: rook,
  n: knight,
  b: bishop,
  q: queen,
  k: king,
};

const cache = new Map<PieceType, THREE.BufferGeometry>();

export function placeholderGeometry(type: PieceType): THREE.BufferGeometry {
  let g = cache.get(type);
  if (!g) {
    const parts = BUILDERS[type]().map((p) => (p.index ? p.toNonIndexed() : p));
    g = mergeGeometries(parts, false)!;
    g.computeVertexNormals();
    g.computeBoundingBox();
    cache.set(type, g);
  }
  return g;
}

/** Visual height of each piece (top of the model), used for selection lift and markers. */
export function pieceHeight(type: PieceType): number {
  return placeholderGeometry(type).boundingBox!.max.y;
}
