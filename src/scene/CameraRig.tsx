import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useGame, useScene } from '../runtime';
import { ORBIT_LIMITS, cinematicPose, presetPose } from './cameraPresets';
import { squareToWorld } from './coords';
import { shake } from '../fx/shake';
import { cameraCue, shotPose } from '../fx/cameraCue';

const tmpPos = new THREE.Vector3();
const tmpTarget = new THREE.Vector3();

/**
 * Smoothly eases between camera presets, allows limited orbit and zoom, drifts slowly
 * in the cinematic preset, and leans gently toward a selected piece.
 */
export function CameraRig() {
  const controls = useRef<OrbitControlsImpl>(null);
  const preset = useScene((s) => s.cameraPreset);
  const selected = useScene((s) => s.selected);
  const mode = useGame((s) => s.mode);
  const humanColor = useGame((s) => s.humanColor);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  // In pass-and-play the view stays on white's side (no dizzying flips); vs AI it's the player's side.
  const side = mode === 'ai' ? humanColor : 'w';

  const transition = useRef(true);
  const focus = useRef(new THREE.Vector3());
  const baseTarget = useRef(new THREE.Vector3());

  useEffect(() => {
    transition.current = true;
  }, [preset, side]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const cancel = () => {
      if (preset !== 'cinematic') transition.current = false;
    };
    c.addEventListener('start', cancel);
    return () => c.removeEventListener('start', cancel);
  }, [preset]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const base = side === 'w' ? 0 : Math.PI;
    if (preset === 'top-down' || preset === 'cinematic') {
      c.minAzimuthAngle = -Infinity;
      c.maxAzimuthAngle = Infinity;
    } else {
      const center = preset === 'isometric' ? base + Math.PI / 4 : base;
      const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
      c.minAzimuthAngle = wrap(center - ORBIT_LIMITS.azimuthRange);
      c.maxAzimuthAngle = wrap(center + ORBIT_LIMITS.azimuthRange);
    }
  }, [preset, side]);

  // picking a preset hands the camera back from a dramatic shot (not on mount: the
  // title screen's fly-through may already be running)
  const firstPreset = useRef(true);
  useEffect(() => {
    if (firstPreset.current) {
      firstPreset.current = false;
      return;
    }
    cameraCue.setShot(null);
  }, [preset]);

  const lastShake = useRef(new THREE.Vector3());
  const shotVersion = useRef(cameraCue.version);
  useFrame(({ clock }, dt) => {
    const c = controls.current;
    // take last frame's shake back out first, so OrbitControls never sees it and the orbit can't drift
    camera.position.sub(lastShake.current);
    lastShake.current.set(0, 0, 0);
    if (!c || (globalThis as { wizardChess?: { freeCamera?: boolean } }).wizardChess?.freeCamera) return;
    // a dramatic shot from the choreography (checkmate close-up) overrides the preset
    const shot = cameraCue.shot;
    if (cameraCue.version !== shotVersion.current) {
      shotVersion.current = cameraCue.version;
      transition.current = true;
      if (shot) shot.startedAt = clock.elapsedTime;
    }
    c.enabled = !shot && preset !== 'cinematic';
    const pose = shot
      ? shotPose(shot, clock.elapsedTime)
      : preset === 'cinematic'
        ? cinematicPose(clock.elapsedTime, side)
        : presetPose(preset, side);

    // Lean toward the selected piece (player view only, subtle).
    if (selected && preset === 'player') {
      const [x, z] = squareToWorld(selected);
      focus.current.set(x * 0.12, 0, (z - pose.target[2]) * 0.1);
    } else focus.current.set(0, 0, 0);

    const k = 1 - Math.exp(-dt * (shot ? 1.6 : preset === 'cinematic' ? 1.2 : 2.6));
    baseTarget.current.lerp(tmpTarget.set(...pose.target), transition.current ? k : 0);
    if (transition.current) {
      camera.position.lerp(tmpPos.set(...pose.position), k);
      if (!shot && preset !== 'cinematic' && camera.position.distanceTo(tmpPos) < 0.02) transition.current = false;
    }
    const want = tmpTarget.copy(baseTarget.current).add(focus.current);
    c.target.lerp(want, 1 - Math.exp(-dt * 3));
    if (Math.abs(camera.fov - pose.fov) > 0.01) {
      camera.fov += (pose.fov - camera.fov) * k;
      camera.updateProjectionMatrix();
    }
    c.update();
    cameraCue.eye[0] = camera.position.x;
    cameraCue.eye[1] = camera.position.z;
    const o = shake.step(Math.min(dt, 0.05), clock.elapsedTime);
    lastShake.current.set(o.x, o.y, o.z);
    // check: a slight push toward the board, eased in and out (removed next frame like the shake)
    const push = cameraCue.stepPush(Math.min(dt, 0.05));
    if (push > 0.001) lastShake.current.addScaledVector(tmpPos.copy(c.target).sub(camera.position), push * 0.1);
    camera.position.add(lastShake.current);
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      enabled={preset !== 'cinematic'}
      minDistance={ORBIT_LIMITS.minDistance}
      maxDistance={ORBIT_LIMITS.maxDistance}
      minPolarAngle={ORBIT_LIMITS.minPolarAngle}
      maxPolarAngle={ORBIT_LIMITS.maxPolarAngle}
      rotateSpeed={0.5}
      zoomSpeed={0.6}
    />
  );
}
