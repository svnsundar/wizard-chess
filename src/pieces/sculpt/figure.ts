import * as THREE from 'three';
import {
  box,
  cone,
  cylinder,
  dome,
  ellipsoid,
  extrude,
  lathe,
  limb,
  merge,
  mirrorX,
  place,
  clean,
  ring,
  roundedBox,
  shell,
  sweep,
  torus,
  type Detail,
  type V3,
} from './sculpt';

/**
 * A posable statue figure in unit height (feet at y = 0, top of head ≈ 0.95), facing -z.
 * The figure's right hand is at +x. Callers scale and lift the result onto a plinth.
 */

export interface Parts {
  stone: THREE.BufferGeometry[];
  glow: THREE.BufferGeometry[];
}

export const emptyParts = (): Parts => ({ stone: [], glow: [] });
export function addParts(into: Parts, from: Parts): Parts {
  into.stone.push(...from.stone);
  into.glow.push(...from.glow);
  return into;
}

/** Scale and translate every part (used to put a unit figure onto a plinth). */
export function transformParts(p: Parts, scale: number, offset: V3, rotY = 0): Parts {
  const t = (g: THREE.BufferGeometry) => place(g, { scale, rot: [0, rotY, 0], pos: offset });
  return { stone: p.stone.map(t), glow: p.glow.map(t) };
}

export interface Pose {
  /** Right and left hand positions (elbows are solved automatically). */
  rHand: V3;
  lHand: V3;
  /** Optional elbow overrides. */
  rElbow?: V3;
  lElbow?: V3;
  /** Feet apart / stride: left foot z offset (positive = back). */
  stride?: number;
  /** Lean of the torso forward (radians). */
  lean?: number;
}

export type Helmet = 'kettle' | 'horned' | 'great' | 'great-horned' | 'mitre' | 'hood' | 'crown' | 'spiked-crown' | 'none';
export type Lower = 'legs' | 'robe' | 'gown' | 'seated';

export interface FigureOpts {
  pose: Pose;
  helmet: Helmet;
  lower: Lower;
  /** Mail skirt over the legs (soldiers). */
  skirt?: boolean;
  pauldrons?: 'round' | 'spiked' | 'none';
  cape?: boolean;
  beard?: boolean;
  /** Bulkier build (kings, armoured black pieces). */
  bulk?: number;
  /** Long hair (queens). */
  hair?: boolean;
}

const SHOULDER_Y = 0.79;
const HIP_Y = 0.5;
const HEAD: V3 = [0, 0.885, -0.005];

/** Elbow halfway between shoulder and hand, pushed outward and back. */
function elbowFor(shoulder: V3, hand: V3, side: 1 | -1): V3 {
  return [
    (shoulder[0] + hand[0]) / 2 + side * 0.05,
    (shoulder[1] + hand[1]) / 2 - 0.02,
    (shoulder[2] + hand[2]) / 2 + 0.06,
  ];
}

// ------------------------------------------------------------------ fine ornament
// Only the Full detail level (k >= 2) gets these: small carved parts that would be lost
// (and cost too much) at board distance. They use fixed low segment counts on purpose,
// because there are hundreds of them.

export const isFine = (d: Detail) => d.k >= 2;
const Z = new THREE.Vector3(0, 0, 1);

/** A strap or band wrapped around the segment a→b at fraction `at`. */
export function bandAround(a: V3, b: V3, at: number, r: number, tube: number): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const g = clean(new THREE.TorusGeometry(r, tube, 4, 16));
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Z, vb.clone().sub(va).normalize()));
  const at3 = va.lerp(vb, at);
  g.translate(at3.x, at3.y, at3.z);
  return g;
}

/** A rivet, bead or cabochon. `flat` squashes it along the facing direction `yaw` (0 = facing -z). */
export function stud(pos: V3, r: number, flat = 1, yaw = 0): THREE.BufferGeometry {
  const g = clean(new THREE.SphereGeometry(1, 8, 5));
  g.scale(r, r, r * flat);
  return place(g, { rot: [0, yaw, 0], pos });
}

/** A ring of studs around the y axis at height y, facing outward. */
export function studRing(n: number, radius: number, y: number, r: number, opts: { zScale?: number; from?: number; to?: number; flat?: number; center?: V3 } = {}) {
  const { zScale = 1, from = 0, to = Math.PI * 2, flat = 0.6, center = [0, 0, 0] } = opts;
  const full = Math.abs(to - from - Math.PI * 2) < 1e-6;
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * (full ? i / n : n === 1 ? 0.5 : i / (n - 1)));
    out.push(stud([center[0] + Math.sin(a) * radius, center[1] + y, center[2] + Math.cos(a) * radius * zScale], r, flat, a + Math.PI));
  }
  return out;
}

/** A chain-mail link (a small upright ring) facing outward at angle `a`. */
function link(x: number, y: number, z: number, a: number, r: number): THREE.BufferGeometry {
  return place(clean(new THREE.TorusGeometry(r, r * 0.32, 3, 6)), { rot: [0, a, 0], pos: [x, y, z] });
}

/** A rope / trim running along points, thin and cheap. */
function cord(points: V3[], r: number, d: Detail): THREE.BufferGeometry {
  return sweep(points, () => r, { k: 1 }, Math.max(6, Math.round(points.length * 3 * Math.min(d.k, 1.5))), 5);
}

