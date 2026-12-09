import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { boardFromFen } from '../engine/GameController';
import { movePath } from '../engine/lesson';
import type { MoveLesson } from '../director/sceneStore';
import { useGame, useScene } from '../runtime';
import { SQUARE_SIZE } from './coords';

/**
 * "Show me how it moves": every move the chosen piece could make, traced on the board as
 * a glowing path (an L for a knight) with light flowing out from the piece along it, and
 * a rune ring on each square it can reach (ember red where it would capture).
 */
const Y = 0.022;
const WIDTH = 0.085;

const toWorld = ([f, r]: [number, number]) => new THREE.Vector2((f - 3.5) * SQUARE_SIZE, (3.5 - r) * SQUARE_SIZE);

function ribbon(points: THREE.Vector2[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let dist = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const d = b.clone().sub(a);
    const len = d.length();
    const n = new THREE.Vector2(-d.y, d.x).normalize().multiplyScalar(WIDTH / 2);
    // extend each leg by half a width so the corner of an L is closed
    const ext = d.clone().normalize().multiplyScalar(i > 0 ? WIDTH / 2 : 0);
    const a0 = a.clone().sub(ext);
    const base = pos.length / 3;
    for (const [p, u, v] of [
      [a0.clone().add(n), dist, 0],
      [a0.clone().sub(n), dist, 1],
      [b.clone().add(n), dist + len, 0],
      [b.clone().sub(n), dist + len, 1],
    ] as const) {
      pos.push(p.x, Y + i * 0.001, p.y);
      uv.push(u, v);
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    dist += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const pathMaterial = (color: THREE.Color) =>
  new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: color }, uFade: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uFade;
      varying vec2 vUv;
      void main() {
        float edge = 1.0 - abs(vUv.y * 2.0 - 1.0);
        float band = fract(vUv.x * 0.55 - uTime * 0.9);
        float pulse = smoothstep(0.7, 1.0, band);
        // only as far as the light has travelled so far
        float reach = 1.0 - smoothstep(uFade * 7.0 - 0.3, uFade * 7.0, vUv.x);
        float a = pow(edge, 1.4) * (0.4 + 1.1 * pulse) * reach;
        gl_FragColor = vec4(uColor * (0.8 + 1.8 * pulse), a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

function Lesson({ lesson }: { lesson: MoveLesson }) {
  const fen = useGame((s) => s.fen);
  const board = useMemo(() => boardFromFen(fen), [fen]);
  const { paths, rings, material, ringMats, origin } = useMemo(() => {
    const material = pathMaterial(new THREE.Color(1.5, 1.05, 0.38));
    const paths = lesson.targets.map((t) => ribbon(movePath(lesson.piece, lesson.square, t).map(toWorld)));
    const capture = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.45, 0.15), transparent: true, toneMapped: false, depthWrite: false });
    const quiet = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.3, 0.45), transparent: true, toneMapped: false, depthWrite: false });
    const rings = lesson.targets.map((t) => {
      const own = board[lesson.square];
      const hit = board[t];
      const isCapture = !!hit && hit.color !== own?.color;
      const enPassant = lesson.piece === 'p' && t[0] !== lesson.square[0] && !hit;
      const [f, r] = [t.charCodeAt(0) - 97, Number(t[1]) - 1];
      return { pos: toWorld([f, r]), capture: isCapture || enPassant };
    });
    const [f, r] = [lesson.square.charCodeAt(0) - 97, Number(lesson.square[1]) - 1];
    return { paths, rings, material, ringMats: { capture, quiet }, origin: toWorld([f, r]) };
  }, [lesson, board]);

  useEffect(
    () => () => {
      paths.forEach((p) => p.dispose());
      material.dispose();
      ringMats.capture.dispose();
      ringMats.quiet.dispose();
    },
    [paths, material, ringMats],
  );

  useFrame(({ clock }, dt) => {
    material.uniforms.uTime!.value = clock.elapsedTime;
    material.uniforms.uFade!.value = Math.min(1.2, material.uniforms.uFade!.value + dt * 1.2);
    const o = 0.7 + 0.25 * Math.sin(clock.elapsedTime * 3.5);
    ringMats.capture.opacity = o;
    ringMats.quiet.opacity = o;
  });

  return (
    <group>
      <mesh position={[origin.x, Y, origin.y]} rotation-x={-Math.PI / 2} material={ringMats.quiet} raycast={() => null}>
        <ringGeometry args={[0.4, 0.46, 32]} />
      </mesh>
      {paths.map((g, i) => (
        <mesh key={i} geometry={g} material={material} raycast={() => null} renderOrder={2} />
      ))}
      {rings.map((r, i) => (
        <mesh key={i} position={[r.pos.x, Y + 0.002, r.pos.y]} rotation-x={-Math.PI / 2} material={r.capture ? ringMats.capture : ringMats.quiet} raycast={() => null}>
          {r.capture ? <ringGeometry args={[0.34, 0.44, 6]} /> : <circleGeometry args={[0.11, 20]} />}
        </mesh>
      ))}
    </group>
  );
}

export function LessonPaths() {
  const lesson = useScene((s) => s.lesson);
  return lesson ? <Lesson key={`${lesson.square}-${lesson.targets.join()}`} lesson={lesson} /> : null;
}
