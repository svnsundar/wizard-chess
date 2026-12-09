import { Canvas } from '@react-three/fiber';
import { Suspense } from 'react';
import * as THREE from 'three';
import { Pieces } from '../pieces/Pieces';
import { director, sceneStore } from '../runtime';
import { Board } from './Board';
import { CameraRig } from './CameraRig';
import { Lights } from './Lights';
import { Markers } from './Markers';
import { PointerInput } from './PointerInput';
import { presetPose } from './cameraPresets';
import { DebugBridge } from './DebugBridge';

export function GameScene() {
  const start = presetPose('player', 'w');
  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 1.75]}
      camera={{ position: start.position, fov: start.fov, near: 0.1, far: 120 }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      onPointerMissed={() => {
        // Clicking empty space skips an animation or drops the selection.
        if (director.isBusy()) director.skipCurrent();
        else sceneStore.getState().select(null);
      }}
      onCreated={({ gl }) => {
        gl.domElement.setAttribute('data-testid', 'game-canvas');
      }}
    >
      <Suspense fallback={null}>
        <Lights />
        <PointerInput>
          <Board />
          <Pieces />
        </PointerInput>
        <Markers />
        <CameraRig />
        <DebugBridge />
      </Suspense>
    </Canvas>
  );
}
