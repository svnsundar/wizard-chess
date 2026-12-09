import type { Color, PieceType } from '../../engine/types';
import { fxBus } from '../../fx/fxBus';
import type { Pose } from './poses';

/**
 * The geometry and blows of a capture. Pure helpers (approach point, knockback path)
 * plus one strike timeline per attacker, built on the attacker's pose.
 *
 * Orientation: a statue's front is local -z. With the renderer's YXZ Euler order a
 * negative pitch tips the top toward the front (a forward lean), a positive pitch
 * leans it back (rearing up, winding up).
 */
export const FORWARD_LEAN = -1;

/** Unit vector a statue with this yaw is facing (world x/z). */
export function forwardOf(yaw: number): { x: number; z: number } {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

/** How far short of its victim each attacker stops to deliver its blow. */
export const STRIKE_GAP: Record<PieceType, number> = { p: 0.64, r: 0.8, n: 0.74, b: 0.68, q: 0.68, k: 0.7 };

export interface XZ {
  x: number;
  z: number;
}

/** Where the attacker stops: one step short of the victim, on the line from its start. */
export function approachPoint(from: XZ, victim: XZ, gap: number): XZ & { travel: number } {
  const dx = victim.x - from.x;
  const dz = victim.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d <= gap + 0.12) return { x: from.x, z: from.z, travel: 0 };
  const k = (d - gap) / d;
  return { x: from.x + dx * k, z: from.z + dz * k, travel: d - gap };
}

/** Outer edge of the board's border (world units from the centre). */
export const BOARD_EDGE = 5.66;

export interface KnockbackPath {
  dir: XZ;
  /** Distance from the victim to just past the board edge. */
  length: number;
  exit: XZ;
  blockers: number;
}

/**
 * Where a knocked-back statue skids. Straight along the blow if that way is clear;
 * otherwise along the clearest board axis that still points away from the attacker,
 * so it doesn't plough through other statues on its way to the edge.
 */
export function knockbackPath(victim: XZ, attacker: XZ, occupied: (x: number, z: number) => boolean): KnockbackPath {
  let bx = victim.x - attacker.x;
  let bz = victim.z - attacker.z;
  const bl = Math.hypot(bx, bz) || 1;
  bx /= bl;
  bz /= bl;
  const candidates: XZ[] = [{ x: bx, z: bz }];
  for (const c of [
    { x: 1, z: 0 },
    { x: -1, z: 0 },
    { x: 0, z: 1 },
    { x: 0, z: -1 },
  ]) {
    if (c.x * bx + c.z * bz > 0.2) candidates.push(c);
  }
  let best: KnockbackPath | null = null;
  let bestScore = Infinity;
  candidates.forEach((dir, i) => {
    const length = distanceToEdge(victim, dir) + 0.25;
    let blockers = 0;
    let last = '';
    for (let s = 0.55; s < length; s += 0.2) {
      const x = victim.x + dir.x * s;
      const z = victim.z + dir.z * s;
      const key = `${Math.round(x)},${Math.round(z)}`;
      if (key !== last && occupied(x, z)) {
        blockers++;
        last = key;
      }
    }
    // the blow's own direction is preferred; fewer statues in the way above all
    const score = blockers * 100 + length + (i === 0 ? 0 : 1.5);
    if (score < bestScore) {
      bestScore = score;
      best = { dir, length, exit: { x: victim.x + dir.x * length, z: victim.z + dir.z * length }, blockers };
    }
  });
  return best!;
}

function distanceToEdge(p: XZ, d: XZ): number {
  const tx = d.x > 1e-6 ? (BOARD_EDGE - p.x) / d.x : d.x < -1e-6 ? (-BOARD_EDGE - p.x) / d.x : Infinity;
  const tz = d.z > 1e-6 ? (BOARD_EDGE - p.z) / d.z : d.z < -1e-6 ? (-BOARD_EDGE - p.z) / d.z : Infinity;
  return Math.min(tx, tz);
}

// -------------------------------------------------------------------- blows

export type StrikeKind = 'stone' | 'metal' | 'magic';

export interface StrikeInfo {
  /** Seconds into the timeline when the blow lands (its end). */
  contact: number;
  /** What the impact sounds and sparks like. */
  kind: StrikeKind;
  /** 0.6..1.4: shake, dust and fling strength. */
  power: number;
  /** Height above the board where the blow lands. */
  hitHeight: number;
}

/**
 * Append the attacker's blow to `tl` (starting at 0) and return when it lands. The
 * attacker is already facing its victim. `fwd(d)` moves the pose along its facing.
 */
