import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { NOISE_GLSL } from './noise.glsl';

/**
 * A shader flame: two or three camera-facing quads of scrolling fbm noise shaped into a
 * tongue of fire, with an HDR colour ramp (deep red → orange → white-hot) so it blooms.
 */
const vertex = /* glsl */ `
uniform vec2 uSize;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mv.xy += (position.xy) * uSize;
  gl_Position = projectionMatrix * mv;
}
`;

const fragment = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uIntensity;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  vec2 uv = vUv;
  float t = uTime * 1.7 + uSeed * 13.0;
  float n = fbm(vec2(uv.x * 3.2 + uSeed, uv.y * 2.2 - t));
  float n2 = fbm(vec2(uv.x * 6.0 - uSeed, uv.y * 4.0 - t * 1.6));
  // flame tongue: wide at the base, narrowing and licking upward
  float sway = (n - 0.5) * 0.28 * uv.y + sin(t * 0.7 + uv.y * 3.0) * 0.03 * uv.y;
  float d = abs(uv.x - 0.5 + sway);
  float width = mix(0.36, 0.02, pow(uv.y, 0.85));
  float body = smoothstep(width, width * 0.25, d);
  float height = smoothstep(1.0, 0.25, uv.y + (n2 - 0.5) * 0.55);
  float base = smoothstep(0.0, 0.12, uv.y);
  float f = clamp(body * height * base * (0.65 + n2 * 0.7), 0.0, 1.0);
  if (f < 0.01) discard;
  vec3 deep = vec3(0.9, 0.12, 0.02);
  vec3 orange = vec3(2.4, 0.75, 0.12);
  vec3 hot = vec3(3.2, 1.9, 0.55);
  vec3 col = mix(deep, orange, smoothstep(0.1, 0.5, f));
  col = mix(col, hot, smoothstep(0.55, 0.95, f) * (1.0 - uv.y * 0.6));
  gl_FragColor = vec4(col * uIntensity * f, f);
}
`;

function makeMaterial(seed: number, intensity: number) {
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seed },
      uIntensity: { value: intensity },
      uSize: { value: new THREE.Vector2(1, 1) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

const quad = (() => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.translate(0, 0.5, 0); // base of the flame at the origin
  return g;
})();

export function Fire({ position, width = 0.8, height = 1.3, intensity = 1, seed = 0 }: {
  position: [number, number, number];
  width?: number;
  height?: number;
  intensity?: number;
  seed?: number;
}) {
  const layers = useMemo(
    () =>
      [
        { s: seed, w: width, h: height, i: intensity },
        { s: seed + 3.7, w: width * 0.7, h: height * 0.8, i: intensity * 0.9 },
        { s: seed + 7.1, w: width * 1.15, h: height * 0.55, i: intensity * 0.6 },
      ].map((l) => {
        const m = makeMaterial(l.s, l.i);
        m.uniforms.uSize!.value.set(l.w, l.h);
        return m;
      }),
    [seed, width, height, intensity],
  );
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    for (const m of layers) m.uniforms.uTime!.value = clock.elapsedTime;
  });
  return (
    <group ref={group} position={position}>
      {layers.map((m, i) => (
        <mesh key={i} geometry={quad} material={m} frustumCulled={false} renderOrder={10} raycast={() => null} />
      ))}
    </group>
  );
}
