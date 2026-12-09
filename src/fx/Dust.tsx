import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { fxBus, type FxEvent } from './fxBus';
import { hitStop } from './hitStop';

/**
 * Pooled dust particles. Emission comes from fx events; particles drift, spread, slow
 * down and fade, lingering in the firelight for a few seconds.
 */
const vertex = /* glsl */ `
attribute float aAlpha;
attribute float aSize;
uniform float uScale;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / -mv.z;
  vAlpha = aAlpha;
}
`;
const fragment = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.05, d) * vAlpha;
  gl_FragColor = vec4(uColor, a);
}
`;

export interface DustPool {
  emit(kind: 'puff' | 'ring' | 'sift' | 'trail' | 'burst', x: number, z: number, opts?: { y?: number; amount?: number }): void;
  update(dt: number): void;
  readonly alive: number;
}

/** CPU particle pool (exported for tests). */
export function createDustPool(capacity: number, rand: () => number = Math.random) {
  const pos = new Float32Array(capacity * 3);
  const vel = new Float32Array(capacity * 3);
  const life = new Float32Array(capacity);
  const maxLife = new Float32Array(capacity);
  const size0 = new Float32Array(capacity);
  const alpha = new Float32Array(capacity);
  const size = new Float32Array(capacity);
  const peak = new Float32Array(capacity);
  let cursor = 0;
  let alive = 0;

  const spawn = (x: number, y: number, z: number, vx: number, vy: number, vz: number, l: number, s: number, a: number) => {
    const i = cursor;
    cursor = (cursor + 1) % capacity;
    pos.set([x, y, z], i * 3);
    vel.set([vx, vy, vz], i * 3);
    life[i] = l;
    maxLife[i] = l;
    size0[i] = s;
    peak[i] = a;
  };

  const pool: DustPool & { pos: Float32Array; alpha: Float32Array; size: Float32Array } = {
    pos,
    alpha,
    size,
    get alive() {
      return alive;
    },
    emit(kind, x, z, opts = {}) {
      const amount = opts.amount ?? 1;
      const r = () => rand();
      switch (kind) {
        case 'puff': {
          // a low cloud kicked out around a footfall
          const n = Math.round(14 * amount);
          for (let i = 0; i < n; i++) {
            const a = r() * Math.PI * 2;
            const sp = 0.25 + r() * 0.55;
            spawn(x + Math.cos(a) * 0.2, 0.03 + r() * 0.05, z + Math.sin(a) * 0.2, Math.cos(a) * sp, 0.12 + r() * 0.3, Math.sin(a) * sp, 1.4 + r() * 1.6, 0.9 + r() * 1.1, 0.32);
          }
          break;
        }
        case 'burst': {
          // a rook's stomp: heavier, wider, higher
          const n = Math.round(30 * amount);
          for (let i = 0; i < n; i++) {
            const a = r() * Math.PI * 2;
            const sp = 0.4 + r() * 1.0;
            spawn(x + Math.cos(a) * 0.3, 0.04 + r() * 0.08, z + Math.sin(a) * 0.3, Math.cos(a) * sp, 0.2 + r() * 0.55, Math.sin(a) * sp, 1.8 + r() * 2.0, 1.2 + r() * 1.4, 0.36);
          }
          break;
        }
        case 'ring': {
          // a knight's landing: a ring of dust racing outward
          const n = Math.round(48 * amount);
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + r() * 0.2;
            const sp = 1.1 + r() * 0.7;
            spawn(x + Math.cos(a) * 0.3, 0.05, z + Math.sin(a) * 0.3, Math.cos(a) * sp, 0.1 + r() * 0.25, Math.sin(a) * sp, 1.6 + r() * 1.8, 1.0 + r() * 1.2, 0.4);
          }
          break;
        }
        case 'sift': {
          // dust sifting off the statue as it gathers itself
          const h = opts.y ?? 1;
          const n = Math.round(16 * amount);
          for (let i = 0; i < n; i++) {
            spawn(x + (r() - 0.5) * 0.45, 0.3 + r() * h, z + (r() - 0.5) * 0.45, (r() - 0.5) * 0.05, -0.15 - r() * 0.2, (r() - 0.5) * 0.05, 1.2 + r() * 1.2, 0.35 + r() * 0.4, 0.4);
          }
          break;
        }
        case 'trail': {
          const n = Math.round(4 * amount);
          for (let i = 0; i < n; i++) {
            spawn(x + (r() - 0.5) * 0.5, 0.02, z + (r() - 0.5) * 0.5, (r() - 0.5) * 0.25, 0.05 + r() * 0.12, (r() - 0.5) * 0.25, 1.2 + r() * 1.4, 0.8 + r() * 0.9, 0.22);
          }
          break;
        }
      }
    },
    update(dt) {
      alive = 0;
      const drag = Math.exp(-dt * 2.4);
      for (let i = 0; i < capacity; i++) {
        if (life[i]! <= 0) {
          alpha[i] = 0;
          continue;
        }
        alive++;
        life[i] = life[i]! - dt;
        const k = 1 - life[i]! / maxLife[i]!; // 0 → 1 over the particle's life
        vel[i * 3] = vel[i * 3]! * drag;
        vel[i * 3 + 1] = vel[i * 3 + 1]! * drag + 0.02 * dt; // warm air carries dust up a touch
        vel[i * 3 + 2] = vel[i * 3 + 2]! * drag;
        pos[i * 3] = pos[i * 3]! + vel[i * 3]! * dt;
        pos[i * 3 + 1] = Math.max(0.01, pos[i * 3 + 1]! + vel[i * 3 + 1]! * dt);
        pos[i * 3 + 2] = pos[i * 3 + 2]! + vel[i * 3 + 2]! * dt;
        size[i] = size0[i]! * (0.6 + k * 1.8); // clouds billow as they spread
        alpha[i] = peak[i]! * Math.min(1, k * 8) * (1 - k) * (1 - k);
      }
    },
  };
  return pool;
}

export function Dust({ capacity = 1400 }: { capacity?: number }) {
  const { pool, geometry, material } = useMemo(() => {
    const pool = createDustPool(capacity);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pool.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(pool.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(pool.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { uColor: { value: new THREE.Color('#a8977f') }, uScale: { value: 300 } },
      transparent: true,
      depthWrite: false,
    });
    return { pool, geometry: g, material: m };
  }, [capacity]);

  useEffect(
    () =>
      fxBus.subscribe((e: FxEvent) => {
        switch (e.type) {
          case 'footfall':
            pool.emit('puff', e.x, e.z, { amount: e.weight });
            break;
          case 'stomp':
            pool.emit('burst', e.x, e.z);
            break;
          case 'land':
            pool.emit('ring', e.x, e.z);
            pool.emit('burst', e.x, e.z, { amount: 0.6 });
            break;
          case 'sift':
            pool.emit('sift', e.x, e.z, { y: e.height });
            break;
          case 'trail':
            pool.emit('trail', e.x, e.z);
            break;
          case 'sink':
            pool.emit('burst', e.x, e.z, { amount: 0.5 });
            break;
          case 'brace':
            pool.emit('puff', e.x, e.z, { amount: 0.4 });
            break;
          case 'impact':
            pool.emit('puff', e.x, e.z, { amount: 0.6 * e.power });
            pool.emit('sift', e.x, e.z, { y: e.y + 0.3, amount: 0.8 });
            break;
          case 'shatter':
            if (!e.far) {
              pool.emit('burst', e.x, e.z, { amount: 0.6 });
              pool.emit('sift', e.x, e.z, { y: 1.2, amount: 1.2 });
            }
            break;
          case 'shockwave':
            pool.emit('ring', e.x, e.z, { amount: 1.2 });
            break;
          case 'topple':
            pool.emit('puff', e.x, e.z, { amount: 1.2 });
            break;
          case 'crack':
            pool.emit('sift', e.x, e.z, { y: e.y + 0.2, amount: 0.6 });
            break;
          case 'promote':
            pool.emit('ring', e.x, e.z, { amount: 0.9 });
            pool.emit('sift', e.x, e.z, { y: 1.3, amount: 1 });
            break;
          case 'crumble':
            pool.emit('burst', e.x, e.z, { amount: 0.8 });
            pool.emit('sift', e.x, e.z, { y: 1.1, amount: 1 });
            break;
          case 'yield':
            pool.emit('puff', e.x, e.z, { amount: 0.5 });
            break;
          case 'doom':
            pool.emit('ring', e.x, e.z, { amount: 1.4 });
            break;
        }
      }),
    [pool],
  );

  useFrame(({ gl }, dt) => {
    pool.update(Math.min(dt, 0.05) * hitStop.scale());
    material.uniforms.uScale!.value = gl.domElement.height * 0.42;
    for (const name of ['position', 'aAlpha', 'aSize']) geometry.getAttribute(name).needsUpdate = true;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={8} raycast={() => null} />;
}
