import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';

/** A warm point light whose intensity and position wobble like a real fire. */
export function FlickerLight({ position, intensity = 10, distance = 14, color = '#ff8f3f', seed = 0, castShadow = false }: {
  position: [number, number, number];
  intensity?: number;
  distance?: number;
  color?: THREE.ColorRepresentation;
  seed?: number;
  castShadow?: boolean;
}) {
  const ref = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    const l = ref.current;
    if (!l) return;
    const t = clock.elapsedTime + seed * 10;
    const f = 0.82 + Math.sin(t * 7.3) * 0.06 + Math.sin(t * 13.1 + 1.3) * 0.05 + Math.sin(t * 23.7 + 2.1) * 0.04 + Math.sin(t * 2.1) * 0.05;
    l.intensity = intensity * f;
    l.position.set(position[0] + Math.sin(t * 5.1) * 0.04, position[1] + Math.sin(t * 6.3) * 0.05, position[2] + Math.cos(t * 4.7) * 0.04);
  });
  return (
    <pointLight
      ref={ref}
      position={position}
      color={color}
      intensity={intensity}
      distance={distance}
      decay={1.6}
      castShadow={castShadow}
      shadow-mapSize={[512, 512]}
      shadow-bias={-0.002}
    />
  );
}