export function figure(o: FigureOpts, d: Detail): Parts {
  const out = emptyParts();
  const S = out.stone;
  const b = o.bulk ?? 1;
  const stride = o.pose.stride ?? 0.05;
  const fine = isFine(d);

  // ---- legs (or robe)
  if (o.lower === 'legs') {
    for (const side of [1, -1] as const) {
      const z = side > 0 ? -stride / 2 : stride / 2;
      const hip: V3 = [side * 0.068 * b, HIP_Y, 0];
      const knee: V3 = [side * 0.072 * b, 0.27, z - 0.012];
      const ankle: V3 = [side * 0.075 * b, 0.05, z];
      S.push(limb(hip, knee, 0.052 * b, 0.044 * b, d, 10));
      S.push(limb(knee, ankle, 0.044 * b, 0.034 * b, d, 10));
      S.push(ellipsoid([0.04 * b, 0.075 * b * 0.5, 0.075], d, { pos: [ankle[0], 0.03, ankle[2] - 0.025] }, 10, 6));
      // knee cop / greave ridge
      S.push(ellipsoid([0.05 * b, 0.045, 0.045], d, { pos: [knee[0], knee[1], knee[2] - 0.02] }, 10, 6));
      if (fine) {
        // greave straps, boot cuff, thigh band and a rivet on the knee cop
        S.push(bandAround(knee, ankle, 0.35, 0.043 * b, 0.0055), bandAround(knee, ankle, 0.72, 0.038 * b, 0.0055));
        S.push(bandAround(knee, ankle, 0.93, 0.037 * b, 0.007));
        S.push(bandAround(hip, knee, 0.62, 0.05 * b, 0.005));
        S.push(stud([knee[0], knee[1] + 0.004, knee[2] - 0.064], 0.009, 0.6));
        for (const s of [1, -1]) S.push(stud([knee[0] + s * 0.03 * b, knee[1] + 0.02, knee[2] - 0.05], 0.0055, 0.6, s * 0.6));
      }
    }
    if (o.skirt) {
      S.push(
        lathe([[0.118 * b, 0.62], [0.13 * b, 0.55], [0.155 * b, 0.42], [0.165 * b, 0.36], [0.15 * b, 0.355]], d, 22, { scale: [1, 1, 0.82] }),
      );
      if (fine) {
        // chain-mail rows: offset rings of links over the skirt, a rolled hem and a belt of plates
        const rAt = (y: number) => (y > 0.55 ? 0.13 + ((y - 0.55) / 0.07) * -0.012 : y > 0.42 ? 0.155 - ((y - 0.42) / 0.13) * 0.025 : 0.165 - ((y - 0.36) / 0.06) * 0.01) * b;
        let row = 0;
        for (let y = 0.375; y < 0.6; y += 0.03, row++) {
          const n = Math.round(30 * rAt(y) / 0.15);
          for (let i = 0; i < n; i++) {
            const a = ((i + (row % 2) * 0.5) / n) * Math.PI * 2;
            const r = rAt(y) + 0.003;
            S.push(link(Math.sin(a) * r, y, Math.cos(a) * r * 0.82, a, 0.0095));
          }
        }
        S.push(torus(0.162 * b, 0.0065, { k: 1 }, Math.PI * 2, { rot: [Math.PI / 2, 0, 0], scale: [1, 0.82, 1], pos: [0, 0.358, 0] }));
      }
    }
  } else if (o.lower === 'seated') {
    // astride a horse: thighs forward and outward, shins down the flanks
    for (const side of [1, -1] as const) {
      const hip: V3 = [side * 0.07 * b, HIP_Y, 0];
      const knee: V3 = [side * 0.15 * b, 0.4, -0.12];
      const ankle: V3 = [side * 0.16 * b, 0.2, -0.04];
      S.push(limb(hip, knee, 0.055 * b, 0.045 * b, d, 10));
      S.push(limb(knee, ankle, 0.045 * b, 0.035 * b, d, 10));
      S.push(ellipsoid([0.04, 0.035, 0.075], d, { pos: [ankle[0], ankle[1] - 0.02, ankle[2] - 0.03] }, 8, 5));
    }
  } else {
    // robe or gown flaring to the floor
    const flare = o.lower === 'gown' ? 0.26 : 0.22;
    S.push(
      lathe(
        [
          [0.0, 0.0],
          [flare * b, 0.0],
          [flare * b * 1.02, 0.03],
          [flare * 0.86 * b, 0.18],
          [0.16 * b, 0.4],
          [0.12 * b, 0.6],
          [0.11 * b, 0.63],
        ],
        d,
        28,
        { scale: [1, 1, 0.86] },
      ),
    );
    // vertical folds
    for (const a of [-0.6, -0.25, 0.25, 0.6]) {
      S.push(
        sweep(
          [
            [Math.sin(a) * flare * 0.98 * b, 0.02, -Math.cos(a) * flare * 0.84 * b],
            [Math.sin(a) * 0.16 * b, 0.35, -Math.cos(a) * 0.135 * b],
            [Math.sin(a) * 0.11 * b, 0.6, -Math.cos(a) * 0.09 * b],
          ],
          (t) => 0.016 * (1 - t * 0.6),
          d,
          6,
          5,
        ),
      );
    }
    if (fine) {
      // finer secondary folds between the big ones, each with a slight wave
      for (const a of [-0.95, -0.42, -0.08, 0.08, 0.42, 0.95, 1.6, 2.2, 2.8, -1.6, -2.2]) {
        const w = (y: number) => Math.sin(y * 18 + a * 5) * 0.008;
        S.push(
          sweep(
            [0.03, 0.2, 0.38, 0.55].map((y) => {
              const r = (y < 0.18 ? flare * 0.95 - y * 0.6 * flare : y < 0.4 ? flare * 0.86 - ((y - 0.18) / 0.22) * (flare * 0.86 - 0.16) : 0.16 - ((y - 0.4) / 0.2) * 0.04) * b;
              return [Math.sin(a + w(y)) * r, y, -Math.cos(a + w(y)) * r * 0.86] as V3;
            }),
            (t) => 0.009 * (1 - t * 0.7),
            { k: 1 },
            8,
            4,
          ),
        );
      }
      // embroidered hem: a rolled border with a bead row above it
      S.push(torus(flare * 1.0 * b, 0.009, { k: 1 }, Math.PI * 2, { rot: [Math.PI / 2, 0, 0], scale: [1, 0.86, 1], pos: [0, 0.03, 0] }));
      S.push(...studRing(40, flare * 0.975 * b, 0.058, 0.0062, { zScale: 0.86 }));
      // front orphrey bands down the robe, with a jewel stud every few centimetres
      for (const s of [1, -1]) {
        S.push(cord([[s * 0.03 * b, 0.6, -0.1 * b], [s * 0.04 * b, 0.4, -0.145 * b], [s * 0.05 * b, 0.18, -flare * 0.78 * b], [s * 0.055 * b, 0.04, -flare * 0.87 * b]], 0.006, d));
      }
      for (let y = 0.1; y < 0.58; y += 0.07) {
        const t = (y - 0.04) / 0.56;
        S.push(stud([0, y, -(flare * 0.87 * (1 - t) + 0.1 * t) * b - 0.004], 0.0085, 0.5));
      }
    }
  }

  // ---- torso
  const lean = o.pose.lean ?? 0;
  const torso = lathe(
    [
      [0.0, 0.47],
      [0.112 * b, 0.48],
      [0.12 * b, 0.55],
      [0.104 * b, 0.62],
      [0.118 * b, 0.69],
      [0.13 * b, 0.76],
      [0.12 * b, 0.8],
      [0.07, 0.83],
      [0.045, 0.845],
      [0.0, 0.85],
    ],
    d,
    22,
    { scale: [1, 1, 0.72], rot: [-lean, 0, 0] },
  );
  S.push(torso);
  S.push(torus(0.112 * b, 0.014, d, Math.PI * 2, { rot: [Math.PI / 2, 0, 0], scale: [1, 0.74, 1], pos: [0, 0.6, 0] })); // belt
  S.push(ellipsoid([0.028, 0.02, 0.012], d, { pos: [0, 0.6, -0.085] }, 8, 4)); // buckle
  if (fine) {
    // belt studs, a buckle frame and a pouch; on the chest, a ridge and two plate lines with rivets
    S.push(...studRing(14, 0.112 * b + 0.012, 0.6, 0.0055, { zScale: 0.74, from: 0.5, to: Math.PI * 2 - 0.5 }));
    S.push(torus(0.026, 0.004, { k: 1 }, Math.PI * 2, { pos: [0, 0.6, -0.093], scale: [1.15, 0.85, 1] }));
    S.push(box(0.004, 0.034, 0.006, { pos: [0, 0.6, -0.097] }));
    S.push(roundedBox(0.045, 0.05, 0.022, 0.008, { k: 1 }, { pos: [0.07 * b, 0.565, -0.07 * b], rot: [0, 0.45, 0] }));
    if (o.lower === 'legs' || o.lower === 'seated') {
      S.push(cord([[0, 0.79, -0.087 * b], [0, 0.73, -0.096 * b], [0, 0.66, -0.083 * b], [0, 0.625, -0.078 * b]], 0.0045, d));
      for (const y of [0.665, 0.72]) {
        const r = (y < 0.69 ? 0.11 + ((y - 0.62) / 0.07) * 0.014 : 0.118 + ((y - 0.69) / 0.07) * 0.012) * b;
        S.push(torus(r + 0.002, 0.0035, { k: 1 }, Math.PI * 0.9, { rot: [Math.PI / 2, 0, Math.PI * 1.05], scale: [1, 0.72, 1], pos: [0, y, 0] }));
        S.push(...studRing(6, r + 0.004, y + 0.012, 0.0045, { zScale: 0.72, from: Math.PI - 1.2, to: Math.PI + 1.2 }));
      }
    } else {
      // a stole crossing the chest and a corded girdle
      for (const s of [1, -1]) S.push(cord([[s * 0.05, 0.83, -0.05], [s * 0.07 * b, 0.74, -0.09 * b], [s * 0.05 * b, 0.64, -0.08 * b], [s * 0.035 * b, 0.6, -0.09 * b]], 0.0065, d));
    }
  }

  // ---- arms
  const shoulders: Record<1 | -1, V3> = { 1: [0.148 * b, SHOULDER_Y, 0], [-1]: [-0.148 * b, SHOULDER_Y, 0] };
  for (const side of [1, -1] as const) {
    const sh = shoulders[side];
    const hand = side > 0 ? o.pose.rHand : o.pose.lHand;
    const el = (side > 0 ? o.pose.rElbow : o.pose.lElbow) ?? elbowFor(sh, hand, side);
    S.push(limb(sh, el, 0.042 * b, 0.035 * b, d, 9));
    S.push(limb(el, hand, 0.035 * b, 0.028 * b, d, 9));
    S.push(ellipsoid([0.032, 0.034, 0.032], d, { pos: hand }, 8, 6)); // fist / gauntlet
    S.push(ellipsoid([0.04 * b, 0.036, 0.04], d, { pos: el }, 8, 5)); // elbow cop
    if (fine) {
      // vambrace straps, a cuff at the wrist, a band on the upper arm
      S.push(bandAround(el, hand, 0.38, 0.034 * b, 0.0045), bandAround(el, hand, 0.7, 0.031 * b, 0.0045));
      S.push(bandAround(el, hand, 0.9, 0.031 * b, 0.0065));
      S.push(bandAround(sh, el, 0.6, 0.039 * b, 0.0045));
    }
  }
  if (o.pauldrons !== 'none') {
    for (const side of [1, -1] as const) {
      const [x, y, z] = shoulders[side];
      S.push(dome(0.068 * b, d, Math.PI * 0.55, { pos: [x * 1.04, y + 0.008, z], rot: [0, 0, -side * 0.5] }, [1, 0.75, 1]));
      if (fine) {
        // two overlapping lames below the cop, and a rim of rivets
        for (const [i, s] of [[1, 0.9], [2, 0.8]] as const) {
          S.push(dome(0.068 * b * s, { k: 1 }, Math.PI * 0.42, { pos: [x * (1.04 + i * 0.07), y - i * 0.022, z], rot: [0, 0, -side * (0.62 + i * 0.12)] }, [1, 0.6, 1.05]));
        }
        const rim = studRing(9, 0.067 * b, 0, 0.0048, { from: -Math.PI * 0.8, to: Math.PI * 0.8, flat: 0.7 });
        for (const g of rim) S.push(place(g, { scale: [1, 0.75, 1], rot: [0, 0, -side * 0.5], pos: [x * 1.04, y + 0.008 + 0.01, z] }));
      }
      if (o.pauldrons === 'spiked') {
        for (let i = 0; i < 3; i++) {
          S.push(
            cone(0.016, 0.075, d, { pos: [x * 1.15 + side * 0.02, y + 0.05 + i * 0.006, z - 0.03 + i * 0.03], rot: [0, 0, -side * (0.7 + i * 0.12)] }, 5),
          );
        }
      }
    }
  }

  // ---- cape over the back
  if (o.cape) {
    S.push(
      shell(
        [
          [0.06, 0.835],
          [0.16 * b, 0.8],
          [0.18 * b, 0.66],
          [0.21 * b, 0.4],
          [0.25 * b, 0.12],
          [0.27 * b, 0.01],
        ],
        d,
        0.014,
        -1.35,
        2.7,
        22,
        { scale: [1, 1, 0.9] },
      ),
    );
    if (fine) {
      // brooches at the clasp with a hanging chain, a hem border and deep folds down the back
      for (const s of [1, -1]) {
        S.push(stud([s * 0.105 * b, 0.805, -0.07 * b], 0.017, 0.45));
        S.push(torus(0.018, 0.0035, { k: 1 }, Math.PI * 2, { pos: [s * 0.105 * b, 0.805, -0.074 * b] }));
      }
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        S.push(link((t - 0.5) * 0.19 * b, 0.795 - Math.sin(t * Math.PI) * 0.045, -0.085 * b - Math.sin(t * Math.PI) * 0.012, i % 2 ? Math.PI / 2 : 0, 0.0065));
      }
      const hem: V3[] = [];
      for (let i = 0; i <= 14; i++) {
        const a = -1.35 + (2.7 * i) / 14;
        hem.push([Math.sin(a) * 0.272 * b, 0.016, Math.cos(a) * 0.272 * b * 0.9]);
      }
      S.push(cord(hem, 0.008, d));
      for (const a of [-0.75, -0.25, 0.25, 0.75]) {
        S.push(
          sweep(
            [[0.165 * b, 0.78], [0.19 * b, 0.6], [0.22 * b, 0.35], [0.26 * b, 0.06]].map(([r, y]) => [Math.sin(a) * (r! + 0.008), y!, Math.cos(a) * (r! + 0.008) * 0.9] as V3),
            (t) => 0.006 + t * 0.008,
            { k: 1 },
            8,
            4,
          ),
        );
      }
    }
  }

  // ---- head and neck
  S.push(cylinder(0.034, 0.04, 0.06, d, { pos: [0, 0.845, 0] }, 8));
  const face = o.helmet === 'hood' ? null : ellipsoid([0.062, 0.074, 0.068], d, { pos: HEAD }, 14, 10);
  if (face) S.push(face);
  if (o.beard) {
    S.push(
      sweep(
        [
          [0, 0.865, -0.05],
          [0, 0.83, -0.06],
          [0, 0.79, -0.05],
        ],
        (t) => 0.04 * (1 - t * 0.6),
        d,
        5,
        8,
        { scale: [1.15, 1, 1] },
      ),
    );
    if (fine) {
      // carved strands, a moustache and two bands binding the beard
      for (const s of [-1, -0.5, 0, 0.5, 1]) {
        S.push(cord([[s * 0.03, 0.866, -0.072], [s * 0.034, 0.83, -0.088], [s * 0.022, 0.795, -0.074]], 0.0045, d));
      }
      for (const s of [1, -1]) S.push(sweep([[0, 0.873, -0.071], [s * 0.025, 0.869, -0.071], [s * 0.042, 0.856, -0.06]], (t) => 0.007 * (1 - t * 0.6), { k: 1 }, 5, 5));
      S.push(torus(0.03, 0.005, { k: 1 }, Math.PI * 2, { rot: [Math.PI / 2 + 0.2, 0, 0], scale: [1.1, 1, 1], pos: [0, 0.815, -0.062] }));
      S.push(torus(0.022, 0.005, { k: 1 }, Math.PI * 2, { rot: [Math.PI / 2 + 0.4, 0, 0], scale: [1.1, 1, 1], pos: [0, 0.797, -0.052] }));
    }
  }
  if (o.hair) {
    S.push(
      shell([[0.06, 0.93], [0.068, 0.88], [0.07, 0.8], [0.085, 0.7]], d, 0.012, -1.4, 2.8, 16, { pos: [0, 0, 0.005] }),
    );
    if (fine) {
      // two plaited braids over the shoulders (beads of alternating size) and strands down the back
      for (const s of [1, -1]) {
        for (let i = 0; i < 11; i++) {
          const t = i / 10;
          S.push(stud([s * (0.065 + t * 0.03), 0.86 - t * 0.17, -0.035 - t * 0.04], 0.0125 - t * 0.004 + (i % 2) * 0.002, 0.8, s * 0.3));
        }
        S.push(torus(0.009, 0.003, { k: 1 }, Math.PI * 2, { rot: [Math.PI / 2, 0, 0], pos: [s * 0.095, 0.685, -0.075] }));
      }
      for (const a of [-1.0, -0.6, -0.2, 0.2, 0.6, 1.0]) {
        S.push(cord([[0.065, 0.9], [0.072, 0.84], [0.077, 0.77], [0.09, 0.7]].map(([r, y]) => [Math.sin(a) * (r! + 0.011), y!, Math.cos(a) * (r! + 0.011) + 0.005] as V3), 0.0045, d));
      }
    }
  }
  addParts(out, helmet(o.helmet, d));
  return out;
}

