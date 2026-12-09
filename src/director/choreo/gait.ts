import type { PieceType, Square } from '../../engine/types';
import { squareToWorld } from '../../scene/coords';

/**
 * How each statue travels. Pure maths, no timing engine: the sequences turn these
 * plans into GSAP timelines, and the tests check them directly.
 */
export type Gait = 'stride' | 'stomp' | 'glide' | 'leap';

export function gaitFor(piece: PieceType): Gait {
  switch (piece) {
    case 'n':
      return 'leap'; // the horse rears and leaps the L
    case 'r':
      return 'stomp'; // the tower hops and slams down, the board trembles
    case 'b':
    case 'q':
      return 'glide'; // long robes: a grinding stone-on-stone slide
    default:
      return 'stride'; // pawns and kings: heavy rocking stone strides
  }
}

export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface TravelPlan {
  gait: Gait;
  /** Board distance in squares along the travelled path. */
  distance: number;
  /** Duration at speed 1, in ms. */
  duration: number;
  /** Normalised times (0..1) of each footfall / landing. */
  footfalls: number[];
  /** Height of each hop for stride/stomp, peak height for a leap. */
  lift: number;
  /** Position along the path for eased progress p in 0..1. */
  at(p: number): Point;
}

const STEP = { stride: 0.5, stomp: 0.75 };
const STEP_MS = { stride: 290, stomp: 430 };

/** The corner of a knight's L: the two-square leg first, then the one-square leg. */
export function knightCorner(from: Square, to: Square): Square {
  const df = to.charCodeAt(0) - from.charCodeAt(0);
  const dr = to.charCodeAt(1) - from.charCodeAt(1);
  return Math.abs(df) === 2
    ? (`${String.fromCharCode(from.charCodeAt(0) + df)}${from[1]}` as Square)
    : (`${from[0]}${String.fromCharCode(from.charCodeAt(1) + dr)}` as Square);
}

export interface TravelEnds {
  /** Start somewhere other than the centre of `from` (world x/z). */
  start?: { x: number; z: number };
  /** Stop somewhere other than the centre of `to`, e.g. one step short of a victim. */
  end?: { x: number; z: number };
}

export function planTravel(piece: PieceType, from: Square, to: Square, ends: TravelEnds = {}): TravelPlan {
  const gait = gaitFor(piece);
  const [fx, fz] = ends.start ? [ends.start.x, ends.start.z] : squareToWorld(from);
  const [tx, tz] = ends.end ? [ends.end.x, ends.end.z] : squareToWorld(to);
  const straight = Math.hypot(tx - fx, tz - fz);
  const lerp = (p: number): Point => ({ x: fx + (tx - fx) * p, y: 0, z: fz + (tz - fz) * p });

  if (gait === 'leap') {
    // A quadratic Bezier bent toward the L's corner, with a high arc.
    const [cx, cz] = squareToWorld(knightCorner(from, to));
    const peak = 1.35;
    return {
      gait,
      distance: 3,
      duration: 820,
      footfalls: [1],
      lift: peak,
      at(p) {
        const u = 1 - p;
        // pull the control point halfway from the midpoint to the corner: a gentle L bend
        const mx = (fx + tx) / 2;
        const mz = (fz + tz) / 2;
        const kx = mx + (cx - mx) * 0.9;
        const kz = mz + (cz - mz) * 0.9;
        return {
          x: u * u * fx + 2 * u * p * kx + p * p * tx,
          z: u * u * fz + 2 * u * p * kz + p * p * tz,
          y: 4 * peak * p * (1 - p),
        };
      },
    };
  }

  if (gait === 'glide') {
    return {
      gait,
      distance: straight,
      duration: 480 + straight * 300,
      footfalls: [],
      lift: 0,
      at: lerp,
    };
  }

  const steps = Math.max(2, Math.round(straight / STEP[gait]));
  return {
    gait,
    distance: straight,
    duration: steps * STEP_MS[gait] + 120,
    footfalls: Array.from({ length: steps }, (_, i) => (i + 1) / steps),
    lift: gait === 'stomp' ? 0.13 : 0.055,
    at: lerp,
  };
}

/** Facing angle (about y) that points a piece from one point toward another. */
export function yawToward(fx: number, fz: number, tx: number, tz: number): number {
  return Math.atan2(-(tx - fx), -(tz - fz));
}

/** Shortest signed angle from a to b. */
export function angleDelta(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

/**
 * The rocking of one stone stride, for s in 0..1 within a step: the statue tilts onto
 * one side, lifts a little, and thuds down. `side` alternates each step.
 */
export function strideRock(s: number, side: 1 | -1, lift: number, heavy: boolean) {
  const arc = Math.sin(Math.PI * s);
  return {
    y: arc * lift,
    roll: side * arc * (heavy ? 0.05 : 0.085),
    pitch: (heavy ? 0.03 : 0.05) * arc,
  };
}
