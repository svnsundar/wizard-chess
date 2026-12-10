import * as THREE from 'three';
import type { Color, PieceType } from '../../engine/types';
import {
  addParts,
  book,
  crozier,
  emptyParts,
  figure,
  halberd,
  bandAround,
  isFine,
  kiteShield,
  roundShield,
  scepter,
  spear,
  stud,
  studRing,
  sword,
  transformParts,
  type Parts,
} from './figure';
import {
  box,
  cone,
  cylinder,
  ellipsoid,
  extrude,
  lathe,
  merge,
  ring,
  roundedBox,
  shell,
  sweep,
  torus,
  type Detail,
  type V3,
} from './sculpt';

/**
 * Procedural stand-ins for every piece, after references/piece-sheet.jpg. Each piece is
 * split by material: carved stone body, the rune band of its plinth, masonry (rook
 * walls), and emissive glow (eyes, visor slits, gems).
 */
export interface PieceGeometry {
  body: THREE.BufferGeometry;
  runes: THREE.BufferGeometry | null;
  masonry: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry;
}

export const PLINTH_TOP = 0.17;

/** Round plinth with a recessed rune band (the band is its own mesh, see bandGeometry). */
function plinth(d: Detail, r = 0.42): { stone: THREE.BufferGeometry[] } {
  const stone = [
    lathe(
      [
        [0, 0],
        [r * 0.99, 0],
        [r, 0.012],
        [r, 0.05],
        [r * 0.965, 0.066],
        [r * 0.93, 0.07],
        [r * 0.93, 0.145],
        [r * 0.955, 0.15],
        [r * 0.955, 0.162],
        [r * 0.92, PLINTH_TOP],
        [0, PLINTH_TOP],
      ],
      d,
      40,
    ),
  ];
  if (isFine(d)) {
    // a bead course round the foot, a dentil row under the band and a rolled top edge
    stone.push(...studRing(56, r + 0.002, 0.031, 0.0085, { flat: 0.8 }));
    stone.push(...ring(64, r * 0.93 + 0.003, (x, z, a) => box(0.014, 0.012, 0.008, { rot: [0, a, 0], pos: [x, 0.08, z] })));
    stone.push(torus(r * 0.955, 0.006, { k: 1 }, Math.PI * 2, { rot: [Math.PI / 2, 0, 0], pos: [0, 0.156, 0] }));
  }
  return { stone };
}

/** Cylinder with real UVs for the rune band (sculpt helpers strip UVs). */
function bandGeometry(d: Detail, r: number, y0: number, y1: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, y1 - y0, Math.max(12, Math.round(40 * d.k)), 1, true);
  g.translate(0, (y0 + y1) / 2, 0);
  return g.toNonIndexed();
}

function finish(p: Parts, extra: { runes?: THREE.BufferGeometry | null; masonry?: THREE.BufferGeometry | null } = {}): PieceGeometry {
  return {
    body: merge(p.stone),
    runes: extra.runes ?? null,
    masonry: extra.masonry ?? null,
    glow: p.glow.length ? merge(p.glow) : merge([ellipsoid([0.001, 0.001, 0.001], { k: 0.3 })]),
  };
}

function onPlinth(fig: Parts, d: Detail, height: number): PieceGeometry {
  const pl = plinth(d);
  const parts = emptyParts();
  parts.stone.push(...pl.stone);
  addParts(parts, transformParts(fig, height, [0, PLINTH_TOP, 0]));
  return finish(parts, { runes: bandGeometry(d, 0.42 * 0.94 + 0.002, 0.072, 0.145) });
}

// ------------------------------------------------------------------ pieces

function pawn(c: Color, d: Detail): PieceGeometry {
  const black = c === 'b';
  const rHand: V3 = [0.2, 0.52, -0.06];
  const p = figure(
    {
      pose: { rHand, lHand: [-0.19, 0.55, -0.09], stride: 0.06 },
      helmet: black ? 'horned' : 'kettle',
      lower: 'legs',
      skirt: true,
      pauldrons: black ? 'spiked' : 'round',
    },
    d,
  );
  addParts(p, black ? halberd(rHand, d, 1.22) : spear(rHand, d, 1.2));
  addParts(p, roundShield([-0.24, 0.53, -0.07], d, 0.15, black, -0.55));
  return onPlinth(p, d, 1.0);
}