/** Headgear, plus the glowing eyes / visor slit that go with it. */
function helmet(kind: Helmet, d: Detail): Parts {
  const out = emptyParts();
  const S = out.stone;
  const G = out.glow;
  const [hx, hy, hz] = HEAD;
  const eyes = () => {
    for (const s of [1, -1]) G.push(ellipsoid([0.015, 0.009, 0.008], d, { pos: [s * 0.023, hy + 0.008, hz - 0.056] }, 6, 4));
  };
  const visorSlit = () => G.push(ellipsoid([0.045, 0.009, 0.012], d, { pos: [0, hy + 0.012, hz - 0.066] }, 8, 4));
  const fine = isFine(d);

  switch (kind) {
    case 'kettle':
      S.push(dome(0.07, d, Math.PI * 0.55, { pos: [hx, hy + 0.012, hz] }, [1, 1.05, 1]));
      S.push(cylinder(0.118, 0.105, 0.012, d, { pos: [hx, hy + 0.012, hz] }, 18)); // brim
      if (fine) {
        // rolled brim edge, a riveted band round the crown and a ridge over the top
        S.push(torus(0.117, 0.0055, { k: 1 }, Math.PI * 2, { rot: [Math.PI / 2, 0, 0], pos: [hx, hy + 0.007, hz] }));
        S.push(torus(0.07, 0.004, { k: 1 }, Math.PI * 2, { rot: [Math.PI / 2, 0, 0], pos: [hx, hy + 0.026, hz] }));
        S.push(...studRing(12, 0.072, 0.034, 0.0042, { center: [hx, hy, hz] }));
        const ridge: V3[] = [];
        for (let i = 0; i <= 8; i++) {
          const a = -Math.PI / 2 + (Math.PI * i) / 8;
          ridge.push([hx, hy + 0.012 + Math.cos(a) * 0.073 * 1.05, hz + Math.sin(a) * 0.072]);
        }
        S.push(cord(ridge, 0.0045, d));
      }
      eyes();
      break;
    case 'horned':
    case 'great-horned':
    case 'great':
      S.push(cylinder(0.066, 0.066, 0.1, d, { pos: [hx, hy - 0.005, hz] }, 14));
      S.push(dome(0.066, d, Math.PI / 2, { pos: [hx, hy + 0.045, hz] }));
      S.push(cylinder(0.068, 0.068, 0.01, d, { pos: [hx, hy + 0.02, hz] }, 14)); // brow band
      if (fine) {
        // a riveted brow band, a cross-bar down the faceplate and breathing holes below the slit
        S.push(...studRing(14, 0.069, 0.021, 0.0042, { center: [hx, hy, hz] }));
        S.push(box(0.012, 0.075, 0.008, { pos: [hx, hy - 0.025, hz - 0.066] }));
        for (const s of [1, -1]) {
          for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 2; j++) {
              const x = s * (0.017 + i * 0.011);
              const a = Math.asin(x / 0.066);
              S.push(
                place(clean(new THREE.TorusGeometry(0.0032, 0.0014, 3, 6)), { rot: [0, a, 0], pos: [hx + x, hy - 0.022 - j * 0.014, hz - Math.cos(a) * 0.066 - 0.001] }),
              );
            }
          }
        }
        S.push(torus(0.066, 0.004, { k: 1 }, Math.PI * 2, { rot: [Math.PI / 2, 0, 0], pos: [hx, hy - 0.054, hz] }));
      }
      if (kind !== 'great') {
        for (const s of [1, -1]) {
          S.push(
            sweep(
              [
                [s * 0.06, hy + 0.04, hz],
                [s * 0.11, hy + 0.07, hz + 0.01],
                [s * 0.13, hy + 0.13, hz - 0.005],
                [s * 0.115, hy + 0.17, hz - 0.02],
              ],
              (t) => 0.02 * (1 - t * 0.92),
              d,
              8,
              7,
            ),
          );
        }
      } else {
        // plume crest
        S.push(sweep([[0, hy + 0.1, hz - 0.02], [0, hy + 0.13, hz + 0.04], [0, hy + 0.09, hz + 0.11]], (t) => 0.018 * (1 - t * 0.5), d, 6, 6));
      }
      visorSlit();
      break;
    case 'mitre': {
      const shape: [number, number][] = [
        [-0.064, 0],
        [0.064, 0],
        [0.06, 0.1],
        [0.04, 0.17],
        [0, 0.21],
        [-0.04, 0.17],
        [-0.06, 0.1],
      ];
      S.push(extrude(shape, 0.11, d, { pos: [hx, hy + 0.025, hz] }, 0.008));
      S.push(cylinder(0.066, 0.066, 0.026, d, { pos: [hx, hy + 0.035, hz] }, 14));
      S.push(extrude([[-0.005, 0], [0.005, 0], [0.005, 0.15], [-0.005, 0.15]], 0.002, d, { pos: [hx, hy + 0.04, hz - 0.062] }, 0)); // orphrey
      if (fine) {
        // a raised cross on the front, jewels round the band and a beaded edge up the peak
        S.push(box(0.008, 0.06, 0.006, { pos: [hx, hy + 0.15, hz - 0.058] }), box(0.04, 0.008, 0.006, { pos: [hx, hy + 0.16, hz - 0.058] }));
        S.push(stud([hx, hy + 0.16, hz - 0.062], 0.0065, 0.6));
        S.push(...studRing(10, 0.067, 0.035, 0.0055, { center: [hx, hy, hz], flat: 0.5 }));
        for (const [i, [x, y]] of shape.entries()) {
          if (i < 2) continue;
          for (const z of [-0.056, 0.056]) S.push(stud([hx + x * 0.98, hy + 0.025 + y, hz + z], 0.0048, 1));
        }
      }
      eyes();
      break;
    }
    case 'hood': {
      // A deep hood with a faceless void and two burning eyes.
      S.push(
        shell(
          [
            [0.0, 0.99],
            [0.05, 0.98],
            [0.08, 0.93],
            [0.09, 0.86],
            [0.12, 0.8],
            [0.15, 0.78],
          ],
          d,
          0.012,
          -2.6,
          5.2,
          18,
        ),
      );
      S.push(ellipsoid([0.05, 0.06, 0.03], d, { pos: [hx, hy, hz + 0.01] }, 10, 8)); // shadowed void (back of hood)
      for (const s of [1, -1]) G.push(ellipsoid([0.012, 0.008, 0.006], d, { pos: [s * 0.022, hy + 0.01, hz - 0.035] }, 6, 4));
      break;
    }
    case 'crown':
    case 'spiked-crown': {
      const spiky = kind === 'spiked-crown';
      S.push(cylinder(0.072, 0.066, 0.035, d, { pos: [hx, hy + 0.05, hz] }, 16));
      S.push(
        ...ring(spiky ? 9 : 7, 0.068, (x, z) => cone(0.013, spiky ? 0.075 : 0.045, d, { pos: [hx + x, hy + 0.067 + (spiky ? 0.037 : 0.022), hz + z] }, 4)),
      );
      // gem at the front
      G.push(ellipsoid([0.011, 0.013, 0.006], d, { pos: [hx, hy + 0.052, hz - 0.071] }, 6, 4));
      if (fine) {
        // beaded rims, cabochons round the band, balls on the points and (plain crown) arches with an orb
        for (const y of [0.034, 0.066]) S.push(...studRing(spiky ? 26 : 24, y < 0.05 ? 0.072 : 0.068, y, 0.0033, { center: [hx, hy, hz], flat: 1 }));
        S.push(...studRing(spiky ? 8 : 6, 0.071, 0.05, 0.0068, { center: [hx, hy, hz], flat: 0.5, from: Math.PI / (spiky ? 4 : 3), to: Math.PI * 2 - Math.PI / (spiky ? 4 : 3) + 1e-9 }));
        if (!spiky) {
          S.push(...ring(7, 0.068, (x, z) => stud([hx + x, hy + 0.067 + 0.047, hz + z], 0.0065, 1)));
          for (const a of [0, Math.PI / 2]) {
            const arch: V3[] = [];
            for (let i = 0; i <= 8; i++) {
              const t = -Math.PI / 2 + (Math.PI * i) / 8;
              arch.push([hx + Math.sin(t) * 0.064 * Math.cos(a), hy + 0.068 + Math.cos(t) * 0.06, hz + Math.sin(t) * 0.064 * Math.sin(a)]);
            }
            S.push(cord(arch, 0.0045, d));
          }
          S.push(stud([hx, hy + 0.135, hz], 0.012, 1));
          S.push(box(0.005, 0.03, 0.005, { pos: [hx, hy + 0.158, hz] }), box(0.018, 0.005, 0.005, { pos: [hx, hy + 0.162, hz] }));
        } else {
          S.push(...ring(9, 0.068, (x, z) => stud([hx + x, hy + 0.067 + 0.012, hz + z], 0.0058, 0.7)));
        }
      }
      eyes();
      break;
    }
    case 'none':
      eyes();
      break;
  }
  return out;
}

