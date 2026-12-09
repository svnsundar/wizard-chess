import { useMemo } from 'react';
import * as THREE from 'three';
import { useGame } from '../runtime';
import { createBoardTexture, createLabelTexture } from './boardTexture';

const BORDER = 1.1;
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

/**
 * Glowing file letters and rank numbers on the border, upright for whoever is playing.
 * For black the whole set turns 180° and the strips are drawn in reverse order, so every
 * label still sits beside the file or rank it names.
 */
function EdgeLabels() {
  const mode = useGame((s) => s.mode);
  const humanColor = useGame((s) => s.humanColor);
  const black = mode === 'ai' && humanColor === 'b';
  const files = useMemo(() => createLabelTexture(black ? [...FILES].reverse() : FILES), [black]);
  const ranks = useMemo(() => createLabelTexture(black ? [...RANKS].reverse() : RANKS, true), [black]);
  const mat = (map: THREE.Texture) => <meshBasicMaterial map={map} transparent toneMapped={false} depthWrite={false} />;
  const off = 4 + BORDER * 0.38;
  return (
    <group rotation-y={black ? Math.PI : 0}>
      <mesh position={[0, 0.065, off]} rotation-x={-Math.PI / 2} raycast={() => null}>
        <planeGeometry args={[8, 0.55]} />
        {mat(files)}
      </mesh>
      <mesh position={[-off, 0.065, 0]} rotation-x={-Math.PI / 2} raycast={() => null}>
        <planeGeometry args={[0.55, 8]} />
        {mat(ranks)}
      </mesh>
      <mesh position={[off, 0.065, 0]} rotation-x={-Math.PI / 2} raycast={() => null}>
        <planeGeometry args={[0.55, 8]} />
        {mat(ranks)}
      </mesh>
    </group>
  );
}

export function Board() {
  const boardTex = useMemo(() => createBoardTexture(), []);
  const stone = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6d655b', roughness: 0.92, metalness: 0 }),
    [],
  );
  const stoneDark = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#3b3631', roughness: 0.95 }),
    [],
  );


  const outer = 8 + BORDER * 2;
  return (
    <group>
      {/* playing surface */}
      <mesh
        rotation-x={-Math.PI / 2}
        receiveShadow
        name="board-surface"
        userData={{ boardSurface: true }}
      >
        <planeGeometry args={[8, 8]} />
        <meshStandardMaterial map={boardTex} roughness={0.55} metalness={0.02} />
      </mesh>
      {/* raised carved border: four slabs */}
      {[
        [0, 4 + BORDER / 2, outer, BORDER],
        [0, -4 - BORDER / 2, outer, BORDER],
        [4 + BORDER / 2, 0, BORDER, 8],
        [-4 - BORDER / 2, 0, BORDER, 8],
      ].map(([x, z, w, d], i) => (
        <mesh key={i} position={[x!, -0.06, z!]} receiveShadow castShadow material={stone}>
          <boxGeometry args={[w!, 0.24, d!]} />
        </mesh>
      ))}
      {/* inner lip */}
      <mesh position={[0, -0.13, 0]} material={stoneDark} receiveShadow>
        <boxGeometry args={[8.12, 0.2, 8.12]} />
      </mesh>
      {/* plinth under everything */}
      <mesh position={[0, -0.45, 0]} material={stoneDark} receiveShadow>
        <boxGeometry args={[outer + 0.5, 0.6, outer + 0.5]} />
      </mesh>
      <EdgeLabels />
    </group>
  );
}
