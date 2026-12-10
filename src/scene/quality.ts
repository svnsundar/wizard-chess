import type { Quality } from '../director/sceneStore';

export interface QualityProfile {
  dpr: [number, number];
  shadowMapSize: number;
  /** Real (flickering) point lights on braziers; the rest are glow-only. */
  fireLights: number;
  torchLights: boolean;
  corridorLight: boolean;
  particles: number; // multiplier for embers and dust
  groundFog: boolean;
  lightShafts: boolean;
  post: {
    enabled: boolean;
    ao: boolean;
    bloom: boolean;
    dof: boolean;
    grain: boolean;
    multisampling: number;
  };
}

export const QUALITY: Record<Quality, QualityProfile> = {
  low: {
    dpr: [1, 1],
    shadowMapSize: 1024,
    fireLights: 2,
    torchLights: false,
    corridorLight: false,
    particles: 0.3,
    groundFog: false,
    lightShafts: false,
    post: { enabled: false, ao: false, bloom: false, dof: false, grain: false, multisampling: 0 },
  },
  medium: {
    dpr: [1, 1.25],
    shadowMapSize: 1024,
    fireLights: 4,
    torchLights: false,
    corridorLight: true,
    particles: 0.6,
    groundFog: true,
    lightShafts: true,
    post: { enabled: true, ao: false, bloom: true, dof: false, grain: true, multisampling: 0 },
  },
  high: {
    dpr: [1, 1.5],
    shadowMapSize: 2048,
    fireLights: 4,
    torchLights: false,
    corridorLight: true,
    particles: 1,
    groundFog: true,
    lightShafts: true,
    post: { enabled: true, ao: true, bloom: true, dof: false, grain: true, multisampling: 4 },
  },
  ultra: {
    dpr: [1, 2],
    shadowMapSize: 2048,
    fireLights: 4,
    torchLights: true,
    corridorLight: true,
    particles: 1.4,
    groundFog: true,
    lightShafts: true,
    post: { enabled: true, ao: true, bloom: true, dof: true, grain: true, multisampling: 4 },
  },
};

export const QUALITY_ORDER: Quality[] = ['low', 'medium', 'high', 'ultra'];

/**
 * Frame-rate band for Auto quality at a target: below the low edge it steps down, above
 * the high edge it steps up. 60 gives the original 38–75 band; 30 or 15 let it climb to
 * richer levels on slower machines.
 */
export function fpsBounds(target: number): [number, number] {
  return [Math.round(target * 0.63 * 10) / 10, Math.round(target * 1.25 * 10) / 10];
}

export function stepQuality(q: Quality, dir: -1 | 1): Quality {
  const i = QUALITY_ORDER.indexOf(q) + dir;
  return QUALITY_ORDER[Math.max(0, Math.min(QUALITY_ORDER.length - 1, i))]!;
}

/**
 * A starting guess from the GPU name. Integrated Intel graphics and software renderers
 * start on Medium/Low; the runtime performance monitor adjusts from there.
 */
export function guessQuality(renderer: string | null): Quality {
  if (!renderer) return 'high';
  const r = renderer.toLowerCase();
  if (/swiftshader|llvmpipe|software|microsoft basic/.test(r)) return 'low';
  if (/intel.*(hd|uhd)\s*(graphics)?\s*\d{3,4}\b/.test(r) && !/iris/.test(r)) return 'medium';
  if (/intel|mali|adreno|powervr|apple gpu/.test(r)) return 'medium';
  return 'high';
}
