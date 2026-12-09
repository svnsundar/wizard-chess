import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { mood } from '../fx/mood';
import { moodHoldFor } from '../fx/moodHold';
import { gameStore, sceneStore } from '../runtime';
import type { QualityProfile } from './quality';

const SKY = { calm: new THREE.Color('#93a7c9'), dread: new THREE.Color('#a3474a') };
const GROUND = { calm: new THREE.Color('#3d3024'), dread: new THREE.Color('#3a1210') };
const KEY = { calm: new THREE.Color('#ffdcb8'), dread: new THREE.Color('#ff7a5c') };

/** Shifts the light toward an ominous red as the mood darkens (check, checkmate). */
function MoodLighting({ hemi, keyLight }: { hemi: React.RefObject<THREE.HemisphereLight | null>; keyLight: React.RefObject<THREE.SpotLight | null> }) {
  const red = useRef<THREE.PointLight>(null);
  useFrame((_, dt) => {
    const g = gameStore.getState();
    const level = mood.step(Math.min(dt, 0.1), moodHoldFor({ inCheck: g.status.inCheck, result: g.result, ending: sceneStore.getState().ending }));
    const h = hemi.current;
    if (h) {
      h.color.copy(SKY.calm).lerp(SKY.dread, level * 0.8);
      h.groundColor.copy(GROUND.calm).lerp(GROUND.dread, level);
      h.intensity = 1.35 * (1 - level * 0.35);
    }
    const k = keyLight.current;
    if (k) {
      k.color.copy(KEY.calm).lerp(KEY.dread, level * 0.7);
      k.intensity = 48 * (1 - level * 0.3);
    }
    if (red.current) red.current.intensity = level * 60;
  });
  return <pointLight ref={red} position={[0, 4.5, 0]} color="#ff2a10" intensity={0} distance={16} decay={1.4} />;
}

/**
 * Cool moonlight from high up (the only shadow-casting light) against warm firelight
 * from the braziers (in Hall), a dim cool hemisphere fill, and blue-grey distance fog.
 */
export function Lights({ quality }: { quality: QualityProfile }) {
  const hemi = useRef<THREE.HemisphereLight>(null);
  const keyLight = useRef<THREE.SpotLight>(null);
  return (
    <>
      <color attach="background" args={['#0a0d13']} />
      <fog attach="fog" args={['#2a3442', 22, 56]} />
      <MoodLighting hemi={hemi} keyLight={keyLight} />
      <hemisphereLight ref={hemi} args={['#93a7c9', '#3d3024', 1.35]} />
      <ambientLight color="#ffb27a" intensity={0.12} />
      <directionalLight
        position={[-6, 14, 5]}
        intensity={1.6}
        color="#b4c4e2"
        castShadow
        shadow-mapSize={[quality.shadowMapSize, quality.shadowMapSize]}
        shadow-camera-left={-7.5}
        shadow-camera-right={7.5}
        shadow-camera-top={7.5}
        shadow-camera-bottom={-7.5}
        shadow-camera-near={2}
        shadow-camera-far={32}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />
      {/* soft warm key from in front of the board so the near pieces read like the mockup */}
      <spotLight
        ref={keyLight}
        position={[0, 9, 13]}
        angle={0.55}
        penumbra={0.9}
        intensity={48}
        distance={30}
        decay={1.6}
        color="#ffdcb8"
      />
    </>
  );
}
