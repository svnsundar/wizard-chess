import { boardFromFen } from '../engine/GameController';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Square } from '../engine/types';
import { useGame, useScene } from '../runtime';
import { squareToWorld } from './coords';

const Y = 0.012;

/** Gold L-shaped brackets on the four corners of a square, gently breathing. */
function CornerBrackets({ square }: { square: Square }) {
  const ref = useRef<THREE.Group>(null);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 0.6), toneMapped: false }), []);
  const [x, z] = squareToWorld(square);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const s = 1 + Math.sin(clock.elapsedTime * 4) * 0.035;
    ref.current.scale.set(s, 1, s);
  });
  const arm = 0.2;
  const w = 0.045;
  const h = 0.47;
  return (
    <group ref={ref} position={[x, Y + 0.004, z]}>
      {[
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].map(([sx, sz], i) => (
        <group key={i} position={[sx! * h, 0, sz! * h]}>
          <mesh position={[-sx! * (arm / 2 - w / 2), 0, 0]} material={mat}>
            <boxGeometry args={[arm, 0.01, w]} />
          </mesh>
          <mesh position={[0, 0, -sz! * (arm / 2 - w / 2)]} material={mat}>
            <boxGeometry args={[w, 0.01, arm]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** A soft glowing rune ring on a legal target square (ember red for captures). */
function TargetRing({ square, capture, phase }: { square: Square; capture: boolean; phase: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const [x, z] = squareToWorld(square);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: capture ? new THREE.Color(2.4, 0.45, 0.15) : new THREE.Color(1.9, 1.25, 0.45),
        transparent: true,
        opacity: 0.8,
        toneMapped: false,
        depthWrite: false,
      }),
    [capture],
  );
  useFrame(({ clock }) => {
    mat.opacity = 0.55 + Math.sin(clock.elapsedTime * 3 + phase) * 0.25;
    if (ref.current) ref.current.rotation.z = clock.elapsedTime * 0.4;
  });
  return (
    <mesh ref={ref} position={[x, Y, z]} rotation-x={-Math.PI / 2} material={mat} raycast={() => null}>
      {capture ? <ringGeometry args={[0.36, 0.45, 6]} /> : <ringGeometry args={[0.12, 0.18, 24]} />}
    </mesh>
  );
}

function SquareTint({ square, color, opacity, pulse = 0 }: { square: Square; color: THREE.ColorRepresentation; opacity: number; pulse?: number }) {
  const [x, z] = squareToWorld(square);
  const mat = useMemo(
    () => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, toneMapped: false, depthWrite: false }),
    [color, opacity],
  );
  useFrame(({ clock }) => {
    if (pulse) mat.opacity = opacity * (0.55 + 0.45 * Math.sin(clock.elapsedTime * pulse));
  });
  return (
    <mesh position={[x, Y - 0.004, z]} rotation-x={-Math.PI / 2} material={mat} raycast={() => null}>
      <planeGeometry args={[0.98, 0.98]} />
    </mesh>
  );
}

export function Markers() {
  const selected = useScene((s) => s.selected);
  const targets = useScene((s) => s.legalTargets);
  const hovered = useScene((s) => s.hovered);
  const hint = useScene((s) => s.hint);
  const history = useGame((s) => s.history);
  const status = useGame((s) => s.status);
  const fen = useGame((s) => s.fen);
  const board = useMemo(() => boardFromFen(fen), [fen]);
  const last = history.at(-1);
  const kingInCheck = status.inCheck
    ? (Object.entries(board).find(([, p]) => p?.type === 'k' && p.color === status.turn)?.[0] as Square | undefined)
    : undefined;

  return (
    <group>
      {last && <SquareTint square={last.from} color="#c99a4a" opacity={0.16} />}
      {last && <SquareTint square={last.to} color="#c99a4a" opacity={0.24} />}
      {hovered && hovered !== selected && <SquareTint square={hovered} color="#fff2cc" opacity={0.08} />}
      {kingInCheck && <SquareTint square={kingInCheck} color="#ff2a10" opacity={0.6} pulse={5} />}
      {hint && <SquareTint square={hint.from} color="#5cc8ff" opacity={0.45} pulse={4} />}
      {hint && <SquareTint square={hint.to} color="#5cc8ff" opacity={0.55} pulse={4} />}
      {selected && <CornerBrackets square={selected} />}
      {targets.map((t, i) => (
        <TargetRing key={t} square={t} capture={!!board[t] || isEnPassant(selected, t, board)} phase={i * 0.7} />
      ))}
    </group>
  );
}


function isEnPassant(from: Square | null, to: Square, board: ReturnType<typeof boardFromFen>) {
  if (!from) return false;
  const p = board[from];
  return p?.type === 'p' && from[0] !== to[0] && !board[to];
}