function bishop(c: Color, d: Detail): PieceGeometry {
  const black = c === 'b';
  const rHand: V3 = [0.2, 0.6, -0.08];
  const p = figure(
    {
      pose: { rHand, lHand: [-0.15, 0.62, -0.14] },
      helmet: black ? 'hood' : 'mitre',
      lower: 'robe',
      pauldrons: 'none',
      beard: !black,
      cape: black,
    },
    d,
  );
  // chasuble: a front-and-back panel over the robe, and a hanging stole
  p.stone.push(
    shell(
      [
        [0.06, 0.83],
        [0.14, 0.79],
        [0.16, 0.6],
        [0.19, 0.3],
        [0.2, 0.26],
      ],
      d,
      0.012,
      Math.PI - 0.7,
      1.4,
      14,
      { scale: [1, 1, 0.82] },
    ),
  );
  for (const s of [1, -1]) {
    p.stone.push(sweep([[s * 0.05, 0.8, -0.085], [s * 0.06, 0.55, -0.11], [s * 0.065, 0.2, -0.16]], () => 0.012, d, 6, 4, { scale: [1, 1, 1] }));
  }
  addParts(p, crozier(rHand, d, black, 1.0));
  addParts(p, book([-0.15, 0.63, -0.17], d));
  return onPlinth(p, d, 1.32);
}

function queen(c: Color, d: Detail): PieceGeometry {
  const black = c === 'b';
  const rHand: V3 = [0.2, 0.52, -0.08];
  const lHand: V3 = [-0.2, 0.6, -0.06];
  const p = figure(
    {
      pose: { rHand, lHand },
      helmet: black ? 'spiked-crown' : 'crown',
      lower: 'gown',
      pauldrons: black ? 'spiked' : 'none',
      cape: true,
      hair: true,
    },
    d,
  );
  // bodice detail: a V of trim
  p.stone.push(sweep([[0.08, 0.78, -0.085], [0, 0.62, -0.095], [-0.08, 0.78, -0.085]], () => 0.01, d, 6, 4));
  addParts(p, sword(rHand, d, 0.58, [0.26, -1, -0.12], 0.034));
  addParts(p, scepter(lHand, d, black, 0.42));
  return onPlinth(p, d, 1.34);
}

function king(c: Color, d: Detail): PieceGeometry {
  const black = c === 'b';
  const hilt: V3 = [0, 0.6, -0.17];
  const p = figure(
    {
      pose: { rHand: [0.03, 0.625, -0.165], lHand: [-0.03, 0.6, -0.165], rElbow: [0.17, 0.62, -0.06], lElbow: [-0.17, 0.6, -0.06] },
      helmet: black ? 'spiked-crown' : 'crown',
      lower: 'robe',
      pauldrons: black ? 'spiked' : 'round',
      cape: true,
      beard: true,
      bulk: black ? 1.12 : 1.06,
    },
    d,
  );
  // greatsword planted point-down in front, hands resting on the pommel
  addParts(p, sword(hilt, d, 0.6, [0, -1, 0], 0.045));
  // fur mantle across the shoulders
  p.stone.push(torus(0.13, 0.035, d, Math.PI * 2, { pos: [0, 0.8, 0], rot: [Math.PI / 2, 0, 0], scale: [1.05, 0.75, 1] }));
  if (black) {
    // spiked plates down the front of the robe
    for (let i = 0; i < 3; i++) p.stone.push(cone(0.02, 0.06, d, { pos: [0.09 - i * 0.09, 0.32, -0.17], rot: [-Math.PI / 2, 0, 0] }, 4));
  }
  return onPlinth(p, d, 1.5);
}