// ------------------------------------------------------------------ held items

export function spear(hand: V3, d: Detail, length = 1.25): Parts {
  const [x, y, z] = hand;
  return {
    stone: [
      cylinder(0.012, 0.012, length, d, { pos: [x, y + length * 0.35 - length / 2 + 0.2, z] }, 6),
      extrude([[0, 0], [0.025, 0.05], [0, 0.13], [-0.025, 0.05]], 0.01, d, { pos: [x, y + length * 0.35 + 0.2, z] }, 0.004),
    ],
    glow: [],
  };
}

export function halberd(hand: V3, d: Detail, length = 1.28): Parts {
  const [x, y, z] = hand;
  const top = y + length * 0.35 + 0.2;
  return {
    stone: [
      cylinder(0.013, 0.013, length, d, { pos: [x, top - length / 2, z] }, 6),
      // axe blade facing outward
      extrude([[0, 0], [0.09, -0.03], [0.11, 0.06], [0.08, 0.13], [0, 0.1]], 0.012, d, { pos: [x + 0.01, top - 0.16, z], rot: [0, 0, 0] }, 0.004),
      // back hook
      extrude([[0, 0], [-0.06, 0.03], [0, 0.045]], 0.01, d, { pos: [x - 0.01, top - 0.1, z] }, 0.003),
      cone(0.018, 0.1, d, { pos: [x, top + 0.05, z] }, 4),
    ],
    glow: [],
  };
}

