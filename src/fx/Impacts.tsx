import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Color } from '../engine/types';
import { fxBus } from './fxBus';
import { hitStop } from './hitStop';

/**
 * The flash of a blow landing: hot sparks (metal on stone throws more), a burst of
 * warm light, and for the bishop a ring of light racing out across the board.
 */

const sparkVertex = /* glsl */ `
attribute float aHeat;
attribute float aSize;
uniform float uScale;
varying float vHeat;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / -mv.z;
  vHeat = aHeat;
}
`;
const sparkFragment = /* glsl */ `
uniform vec3 uHot;
uniform vec3 uCool;
varying float vHeat;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5 || vHeat <= 0.0) discard;
  float a = smoothstep(0.5, 0.0, d);
  vec3 col = mix(uCool, uHot, vHeat) * vHeat * 1.6;
  gl_FragColor = vec4(col * a, a * vHeat);
}
`;

/** CPU spark pool (exported for tests). */
export function createSparkPool(capacity: number, rand: () => number = Math.random) {
  const pos = new Float32Array(capacity * 3);
  const vel = new Float32Array(capacity * 3);
  const life = new Float32Array(capacity);
  const maxLife = new Float32Array(capacity);
  const heat = new Float32Array(capacity);
  const size = new Float32Array(capacity);
  let cursor = 0;
  return {
    pos,
    heat,
    size,
    emit(x: number, y: number, z: number, dirX: number, dirZ: number, count: number, speed = 1) {
      for (let n = 0; n < count; n++) {
        const i = cursor;
        cursor = (cursor + 1) % capacity;
        const a = rand() * Math.PI * 2;
        const up = 0.6 + rand() * 2.4;
        const out = (0.8 + rand() * 2.6) * speed;
        pos.set([x, y, z], i * 3);
        vel.set([Math.cos(a) * out + dirX * 2.2 * speed, up * speed, Math.sin(a) * out + dirZ * 2.2 * speed], i * 3);
        maxLife[i] = life[i] = 0.25 + rand() * 0.55;
        size[i] = 0.5 + rand() * 0.9;
      }
    },
    update(dt: number) {
      let alive = 0;
      for (let i = 0; i < capacity; i++) {
        if (life[i]! <= 0) {
          heat[i] = 0;
          continue;
        }
        alive++;
        life[i] = life[i]! - dt;
        vel[i * 3 + 1] = vel[i * 3 + 1]! - 9.8 * dt;
        for (let c = 0; c < 3; c++) pos[i * 3 + c] = pos[i * 3 + c]! + vel[i * 3 + c]! * dt;
        // sparks skitter along the board instead of sinking into it
        if (pos[i * 3 + 1]! < 0.01) {
          pos[i * 3 + 1] = 0.01;
          vel[i * 3 + 1] = Math.abs(vel[i * 3 + 1]!) * 0.3;
          vel[i * 3] = vel[i * 3]! * 0.6;
          vel[i * 3 + 2] = vel[i * 3 + 2]! * 0.6;
        }
        heat[i] = Math.max(0, life[i]! / maxLife[i]!);
      }
      return alive;
    },
  };
}

const SHOCK_COLOR: Record<Color, THREE.Color> = { w: new THREE.Color(3.2, 2.2, 0.9), b: new THREE.Color(3.4, 0.7, 0.25) };

function ringTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 60, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.72, 'rgba(255,255,255,0.15)');
  grad.addColorStop(0.9, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export function Impacts({ capacity = 600 }: { capacity?: number }) {
  const sparks = useMemo(() => {
    const pool = createSparkPool(capacity);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pool.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aHeat', new THREE.BufferAttribute(pool.heat, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(pool.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      vertexShader: sparkVertex,
      fragmentShader: sparkFragment,
      uniforms: { uScale: { value: 300 }, uHot: { value: new THREE.Color(4.5, 3.0, 1.4) }, uCool: { value: new THREE.Color(2.4, 0.5, 0.08) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    return { pool, geometry: g, material: m };
  }, [capacity]);

  const ring = useMemo(() => {
    const mat = new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 });
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    return { mat, geo };
  }, []);
  // a column of light bursting up out of a promoting pawn
  const beam = useMemo(() => {
    const mat = new THREE.MeshBasicMaterial({ color: '#ffd9a0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0, side: THREE.DoubleSide });
    const geo = new THREE.CylinderGeometry(0.32, 0.5, 4, 24, 1, true).translate(0, 2, 0);
    return { mat, geo };
  }, []);
  const beamMesh = useRef<THREE.Mesh>(null);
  const beamState = useRef({ t: -1, x: 0, z: 0 });
  const ringMesh = useRef<THREE.Mesh>(null);
  const ringState = useRef({ t: -1, x: 0, z: 0 });
  // one light that always exists (adding lights recompiles every shader); it only flashes
  const flash = useRef<THREE.PointLight>(null);
  const flashLevel = useRef(0);

  useEffect(
    () =>
      fxBus.subscribe((e) => {
        switch (e.type) {
          case 'impact': {
            const n = e.kind === 'metal' ? 46 : e.kind === 'magic' ? 30 : 22;
            sparks.pool.emit(e.x, e.y, e.z, e.dirX, e.dirZ, Math.round(n * e.power), 0.8 + e.power * 0.3);
            flash.current?.color.set('#ffb060');
            flash.current?.position.set(e.x - e.dirX * 0.2, e.y + 0.3, e.z - e.dirZ * 0.2);
            flashLevel.current = Math.max(flashLevel.current, (e.kind === 'magic' ? 1.4 : 1) * e.power);
            break;
          }
          case 'graze':
            sparks.pool.emit(e.x, 0.9, e.z, 0, 0, 16, 0.7);
            break;
          case 'shockwave':
            ringState.current = { t: 0, x: e.x, z: e.z };
            ring.mat.color.copy(SHOCK_COLOR[e.color]);
            break;
          case 'charge':
            if (flash.current) {
              flash.current.position.set(e.x, 1.6, e.z);
              flashLevel.current = Math.max(flashLevel.current, 0.35);
            }
            break;
          case 'fall':
            sparks.pool.emit(e.x, -0.5, e.z, 0, 0, 10, 0.5);
            break;
          case 'crack':
            // light leaking from the seams: a few sparks and a glow
            sparks.pool.emit(e.x, e.y, e.z, 0, 0, 10, 0.45);
            if (flash.current) {
              flash.current.color.set('#ffc070');
              flash.current.position.set(e.x, e.y + 0.2, e.z);
              flashLevel.current = Math.max(flashLevel.current, 0.4);
            }
            break;
          case 'promote':
            sparks.pool.emit(e.x, 0.9, e.z, 0, 0, 50, 1.1);
            beamState.current = { t: 0, x: e.x, z: e.z };
            beam.mat.color.copy(SHOCK_COLOR[e.color]);
            if (flash.current) {
              flash.current.color.set(e.color === 'w' ? '#ffd9a0' : '#ff6a3a');
              flash.current.position.set(e.x, 1.4, e.z);
              flashLevel.current = Math.max(flashLevel.current, 2.2);
            }
            break;
          case 'check':
            if (flash.current) {
              flash.current.color.set('#ff3a1a');
              flash.current.position.set(e.x, 2, e.z);
              flashLevel.current = Math.max(flashLevel.current, 0.8);
            }
            break;
        }
      }),
    [sparks, ring, beam],
  );

  useFrame(({ gl }, frameDt) => {
    const dt = Math.min(frameDt, 0.05) * hitStop.scale();
    sparks.pool.update(dt);
    sparks.material.uniforms.uScale!.value = gl.domElement.height * 0.05;
    for (const name of ['position', 'aHeat', 'aSize']) sparks.geometry.getAttribute(name).needsUpdate = true;

    const r = ringState.current;
    const m = ringMesh.current;
    if (m) {
      if (r.t >= 0) {
        r.t += dt;
        const k = r.t / 0.65;
        m.visible = k < 1;
        m.position.set(r.x, 0.03, r.z);
        m.scale.setScalar(0.4 + 6.5 * (1 - (1 - k) ** 3));
        ring.mat.opacity = Math.max(0, 1 - k) ** 1.5;
        if (k >= 1) r.t = -1;
      } else m.visible = false;
    }
    const b = beamState.current;
    const bm = beamMesh.current;
    if (bm) {
      if (b.t >= 0) {
        b.t += dt;
        const k = b.t / 0.9;
        bm.visible = k < 1;
        bm.position.set(b.x, 0, b.z);
        bm.scale.set(1 + k * 0.6, 0.3 + 0.7 * Math.min(1, k * 5), 1 + k * 0.6);
        beam.mat.opacity = 0.85 * Math.max(0, 1 - k) ** 2;
        if (k >= 1) b.t = -1;
      } else bm.visible = false;
    }
    flashLevel.current *= Math.exp(-frameDt * 9);
    if (flash.current) flash.current.intensity = flashLevel.current * 18;
  });

  return (
    <>
      <points geometry={sparks.geometry} material={sparks.material} frustumCulled={false} renderOrder={9} raycast={() => null} />
      <mesh ref={beamMesh} geometry={beam.geo} material={beam.mat} visible={false} renderOrder={7} raycast={() => null} />
      <mesh ref={ringMesh} geometry={ring.geo} material={ring.mat} visible={false} renderOrder={7} raycast={() => null} />
      <pointLight ref={flash} color="#ffb060" intensity={0} distance={6} decay={2} />
    </>
  );
}