function rook(c: Color, d: Detail): PieceGeometry {
  const black = c === 'b';
  const pl = plinth(d);
  const stone: THREE.BufferGeometry[] = [...pl.stone];
  const glow: THREE.BufferGeometry[] = [];
  const y0 = PLINTH_TOP;
  const top = 1.0;
  // square tower, slightly tapered: a 4-sided cylinder turned 45 degrees
  // keeps its own UVs (u around, v up) so the brick texture wraps the tower
  const masonryGeom = new THREE.CylinderGeometry(0.27 * Math.SQRT2 * 0.95, 0.3 * Math.SQRT2, top - y0, 4, 1, false, Math.PI / 4);
  masonryGeom.translate(0, (top + y0) / 2, 0);
  const masonry = masonryGeom.toNonIndexed();
  // plinth-to-tower footing
  stone.push(box(0.64, 0.05, 0.64, { pos: [0, y0 + 0.025, 0] }));
  // string courses
  for (const y of [0.46, 0.74]) {
    const w = 0.3 * 2 - ((y - y0) / (top - y0)) * 0.06 + 0.03;
    stone.push(box(w, 0.025, w, { pos: [0, y, 0] }));
  }
  // corbels and overhanging parapet
  const pw = 0.62;
  for (const s of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      stone.push(box(0.05, 0.06, 0.05, { pos: [i * 0.115, top - 0.01, s * 0.27] }));
      stone.push(box(0.05, 0.06, 0.05, { pos: [s * 0.27, top - 0.01, i * 0.115] }));
    }
  }
  stone.push(box(pw, 0.1, pw, { pos: [0, top + 0.07, 0] }));
  // merlons: 3 per side plus corners
  const mz = pw / 2 - 0.04;
  for (const i of [-1, 0, 1]) {
    for (const s of [-1, 1]) {
      stone.push(box(0.11, 0.1, 0.08, { pos: [i * 0.2, top + 0.17, s * mz] }));
      if (i !== 0) stone.push(box(0.08, 0.1, 0.11, { pos: [s * mz, top + 0.17, i * 0.2] }));
    }
  }
  // arched door on the front (-z) face with iron straps
  const door: [number, number][] = [[-0.075, 0], [0.075, 0], [0.075, 0.13]];
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI;
    door.push([Math.cos(a) * 0.075, 0.13 + Math.sin(a) * 0.075]);
  }
  stone.push(extrude(door, 0.03, d, { pos: [0, y0 + 0.05, -0.29] }, 0.006));
  for (const y of [0.08, 0.16]) stone.push(box(0.16, 0.012, 0.012, { pos: [0, y0 + 0.05 + y, -0.31] }));
  // arrow-slit windows glow faintly from inside
  for (const [x, y, z, ry] of [
    [0, 0.6, -0.28, 0],
    [0, 0.85, -0.27, 0],
    [0.28, 0.6, 0, Math.PI / 2],
    [-0.27, 0.85, 0, Math.PI / 2],
    [0, 0.6, 0.28, 0],
  ] as const) {
    glow.push(box(0.022, 0.1, 0.03, { pos: [x, y, z], rot: [0, ry, 0] }));
    stone.push(box(0.06, 0.016, 0.04, { pos: [x, y + 0.06, z], rot: [0, ry, 0] }));
  }
  if (isFine(d)) {
    // dressed quoin stones up the corners, a studded door with hinges and keystone, and a pennant
    const yTop = top - 0.04;
    let row = 0;
    for (let y = y0 + 0.09; y < yTop; y += 0.062, row++) {
      const c = 0.3 - ((y - y0) / (top - y0)) * 0.0435 + 0.004;
      const long = row % 2 === 0;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          stone.push(box(long ? 0.1 : 0.055, 0.05, 0.012, { pos: [sx * (c - (long ? 0.05 : 0.0275) + 0.006), y, sz * c] }));
          stone.push(box(0.012, 0.05, long ? 0.055 : 0.1, { pos: [sx * c, y, sz * (c - (long ? 0.0275 : 0.05) + 0.006)] }));
        }
      }
    }
    for (let i = -2; i <= 2; i++) for (const y of [0.04, 0.12]) stone.push(stud([i * 0.03, y0 + 0.05 + y, -0.31], 0.0055, 0.6));
    for (const y of [0.08, 0.16]) stone.push(stud([-0.08, y0 + 0.05 + y, -0.31], 0.011, 0.5));
    stone.push(box(0.04, 0.035, 0.02, { pos: [0, y0 + 0.05 + 0.205, -0.295] }));
    stone.push(cylinder(0.006, 0.006, 0.3, d, { pos: [0.22, top + 0.3, 0.22] }, 6));
    stone.push(stud([0.22, top + 0.455, 0.22], 0.012, 1));
    stone.push(extrude([[0, 0], [0.16, -0.025], [0.11, -0.045], [0.16, -0.07], [0, -0.09]], 0.008, d, { pos: [0.22, top + 0.44, 0.22], rot: [0, -0.6, 0] }, 0.002));
  }
  if (black) {
    // riveted iron bands (rivets only at full detail)
    for (const y of [0.32, 0.6, 0.88]) {
      const w = 0.6 - ((y - y0) / (top - y0)) * 0.06 + 0.02;
      stone.push(box(w, 0.03, w, { pos: [0, y, 0] }));
      for (const s of [-1, 1]) {
        for (let i = -2; i <= 2 && d.k > 0.6; i++) {
          stone.push(ellipsoid([0.012, 0.012, 0.012], d, { pos: [i * 0.11, y, s * (w / 2 + 0.006)] }, 5, 3));
          stone.push(ellipsoid([0.012, 0.012, 0.012], d, { pos: [s * (w / 2 + 0.006), y, i * 0.11] }, 5, 3));
        }
      }
    }
  }
  // the sentry on top of the tower
  const sentry = figure(
    { pose: { rHand: [0.2, 0.52, -0.06], lHand: [-0.18, 0.55, -0.08] }, helmet: black ? 'horned' : 'kettle', lower: 'legs', skirt: true, pauldrons: 'round' },
    d.k > 0.6 ? { k: d.k * 0.6 } : { k: 0.3 },
  );
  addParts(sentry, black ? halberd([0.2, 0.52, -0.06], d, 1.1) : spear([0.2, 0.52, -0.06], d, 1.1));
  const s = transformParts(sentry, 0.3, [0, top + 0.12, 0]);
  stone.push(...s.stone);
  glow.push(...s.glow);
  return {
    body: merge(stone),
    runes: bandGeometry(d, 0.42 * 0.94 + 0.002, 0.072, 0.145),
    masonry,
    glow: merge(glow),
  };
}