/**
 * Round shield on the left arm. Its face points along -x turned by `yaw` about y
 * (negative yaw turns it toward the front).
 */
export function roundShield(center: V3, d: Detail, r = 0.14, studs = false, yaw = -0.5): Parts {
  const axis: V3 = [-Math.cos(yaw), 0, Math.sin(yaw)];
  const at = (k: number): V3 => [center[0] + axis[0] * k, center[1], center[2] + axis[2] * k];
  const stone = [
    cylinder(r, r, 0.022, d, { pos: center, rot: [0, yaw, Math.PI / 2] }, 20),
    torus(r, 0.012, d, Math.PI * 2, { pos: at(0.004), rot: [0, yaw - Math.PI / 2, 0] }),
    dome(0.042, d, Math.PI / 2, { pos: at(0.011), rot: [0, yaw, Math.PI / 2] }),
  ];
  if (studs) {
    stone.push(
      ...ring(8, r * 0.78, (u, v) => {
        // ring in the shield plane: u along y, v along the in-plane horizontal
        const h: V3 = [Math.sin(yaw), 0, Math.cos(yaw)];
        return ellipsoid([0.011, 0.011, 0.011], d, { pos: [at(0.014)[0] + h[0] * v, center[1] + u, at(0.014)[2] + h[2] * v] }, 5, 3);
      }),
    );
  }
  return { stone, glow: [] };
}

