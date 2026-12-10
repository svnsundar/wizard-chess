import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useState } from 'react';
import * as THREE from 'three';
import { Debris } from '../fx/Debris';
import { Dust } from '../fx/Dust';
import { Impacts } from '../fx/Impacts';
import { Pieces } from '../pieces/Pieces';
import { assets } from '../pieces/assets';
import type { PieceDetail, PieceSet } from '../director/sceneStore';
import { director, sceneStore, useScene } from '../runtime';
import { Board } from './Board';
import { CameraRig } from './CameraRig';
import { DebugBridge } from './DebugBridge';
import { Hall } from './hall/Hall';
import { LessonPaths } from './LessonPaths';
import { Lights } from './Lights';
import { Markers } from './Markers';
import { PointerInput } from './PointerInput';
import { PerfStats } from './PerfStats';
import { PostFX } from './PostFX';
import { presetPose } from './cameraPresets';
import { QUALITY, fpsBounds, guessQuality, stepQuality } from './quality';

/** Tone mapping lives in the post chain when it is on, in the renderer otherwise. */
function RendererSettings({ post }: { post: boolean }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.toneMapping = post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.2;
  }, [gl, post]);
  return null;
}

/**
 * Which pieces to draw: the model files (downloaded the first time they are on) or the
 * built-in statues, and how much of each model (full ones downloaded the first time).
 */
function ModelDetail({ set, level }: { set: PieceSet; level: PieceDetail }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    void assets.setModels(set === 'models', gl);
  }, [gl, set]);
  useEffect(() => {
    void assets.setDetail(level, gl);
  }, [gl, level]);
  return null;
}

function rendererName(gl: THREE.WebGLRenderer): string | null {
  const ctx = gl.getContext();
  const ext = ctx.getExtension('WEBGL_debug_renderer_info');
  return ext ? String(ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : null;
}

const autoQuality = (dir: -1 | 1) => {
  const { settings, updateSettings } = sceneStore.getState();
  if (!settings.qualityAuto) return;
  const next = stepQuality(settings.quality, dir);
  if (next !== settings.quality) updateSettings({ quality: next, qualityAuto: true });
};

export function GameScene() {
  const start = presetPose('player', 'w');
  const qualityId = useScene((s) => s.settings.quality);
  const quality = QUALITY[qualityId];
  const targetFps = useScene((s) => s.settings.targetFps);
  const pieceDetail = useScene((s) => s.settings.pieceDetail);
  const pieceSet = useScene((s) => s.settings.pieceSet);
  // Resolution scales within the quality level's range as the frame rate allows, before
  // Auto quality steps a whole level up or down.
  const [dprFactor, setDprFactor] = useState(1);
  const [lo, hi] = quality.dpr;
  const dpr = Math.min(hi, Math.round((lo + (hi - lo) * dprFactor) * 4) / 4, typeof window === 'undefined' ? hi : window.devicePixelRatio || 1);
  return (
    <Canvas
      shadows="percentage"
      dpr={Math.max(lo, dpr)}
      camera={{ position: start.position, fov: start.fov, near: 0.1, far: 140 }}
      gl={{ antialias: !quality.post.enabled, powerPreference: 'high-performance', stencil: false }}
      onPointerMissed={() => {
        // Clicking empty space skips an animation or drops the selection.
        if (director.isBusy()) director.skipCurrent();
        else sceneStore.getState().select(null);
        sceneStore.getState().setLesson(null);
      }}
      onCreated={({ gl }) => {
        gl.domElement.setAttribute('data-testid', 'game-canvas');
        const s = sceneStore.getState().settings;
        if (s.qualityAuto) sceneStore.getState().updateSettings({ quality: guessQuality(rendererName(gl)), qualityAuto: true });
      }}
    >
      <RendererSettings post={quality.post.enabled} />
      <ModelDetail set={pieceSet} level={pieceDetail} />
      <PerformanceMonitor
        key={targetFps} // a new target starts the measuring afresh
        ms={500}
        iterations={8}
        bounds={() => fpsBounds(targetFps)}
        flipflops={3}
        onChange={({ factor }) => setDprFactor(factor)}
        onDecline={() => autoQuality(-1)}
        onIncline={() => autoQuality(1)}
      />
      <PerfStats />
      <Suspense fallback={null}>
        <Lights quality={quality} />
        <Hall quality={quality} />
        <PointerInput>
          <Board />
          <Pieces />
        </PointerInput>
        <Markers />
        <LessonPaths />
        <Dust capacity={Math.round(1400 * Math.max(0.5, quality.particles))} />
        <Debris />
        <Impacts capacity={Math.round(600 * Math.max(0.5, quality.particles))} />
        <CameraRig />
        <DebugBridge />
        <PostFX quality={quality} />
      </Suspense>
    </Canvas>
  );
}
