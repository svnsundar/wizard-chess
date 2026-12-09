import type { CameraPreset } from '../director/sceneStore';
import type { Color } from '../engine/types';

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export const CAMERA_PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'player', label: 'Player' },
  { id: 'isometric', label: 'Isometric' },
  { id: 'top-down', label: 'Tactical' },
  { id: 'cinematic', label: 'Cinematic' },
];

/** Poses from white's side; black's side is the same pose rotated 180° about y. */
const WHITE_POSES: Record<CameraPreset, CameraPose> = {
  player: { position: [0, 6.3, 11.2], target: [0, 0.3, -0.9], fov: 43 },
  isometric: { position: [8.5, 9.5, 8.5], target: [0, 0, 0], fov: 38 },
  'top-down': { position: [0, 17.5, 1.2], target: [0, 0, 0.35], fov: 40 },
  cinematic: { position: [5.5, 2.4, 7.5], target: [0, 0.9, 0], fov: 34 },
};

export function presetPose(preset: CameraPreset, side: Color): CameraPose {
  const p = WHITE_POSES[preset];
  if (side === 'w') return p;
  const flip = ([x, y, z]: [number, number, number]): [number, number, number] => [-x, y, -z];
  return { ...p, position: flip(p.position), target: flip(p.target) };
}

/** The slow broadcast drift: an orbit sway around the board at low height. */
export function cinematicPose(t: number, side: Color): CameraPose {
  const base = side === 'w' ? 0 : Math.PI;
  const angle = base + Math.sin(t * 0.07) * 0.55 + 0.3;
  const radius = 10 + Math.sin(t * 0.11) * 0.7;
  return {
    position: [Math.sin(angle) * radius, 2.7 + Math.sin(t * 0.05) * 0.4, Math.cos(angle) * radius],
    target: [0, 0.7, 0],
    fov: 34,
  };
}

/** Orbit limits for user control around a preset. */
export const ORBIT_LIMITS = {
  minDistance: 6,
  maxDistance: 21,
  minPolarAngle: 0.05,
  maxPolarAngle: 1.36,
  /** Azimuth half-range around the player's side. */
  azimuthRange: 1.0,
};