/** Pointed kite shield on the left arm. */
export function kiteShield(center: V3, d: Detail, scale = 1, yaw = -0.3): Parts {
  const s = scale;
  return {
    stone: [
      extrude(
        [
          [-0.09 * s, 0.1 * s],
          [0.09 * s, 0.1 * s],
          [0.085 * s, -0.02 * s],
          [0.05 * s, -0.12 * s],
          [0, -0.2 * s],
          [-0.05 * s, -0.12 * s],
          [-0.085 * s, -0.02 * s],
        ],
        0.02,
        d,
        { pos: center, rot: [0, yaw - Math.PI / 2, 0] },
        0.006,
      ),
      // raised cross
      ...[
        [0.012 * s, 0.2 * s],
        [0.13 * s, 0.012 * s],
      ].map(([w, h]) => extrude([[-w! / 2, -h! / 2], [w! / 2, -h! / 2], [w! / 2, h! / 2], [-w! / 2, h! / 2]], 0.006, d, { pos: [center[0] - Math.cos(yaw) * 0.014, center[1] + 0.01 * s, center[2] + Math.sin(yaw) * 0.014], rot: [0, yaw - Math.PI / 2, 0] }, 0)),
    ],
    glow: [],
  };
}

export function sword(hilt: V3, d: Detail, length = 0.55, dir: V3 = [0, -1, 0], width = 0.035): Parts {
  // Build pointing down -y from the hilt, then rotate to `dir`.
  const blade = extrude(
    [
      [-width / 2, 0],
      [width / 2, 0],
      [width / 2, -length * 0.85],
      [0, -length],
      [-width / 2, -length * 0.85],
    ],
    0.01,
    d,
    {},
    0.003,
  );
  const guard = place(cylinder(0.012, 0.012, width * 4.2, d, {}, 6), { rot: [0, 0, Math.PI / 2] });
  const grip = cylinder(0.011, 0.011, 0.09, d, { pos: [0, 0.045, 0] }, 6);
  const pommel = ellipsoid([0.02, 0.02, 0.02], d, { pos: [0, 0.1, 0] }, 6, 4);
  const parts = [blade, guard, grip, pommel];
  // rotate (0,-1,0) to dir
  const from = [0, -1, 0];
  const n = Math.hypot(...dir);
  const to = dir.map((v) => v / n);
  const axis: V3 = [from[1]! * to[2]! - from[2]! * to[1]!, from[2]! * to[0]! - from[0]! * to[2]!, from[0]! * to[1]! - from[1]! * to[0]!];
  const angle = Math.acos(Math.max(-1, Math.min(1, -to[1]!)));
  const al = Math.hypot(...axis);
  for (const g of parts) {
    if (al > 1e-6) {
      const q = quatAxis(axis.map((v) => v / al) as V3, angle);
      g.applyQuaternion(q);
    }
    g.translate(...hilt);
  }
  return { stone: parts, glow: [] };
}