export function addStrike(tl: gsap.core.Timeline, piece: PieceType, color: Color, p: Pose): StrikeInfo {
  const f = forwardOf(p.yaw);
  const x0 = p.x;
  const z0 = p.z;
  const at = (d: number) => ({ x: x0 + f.x * d, z: z0 + f.z * d });
  const lean = (a: number) => FORWARD_LEAN * a; // positive a = forward
  const swing = (t: number, heavy = false) => tl.call(() => fxBus.emit({ type: 'swing', x: p.x, z: p.z, heavy }), [], t);

  switch (piece) {
    case 'p': {
      if (color === 'w') {
        // spear thrust: draw back, then drive the spear home
        tl.to(p, { pitch: lean(-0.14), ...at(-0.1), duration: 0.24, ease: 'power2.out' });
        swing(0.24);
        tl.to(p, { pitch: lean(0.2), ...at(0.3), y: 0.02, duration: 0.1, ease: 'power4.in' });
        return { contact: 0.34, kind: 'metal', power: 0.75, hitHeight: 0.8 };
      }
      // overhead halberd chop: rise and rear back, then hack down
      tl.to(p, { pitch: lean(-0.22), y: 0.1, ...at(-0.06), duration: 0.28, ease: 'power2.out' });
      swing(0.28);
      tl.to(p, { pitch: lean(0.34), y: 0, ...at(0.16), duration: 0.11, ease: 'power4.in' });
      return { contact: 0.39, kind: 'metal', power: 0.85, hitHeight: 1.0 };
    }
    case 'r': {
      // the tower rocks back, then topples forward and crushes its victim
      tl.to(p, { pitch: lean(-0.12), y: 0.04, duration: 0.26, ease: 'power2.out' });
      swing(0.3, true);
      tl.to(p, { pitch: lean(1.02), y: 0, ...at(0.22), duration: 0.32, ease: 'power3.in' });
      return { contact: 0.58, kind: 'stone', power: 1.35, hitHeight: 0.9 };
    }
    case 'n': {
      // the horse rears high, then the rider's weapon and the forehooves slam down
      tl.to(p, { pitch: lean(-0.5), y: 0.12, ...at(-0.06), duration: 0.32, ease: 'power2.out' });
      swing(0.32, color === 'b');
      tl.to(p, { pitch: lean(0.22), y: 0, ...at(0.26), duration: 0.12, ease: 'power4.in' });
      return { contact: 0.44, kind: color === 'w' ? 'metal' : 'stone', power: 1.1, hitHeight: 0.7 };
    }
    case 'b': {
      // crozier raised high, then slammed into the ground: a burst of light
      tl.to(p, { y: 0.2, pitch: lean(-0.1), duration: 0.34, ease: 'power2.out' });
      tl.call(() => fxBus.emit({ type: 'charge', x: p.x, z: p.z, color }), [], 0.05);
      tl.to(p, { y: -0.02, pitch: lean(0.14), ...at(0.08), duration: 0.1, ease: 'power4.in' });
      return { contact: 0.44, kind: 'magic', power: 1.05, hitHeight: 0.5 };
    }
    case 'q': {
      // a full spinning sword slash, then the scepter strike
      const yaw0 = p.yaw;
      swing(0.05);
      tl.to(p, { yaw: yaw0 + Math.PI * 2, y: 0.06, duration: 0.42, ease: 'power2.inOut' });
      tl.call(() => fxBus.emit({ type: 'graze', x: x0 + f.x * 0.68, z: z0 + f.z * 0.68 }), [], 0.33);
      tl.to(p, { pitch: lean(-0.12), y: 0.03, duration: 0.14, ease: 'power2.out' });
      swing(0.56);
      tl.to(p, { pitch: lean(0.2), y: 0, ...at(0.22), duration: 0.1, ease: 'power4.in' });
      return { contact: 0.66, kind: 'metal', power: 1.0, hitHeight: 0.9 };
    }
    case 'k': {
      // a two-handed greatsword cleave: twist and wind up, then bring it down
      const yaw0 = p.yaw;
      tl.to(p, { pitch: lean(-0.24), yaw: yaw0 + 0.38, y: 0.05, ...at(-0.06), duration: 0.34, ease: 'power2.out' });
      swing(0.34, true);
      tl.to(p, { pitch: lean(0.32), yaw: yaw0 - 0.16, y: 0, ...at(0.2), duration: 0.12, ease: 'power4.in' });
      return { contact: 0.46, kind: 'metal', power: 1.2, hitHeight: 1.0 };
    }
  }
}
