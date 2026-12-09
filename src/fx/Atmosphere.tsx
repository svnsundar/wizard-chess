import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { NOISE_GLSL } from './noise.glsl';

/** Low, slowly rolling ground fog: stacked noise sheets hugging the floor. */
const fogFragment = /* glsl */ `
uniform float uTime;
uniform float uLayer;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec2 uClear; // half-size of the clear rectangle around the board
varying vec2 vUv;
varying vec3 vWorld;
${NOISE_GLSL}
void main() {
  vec2 p = vWorld.xz * 0.12 + vec2(uTime * 0.02 + uLayer * 3.1, uTime * 0.013 - uLayer * 1.7);
  float n = fbm(p) * fbm(p * 1.7 + 4.0);
  float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x) * smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
  vec2 q = abs(vWorld.xz) - uClear;
  float clear = smoothstep(0.0, 2.5, max(q.x, q.y));
  float a = smoothstep(0.12, 0.55, n) * uOpacity * edge * mix(0.35, 1.0, clear);
  gl_FragColor = vec4(uColor * a, a);
}
`;
const fogVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export function GroundFog({ floorY, width, zFrom, zTo, layers = 4, color = '#5d6878', opacity = 0.32 }: {
  floorY: number;
  width: number;
  zFrom: number;
  zTo: number;
  layers?: number;
  color?: THREE.ColorRepresentation;
  opacity?: number;
}) {
  const mats = useMemo(
    () =>
      Array.from({ length: layers }, (_, i) =>
        new THREE.ShaderMaterial({
          vertexShader: fogVertex,
          fragmentShader: `${fogFragment}`,
          uniforms: {
            uTime: { value: 0 },
            uLayer: { value: i },
            uColor: { value: new THREE.Color(color) },
            uOpacity: { value: opacity * (1 - i * 0.15) },
            uClear: { value: new THREE.Vector2(6.2, 6.2) },
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.NormalBlending,
          fog: false,
        }),
      ),
    [layers, color, opacity],
  );
  useFrame(({ clock }) => {
    for (const m of mats) m.uniforms.uTime!.value = clock.elapsedTime;
  });
  const len = zFrom - zTo;
  return (
    <group>
      {mats.map((m, i) => (
        <mesh
          key={i}
          material={m}
          position={[0, floorY + 0.12 + i * 0.16, (zFrom + zTo) / 2]}
          rotation-x={-Math.PI / 2}
          renderOrder={5}
          raycast={() => null}
        >
          <planeGeometry args={[width, len]} />
        </mesh>
      ))}
    </group>
  );
}

/** Faint shafts of cool light slanting down onto the board, with moving dust in them. */
const shaftFragment = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vWorld;
${NOISE_GLSL}
void main() {
  float along = vUv.y;               // 0 at the floor end, 1 at the source
  float across = abs(vUv.x - 0.5) * 2.0;
  float n = fbm(vec2(vUv.x * 4.0 + uTime * 0.03, vWorld.y * 0.4 - uTime * 0.05));
  float a = (1.0 - smoothstep(0.2, 1.0, across)) * smoothstep(0.0, 0.35, along) * (0.55 + 0.45 * n);
  a *= uOpacity;
  gl_FragColor = vec4(uColor * a, a);
}
`;

export function LightShaft({ from, to, width = 2.2, color = '#8fb0e0', opacity = 0.07 }: {
  from: [number, number, number];
  to: [number, number, number];
  width?: number;
  color?: THREE.ColorRepresentation;
  opacity?: number;
}) {
  const { mat, pos, quat, len } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = a.clone().sub(b);
    const len = dir.length();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const mat = new THREE.ShaderMaterial({
      vertexShader: fogVertex,
      fragmentShader: shaftFragment,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    return { mat, pos: b.clone().lerp(a, 0.5), quat, len };
  }, [from, to, color, opacity]);
  useFrame(({ clock }) => {
    mat.uniforms.uTime!.value = clock.elapsedTime;
  });
  // two crossed quads read as a volume from most angles
  return (
    <group position={pos} quaternion={quat}>
      {[0, Math.PI / 2].map((r) => (
        <mesh key={r} material={mat} rotation-y={r} renderOrder={6} raycast={() => null}>
          <planeGeometry args={[width, len]} />
        </mesh>
      ))}
    </group>
  );
}

/** A soft glowing haze deep in the corridor: "vanishing into blue-grey fog". */
export function CorridorHaze({ z, width, height, floorY }: { z: number; width: number; height: number; floorY: number }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: fogVertex,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying vec2 vUv;
          ${NOISE_GLSL}
          void main() {
            float n = fbm(vUv * vec2(3.0, 2.0) + vec2(uTime * 0.02, 0.0));
            vec2 c = (vUv - vec2(0.5, 0.35)) * vec2(2.0, 1.6);
            float a = smoothstep(1.0, 0.0, length(c));
            a *= 0.5 + 0.5 * n;
            gl_FragColor = vec4(vec3(0.36, 0.45, 0.58) * a, a * 0.4);
          }`,
        uniforms: { uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  useFrame(({ clock }) => {
    mat.uniforms.uTime!.value = clock.elapsedTime;
  });
  return (
    <group>
      {[0, 4, 8].map((dz, i) => (
        <mesh key={i} material={mat} position={[0, floorY + height / 2, z - dz]} raycast={() => null}>
          <planeGeometry args={[width, height]} />
        </mesh>
      ))}
    </group>
  );
}