function knight(c: Color, d: Detail): PieceGeometry {
  const black = c === 'b';
  const stone: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  // broken rectangular slab
  const slabTop = 0.13;
  stone.push(roundedBox(0.58, slabTop - 0.02, 0.8, 0.02, d, { pos: [0, (slabTop - 0.02) / 2, 0.02] }));
  stone.push(roundedBox(0.2, 0.05, 0.22, 0.015, d, { pos: [0.18, slabTop - 0.01, -0.24], rot: [0.08, 0.3, 0.12] }));
  stone.push(roundedBox(0.16, 0.04, 0.18, 0.012, d, { pos: [-0.2, slabTop - 0.02, 0.27], rot: [-0.06, -0.4, -0.1] }));

  // rearing horse, facing -z; built at unit scale then enlarged as a whole below
  const slabParts = stone.length;
  const pitch = 0.62;
  // one continuous barrel from rump to chest, a touch narrower than it is deep
  stone.push(
    sweep(
      [
        [0, 0.41, 0.25],
        [0, 0.5, 0.12],
        [0, 0.61, -0.05],
        [0, 0.71, -0.16],
      ],
      (t) => 0.112 + 0.028 * Math.sin(Math.PI * t),
      d,
      12,
      16,
      { scale: [0.88, 1, 1] },
    ),
  );
  stone.push(ellipsoid([0.105, 0.12, 0.11], d, { pos: [0, 0.42, 0.25] }, 14, 10)); // rump
  stone.push(ellipsoid([0.1, 0.12, 0.1], d, { pos: [0, 0.71, -0.16] }, 14, 10)); // chest
  // neck arching up, head bowed toward the enemy
  stone.push(sweep([[0, 0.7, -0.16], [0, 0.83, -0.21], [0, 0.95, -0.235], [0, 1.03, -0.225]], (t) => 0.094 - t * 0.036, d, 10, 14, { scale: [0.78, 1, 1] }));
  stone.push(sweep([[0, 1.04, -0.215], [0, 1.0, -0.3], [0, 0.935, -0.375], [0, 0.885, -0.425]], (t) => 0.062 - t * 0.022, d, 10, 14, { scale: [0.72, 1, 1] }));
  stone.push(ellipsoid([0.046, 0.06, 0.06], d, { pos: [0, 0.98, -0.27] }, 12, 8)); // cheek / jaw
  stone.push(ellipsoid([0.034, 0.036, 0.048], d, { pos: [0, 0.875, -0.43] }, 10, 6)); // muzzle
  for (const s of [1, -1]) stone.push(cone(0.017, 0.065, d, { pos: [s * 0.028, 1.085, -0.215], rot: [-0.25, 0, -s * 0.25] }, 6)); // ears
  for (const s of [1, -1]) glow.push(ellipsoid([0.013, 0.011, 0.012], d, { pos: [s * 0.044, 1.0, -0.295] }, 6, 4)); // eyes
  // mane along the crest of the neck
  stone.push(sweep([[0, 1.07, -0.205], [0, 0.97, -0.18], [0, 0.86, -0.135], [0, 0.77, -0.09]], (t) => 0.03 - t * 0.008, d, 8, 6, { scale: [0.55, 1, 1] }));
  // hind legs: thigh, hock, cannon, hoof planted on the slab
  for (const s of [1, -1]) {
    const z = s > 0 ? 0.2 : 0.14;
    stone.push(sweep([[s * 0.075, 0.46, 0.2], [s * 0.088, 0.36, 0.27], [s * 0.085, 0.27, 0.3]], (t) => 0.062 - t * 0.024, d, 6, 10));
    stone.push(sweep([[s * 0.085, 0.27, 0.3], [s * 0.082, 0.2, 0.25], [s * 0.08, slabTop + 0.03, z]], (t) => 0.034 - t * 0.008, d, 6, 8));
    stone.push(ellipsoid([0.033, 0.026, 0.04], d, { pos: [s * 0.08, slabTop + 0.024, z - 0.012] }, 8, 5));
  }
  // front legs raised, knees folded
  for (const s of [1, -1]) {
    const lift = s > 0 ? 0.06 : 0;
    stone.push(sweep([[s * 0.07, 0.69, -0.19], [s * 0.078, 0.63 + lift, -0.3], [s * 0.08, 0.6 + lift, -0.33]], (t) => 0.046 - t * 0.012, d, 6, 10));
    stone.push(sweep([[s * 0.08, 0.6 + lift, -0.33], [s * 0.08, 0.54 + lift, -0.32], [s * 0.08, 0.5 + lift, -0.29]], (t) => 0.032 - t * 0.006, d, 5, 8));
    stone.push(ellipsoid([0.03, 0.026, 0.034], d, { pos: [s * 0.08, 0.485 + lift, -0.28] }, 8, 5));
  }
  // tail sweeping down to the slab
  stone.push(sweep([[0, 0.47, 0.33], [0, 0.44, 0.42], [0, 0.32, 0.46], [0, 0.2, 0.42]], (t) => 0.042 - t * 0.026, d, 10, 8, { scale: [0.6, 1, 1] }));
  // saddle and a short caparison
  stone.push(ellipsoid([0.125, 0.028, 0.12], d, { pos: [0, 0.665, 0.0], rot: [pitch, 0, 0] }, 12, 6));
  stone.push(shell([[0.0, 0.0], [0.122, 0.0], [0.13, -0.06], [0.135, -0.12]], d, 0.008, -1.3, 2.6, 14, { pos: [0, 0.64, 0.02], rot: [pitch, 0, 0], scale: [1, 1, 1.4] }));
  stone.push(shell([[0.0, 0.0], [0.122, 0.0], [0.13, -0.06], [0.135, -0.12]], d, 0.008, Math.PI - 1.3, 2.6, 14, { pos: [0, 0.64, 0.02], rot: [pitch, 0, 0], scale: [1, 1, 1.4] }));
  if (isFine(d)) {
    // bridle: noseband, browband, cheek straps; reins to the saddle; mane locks; fetlock bands; breast strap
    stone.push(bandAround([0, 0.9, -0.39], [0, 0.86, -0.46], 0.2, 0.038, 0.005));
    stone.push(bandAround([0, 1.04, -0.215], [0, 0.97, -0.3], 0.25, 0.05, 0.005));
    for (const sx of [1, -1]) {
      stone.push(sweep([[sx * 0.038, 1.04, -0.24], [sx * 0.042, 0.96, -0.32], [sx * 0.034, 0.88, -0.41]], () => 0.005, { k: 1 }, 6, 4));
      stone.push(stud([sx * 0.036, 0.88, -0.42], 0.01, 0.6, sx * Math.PI / 2));
      stone.push(sweep([[sx * 0.036, 0.875, -0.42], [sx * 0.07, 0.78, -0.33], [sx * 0.085, 0.72, -0.17], [sx * 0.07, 0.72, -0.06]], () => 0.0045, { k: 1 }, 10, 4));
    }
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const p: V3 = [0, 1.06 - t * 0.28, -0.2 + t * 0.105];
      stone.push(sweep([p, [(i % 2 ? 1 : -1) * 0.022, p[1] - 0.04, p[2] + 0.02], [(i % 2 ? 1 : -1) * 0.04, p[1] - 0.075, p[2] + 0.01]], (u) => 0.013 * (1 - u * 0.8), { k: 1 }, 5, 5));
    }
    stone.push(bandAround([0, 0.6, -0.12], [0, 0.82, -0.2], 0.35, 0.098, 0.007));
    stone.push(...studRing(7, 0.104, 0, 0.0065, { from: Math.PI - 1.0, to: Math.PI + 1.0, center: [0, 0.69, -0.15] }));
    for (const sx of [1, -1]) {
      stone.push(bandAround([sx * 0.08, 0.27, 0.3], [sx * 0.08, slabTop + 0.03, sx > 0 ? 0.2 : 0.14], 0.8, 0.03, 0.006));
      const lift = sx > 0 ? 0.06 : 0;
      stone.push(bandAround([sx * 0.08, 0.6 + lift, -0.33], [sx * 0.08, 0.5 + lift, -0.29], 0.75, 0.029, 0.006));
    }
  }
  if (black) {
    // chanfron spike and spiked barding along the neck
    stone.push(cone(0.018, 0.1, d, { pos: [0, 1.04, -0.3], rot: [-1.1, 0, 0] }, 5));
    for (let i = 0; i < 4; i++) stone.push(cone(0.014, 0.055, d, { pos: [0, 0.8 + i * 0.065, -0.11 - i * 0.03], rot: [0.5, 0, 0] }, 4));
    for (const s of [1, -1]) {
      stone.push(cone(0.016, 0.07, d, { pos: [s * 0.13, 0.58, 0.1], rot: [0, 0, -s * 1.3] }, 4));
      stone.push(cone(0.016, 0.07, d, { pos: [s * 0.12, 0.47, 0.22], rot: [0, 0, -s * 1.3] }, 4));
    }
  }

  // the rider
  const rHand: V3 = black ? [0.18, 0.98, -0.05] : [0.2, 0.78, -0.1];
  const rider = figure(
    {
      pose: { rHand, lHand: [-0.17, 0.58, -0.08], lean: 0.1 },
      helmet: black ? 'great-horned' : 'great',
      lower: 'seated',
      pauldrons: black ? 'spiked' : 'round',
    },
    d,
  );
  if (black) {
    // battle axe raised high
    rider.stone.push(cylinder(0.012, 0.012, 0.6, d, { pos: [0.18, 1.05, -0.05], rot: [0.35, 0, 0] }, 6));
    rider.stone.push(extrude([[0, 0], [0.1, -0.06], [0.13, 0.05], [0.1, 0.15], [0, 0.09]], 0.014, d, { pos: [0.19, 1.25, -0.13], rot: [0.35, 0, 0] }, 0.004));
  } else {
    // lance raised forward
    rider.stone.push(sweep([[0.2, 0.6, 0.12], [0.2, 0.9, -0.2], [0.2, 1.25, -0.55]], (t) => 0.016 - t * 0.01, d, 4, 6));
    rider.stone.push(cone(0.022, 0.1, d, { pos: [0.2, 1.27, -0.57], rot: [-0.85, 0, 0] }, 5));
    rider.stone.push(cone(0.04, 0.12, d, { pos: [0.2, 0.75, -0.06], rot: [-0.85 + Math.PI, 0, 0] }, 8)); // vamplate
  }
  addParts(rider, kiteShield([-0.21, 0.6, -0.06], d, 1.05, -0.25));
  const placed = transformParts(rider, 0.56, [0, 0.4, 0.03]);
  stone.push(...placed.stone);
  glow.push(...placed.glow);
  // enlarge horse and rider (not the slab) so the knight stands as tall as the sheet's
  const K = 1.22;
  const grow = (g: THREE.BufferGeometry) => {
    g.translate(0, -slabTop, -0.02);
    g.scale(K, K, K * 0.86);
    g.translate(0, slabTop, -0.02);
  };
  stone.slice(slabParts).forEach(grow);
  glow.forEach(grow);

  return { body: merge(stone), runes: null, masonry: null, glow: merge(glow) };
}

const BUILDERS: Record<PieceType, (c: Color, d: Detail) => PieceGeometry> = {
  p: pawn,
  r: rook,
  n: knight,
  b: bishop,
  q: queen,
  k: king,
};

export function buildPiece(color: Color, type: PieceType, d: Detail): PieceGeometry {
  return BUILDERS[type](color, d);
}

