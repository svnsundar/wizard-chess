import type { Color, Square } from '../../engine/types';
import { squareToWorld } from '../../scene/coords';

/** A statue's full visual pose: where it stands and how it leans. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** Eye glow override while driven (attacking, bracing). */
  glow?: number;
  /** Animation clip a real model should play meanwhile (walk / attack / hit / die). */
  clip?: 'walk' | 'attack' | 'hit' | 'die';
  /** Uniform scale (a promoted piece re-forming). */
  scale?: number;
}

/**
 * Poses the choreography is currently driving, by actor id. While an actor has an entry
 * the renderer shows exactly that; otherwise it eases the statue to rest on its square.
 */
export const poses = new Map<string, Pose>();

/** Statues that have broken apart or fallen away this sequence: no longer drawn. */
export const hidden = new Set<string>();

/**
 * After a game ends: statues that keep a pose until the next game (a king kneeling with
 * its sword laid down) and statues that have fallen for good (a checkmated king). Unlike
 * `poses` and `hidden` these outlive the sequence; they are cleared on new game / undo.
 */
export const endPoses = new Map<string, Pose>();
export const fallen = new Set<string>();

export function clearEnding(): void {
  endPoses.clear();
  fallen.clear();
}

/** Where every statue was actually drawn last frame (written by the renderer). */
export const drawn = new Map<string, Pose>();

export const facing = (c: Color) => (c === 'w' ? 0 : Math.PI);

export function restPose(square: Square, color: Color): Pose {
  const [x, z] = squareToWorld(square);
  return { x, y: 0, z, yaw: facing(color), pitch: 0, roll: 0 };
}

/** Start a driven pose from wherever the statue is on screen right now. */
export function takePose(id: string, square: Square, color: Color): Pose {
  const from = drawn.get(id) ?? restPose(square, color);
  const p = { ...from };
  poses.set(id, p);
  return p;
}
