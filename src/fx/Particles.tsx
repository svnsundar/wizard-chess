import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';

/**
 * Embers rising from the fires. All motion happens in the vertex shader from a per-
 * particle seed, so thousands cost nothing on the CPU.
 */
const emberVertex = /* glsl */ `
attribute vec3 origin;
attribute vec4 seed;
uniform float uTime;
uniform float uPixelRatio;
varying float vLife;
varying float vHeat;
void main() {
  float life = fract(uTime * (0.12 + seed.x * 0.16) + seed.y);
  float h = life * (2.8 + seed.z * 3.2);
  vec3 p = origin;
  p.y += h;
  p.x += sin(uTime * (0.8 + seed.w) + seed.y * 30.0) * 0.35 * life + (seed.z - 0.5) * 0.6 * life;
  p.z += cos(uTime * (0.7 + seed.x) + seed.w * 20.0) * 0.35 * life + (seed.w - 0.5) * 0.6 * life;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (1.2 + seed.w * 2.2) * uPixelRatio * (12.0 / -mv.z) * (1.0 - life * 0.6);
  vLife = life;
  vHeat = seed.x;
}
`;
const emberFragment = /* glsl */ `
varying float vLife;
varying float vHeat;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.0, d) * smoothstep(1.0, 0.6, vLife) * smoothstep(0.0, 0.08, vLife);
  vec3 col = mix(vec3(3.5, 1.1, 0.2), vec3(4.5, 2.4, 0.8), vHeat) * (1.0 - vLife * 0.7);
  gl_FragColor = vec4(col * a, a);
}
`;

export function Embers({ sources, perSource = 70, spread = 0.35 }: { sources: [number, number, number][]; perSource?: number; spread?: number }) {
  const { geometry, material } = useMemo(() => {
    const n = sources.length * perSource;
    const origin = new Float32Array(n * 3);
    const seed = new Float32Array(n * 4);
    let k = 0;
    for (const [x, y, z] of sources) {
      for (let i = 0; i < perSource; i++, k++) {
        origin.set([x + (Math.random() - 0.5) * spread, y, z + (Math.random() - 0.5) * spread], k * 3);
        seed.set([Math.random(), Math.random(), Math.random(), Math.random()], k * 4);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(origin.slice(), 3));
    g.setAttribute('origin', new THREE.BufferAttribute(origin, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const m = new THREE.ShaderMaterial({
      vertexShader: emberVertex,
      fragmentShader: emberFragment,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    return { geometry: g, material: m };
  }, [sources, perSource, spread]);
  useFrame(({ clock, gl }) => {
    material.uniforms.uTime!.value = clock.elapsedTime;
    material.uniforms.uPixelRatio!.value = gl.getPixelRatio() * (gl.domElement.height / gl.getPixelRatio() / 900);
  });
  return <points geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}

/** Dust motes drifting slowly in the light above the board. */
const dustVertex = /* glsl */ `
attribute vec4 seed;
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uBox;
varying float vAlpha;
void main() {
  vec3 p = position;
  float t = uTime * 0.05;
  p.x += sin(t * (1.0 + seed.x) * 3.0 + seed.y * 40.0) * 0.8;
  p.y += sin(t * (1.0 + seed.z) * 2.0 + seed.w * 30.0) * 0.5 + t * (0.15 + seed.x * 0.2);
  p.z += cos(t * (1.0 + seed.w) * 3.0 + seed.x * 50.0) * 0.8;
  p.y = mod(p.y, uBox.y) + 0.2;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (0.8 + seed.y * 1.6) * uPixelRatio * (12.0 / -mv.z);
  vAlpha = (0.25 + 0.75 * seed.z) * (0.6 + 0.4 * sin(uTime * (0.5 + seed.w) + seed.x * 10.0));
}
`;
const dustFragment = /* glsl */ `
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.1, d) * vAlpha * 0.35;
  gl_FragColor = vec4(vec3(1.0, 0.9, 0.75) * a, a);
}
`;

export function DustMotes({ count = 500, box = [16, 6, 16] as [number, number, number] }) {
  const { geometry, material } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      pos.set([(Math.random() - 0.5) * box[0], Math.random() * box[1], (Math.random() - 0.5) * box[2]], i * 3);
      seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const m = new THREE.ShaderMaterial({
      vertexShader: dustVertex,
      fragmentShader: dustFragment,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 }, uBox: { value: new THREE.Vector3(...box) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geometry: g, material: m };
  }, [count, box]);
  useFrame(({ clock, gl }) => {
    material.uniforms.uTime!.value = clock.elapsedTime;
    material.uniforms.uPixelRatio!.value = gl.getPixelRatio() * (gl.domElement.height / gl.getPixelRatio() / 900);
  });
  return <points geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}
