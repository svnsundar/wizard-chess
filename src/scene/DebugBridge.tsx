import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import type { Square } from '../engine/types';
import { squareToWorld } from './coords';

/**
 * Exposes `wizardChess.squareToScreen(square, height)` so automated browser checks can
 * click real squares and pieces through the 3D raycaster.
 */
export function DebugBridge() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const api = ((globalThis as Record<string, unknown>).wizardChess ??= {}) as Record<string, unknown>;
    api.squareToScreen = (sq: Square, height = 0) => {
      const [x, z] = squareToWorld(sq);
      const v = new THREE.Vector3(x, height, z).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
  }, [camera, gl]);
  return null;
}