function quatAxis(axis: V3, angle: number) {
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis), angle);
}

export function scepter(hand: V3, d: Detail, mace = false, length = 0.4): Parts {
  const [x, y, z] = hand;
  const top = y + length * 0.6;
  const stone = [cylinder(0.011, 0.013, length, d, { pos: [x, y + length * 0.1, z] }, 6), torus(0.02, 0.007, d, Math.PI * 2, { pos: [x, top - 0.02, z], rot: [Math.PI / 2, 0, 0] })];
  const glow: THREE.BufferGeometry[] = [];
  if (mace) {
    stone.push(ellipsoid([0.038, 0.038, 0.038], d, { pos: [x, top + 0.025, z] }, 8, 6));
    for (const [ax, ay] of [
      [0, 0],
      [Math.PI / 2, 0],
      [0, Math.PI / 2],
      [Math.PI, 0],
      [-Math.PI / 2, 0],
      [0, -Math.PI / 2],
    ]) {
      stone.push(cone(0.012, 0.05, d, { pos: [x, top + 0.025, z], rot: [ax!, 0, ay!] }, 4));
    }
  } else {
    stone.push(ellipsoid([0.026, 0.03, 0.026], d, { pos: [x, top + 0.02, z] }, 8, 6));
    glow.push(ellipsoid([0.013, 0.016, 0.013], d, { pos: [x, top + 0.058, z] }, 6, 4));
    stone.push(...ring(4, 0.026, (rx, rz) => cone(0.008, 0.03, d, { pos: [x + rx, top + 0.04, z + rz] }, 4)));
  }
  return { stone, glow };
}

