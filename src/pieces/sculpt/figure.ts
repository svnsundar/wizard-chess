import * as THREE from 'three';
import {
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
  ring,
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

export function figure(o: FigureOpts, d: Detail): Parts {
  const out = emptyParts();
  const S = out.stone;
  const b = o.bulk ?? 1;
  const stride = o.pose.stride ?? 0.05;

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
    }
    if (o.skirt) {
      S.push(
        lathe([[0.118 * b, 0.62], [0.13 * b, 0.55], [0.155 * b, 0.42], [0.165 * b, 0.36], [0.15 * b, 0.355]], d, 22, { scale: [1, 1, 0.82] }),
      );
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
  }
  if (o.pauldrons !== 'none') {
    for (const side of [1, -1] as const) {
      const [x, y, z] = shoulders[side];
      S.push(dome(0.068 * b, d, Math.PI * 0.55, { pos: [x * 1.04, y + 0.008, z], rot: [0, 0, -side * 0.5] }, [1, 0.75, 1]));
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
  }
  if (o.hair) {
    S.push(
      shell([[0.06, 0.93], [0.068, 0.88], [0.07, 0.8], [0.085, 0.7]], d, 0.012, -1.4, 2.8, 16, { pos: [0, 0, 0.005] }),
    );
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

  switch (kind) {
    case 'kettle':
      S.push(dome(0.07, d, Math.PI * 0.55, { pos: [hx, hy + 0.012, hz] }, [1, 1.05, 1]));
      S.push(cylinder(0.118, 0.105, 0.012, d, { pos: [hx, hy + 0.012, hz] }, 18)); // brim
      eyes();
      break;
    case 'horned':
    case 'great-horned':
    case 'great':
      S.push(cylinder(0.066, 0.066, 0.1, d, { pos: [hx, hy - 0.005, hz] }, 14));
      S.push(dome(0.066, d, Math.PI / 2, { pos: [hx, hy + 0.045, hz] }));
      S.push(cylinder(0.068, 0.068, 0.01, d, { pos: [hx, hy + 0.02, hz] }, 14)); // brow band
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