/** Bishop's crozier: a staff with a spiral crook (jagged and thorny for black). */
export function crozier(hand: V3, d: Detail, jagged = false, length = 1.05): Parts {
  const [x, y, z] = hand;
  const top = y + length * 0.42;
  const stone = [cylinder(0.012, 0.014, length, d, { pos: [x, top - length / 2, z] }, 6)];
  const curl: V3[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 1.5;
    const r = 0.06 * (1 - i / 16);
    curl.push([x, top + 0.04 + Math.sin(a) * r + (i === 0 ? -0.04 : 0), z - 0.0 + (1 - Math.cos(a)) * r * -1]);
  }
  stone.push(sweep(curl, (t) => 0.013 * (1 - t * 0.5), d, 12, 6));
  if (jagged) {
    for (let i = 1; i < curl.length; i += 2) {
      const [cx, cy, cz] = curl[i]!;
      stone.push(cone(0.01, 0.045, d, { pos: [cx, cy + 0.02, cz - 0.01], rot: [-0.6 - i * 0.2, 0, 0] }, 4));
    }
  }
  stone.push(ellipsoid([0.022, 0.02, 0.022], d, { pos: [x, top - 0.01, z] }, 6, 4)); // knop
  return { stone, glow: [ellipsoid([0.01, 0.012, 0.01], d, { pos: [x, top + 0.04, z - 0.06] }, 6, 4)] };
}

export function book(center: V3, d: Detail): Parts {
  return {
    stone: [
      extrude([[-0.06, -0.045], [0.06, -0.045], [0.06, 0.045], [-0.06, 0.045]], 0.022, d, { pos: center, rot: [-0.9, 0.3, 0] }, 0.004),
    ],
    glow: [],
  };
}

export { merge, mirrorX };
