import { useMemo } from 'react';
import * as THREE from 'three';
import { useGame } from '../runtime';
import { createBoardMaps, createCarvedBorderMaps, createCornerMaps, createLabelTexture } from './boardTexture';
import { borderMaps, stoneMaterial } from './textures/stone';
import { applyBoxUV } from './textures/canvasMaps';

/** Board dimensions (world units; one square = 1). */
export const BOARD = {
  /** Thin glowing rune strip right at the board edge. */
  strip: 0.36,
  stripTop: 0.035,
  /** Wide carved outer border. */
  border: 1.3,
  borderTop: -0.015,
  cornerTop: 0.07,
  /** Floor of the hall. */
  floorY: -0.75,
} as const;

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const AMBER = new THREE.Color(2.6, 1.45, 0.45);

/**
 * Glowing rune labels on the thin strip, upright for whoever is playing. For black the
 * whole set turns 180° and the strips are drawn in reverse order, so every label still
 * sits beside the file or rank it names.
 */
function EdgeLabels() {
  const mode = useGame((s) => s.mode);
  const humanColor = useGame((s) => s.humanColor);
  const black = mode === 'ai' && humanColor === 'b';
  const files = useMemo(() => createLabelTexture(black ? [...FILES].reverse() : FILES, 1), [black]);
  const farFiles = useMemo(() => createLabelTexture(black ? FILES : [...FILES].reverse(), 5), [black]);
  const ranks = useMemo(() => createLabelTexture(black ? [...RANKS].reverse() : RANKS, 3), [black]);
  const ranksR = useMemo(() => createLabelTexture(black ? RANKS : [...RANKS].reverse(), 4), [black]);
  const mat = (map: THREE.Texture, dim = 1) => (
    <meshBasicMaterial
      map={map}
      color={AMBER.clone().multiplyScalar(dim)}
      transparent
      toneMapped={false}
      depthWrite={false}
      blending={THREE.AdditiveBlending}
    />
  );
  const off = 4 + BOARD.strip / 2;
  const y = BOARD.stripTop + 0.002;
  const h = BOARD.strip * 0.82;
  return (
    <group rotation-y={black ? Math.PI : 0}>
      <mesh position={[0, y, off]} rotation-x={-Math.PI / 2} raycast={() => null}>
        <planeGeometry args={[8, h]} />
        {mat(files)}
      </mesh>
      <mesh position={[0, y, -off]} rotation={[-Math.PI / 2, 0, Math.PI]} raycast={() => null}>
        <planeGeometry args={[8, h]} />
        {mat(farFiles, 0.55)}
      </mesh>
      {/* rank strips run along z: rotate so text reads from the player's seat */}
      <mesh position={[-off, y, 0]} rotation={[-Math.PI / 2, 0, -Math.PI / 2]} raycast={() => null}>
        <planeGeometry args={[8, h]} />
        {mat(ranks, 0.8)}
      </mesh>
      <mesh position={[off, y, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 2]} raycast={() => null}>
        <planeGeometry args={[8, h]} />
        {mat(ranksR, 0.8)}
      </mesh>
    </group>
  );
}

/** A slab whose length runs along x; its top face shows `top`, other faces `side`. */
function Slab({ length, depth, top, bottom, position, rotationY = 0, topMat, sideMat }: {
  length: number; depth: number; top: number; bottom: number; position: [number, number]; rotationY?: number;
  topMat: THREE.Material; sideMat: THREE.Material;
}) {
  const geom = useMemo(() => {
    const g = new THREE.BoxGeometry(length, top - bottom, depth);
    return g;
  }, [length, depth, top, bottom]);
  const mats = useMemo(() => [sideMat, sideMat, topMat, sideMat, sideMat, sideMat], [sideMat, topMat]);
  return (
    <mesh
      geometry={geom}
      material={mats}
      position={[position[0], (top + bottom) / 2, position[1]]}
      rotation-y={rotationY}
      receiveShadow
      castShadow
    />
  );
}

export function Board() {
  const surface = useMemo(() => {
    const m = createBoardMaps();
    return new THREE.MeshStandardMaterial({
      map: m.map,
      normalMap: m.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: m.roughnessMap,
      roughness: 1,
      metalness: 0,
    });
  }, []);

  const mats = useMemo(() => {
    const side = stoneMaterial(borderMaps());
    side.map = side.map!.clone();
    side.map.repeat.set(1, 0.5);
    const strip = new THREE.MeshStandardMaterial({ color: '#2f2b27', roughness: 0.7 });
    const carved = [11, 12, 13, 14].map((seed) => {
      const m = createCarvedBorderMaps(seed);
      return new THREE.MeshStandardMaterial({ ...m, roughness: 1, normalScale: new THREE.Vector2(1.4, 1.4) });
    });
    const corners = [21, 22, 23, 24].map((seed) => {
      const m = createCornerMaps(seed);
      return new THREE.MeshStandardMaterial({ ...m, roughness: 1, normalScale: new THREE.Vector2(1.4, 1.4) });
    });
    return { side, strip, carved, corners };
  }, []);

  const plinth = useMemo(() => {
    const m = stoneMaterial(borderMaps(), { color: '#8a8278' });
    const w = 8 + 2 * (BOARD.strip + BOARD.border);
    const g = applyBoxUV(new THREE.BoxGeometry(w + 0.7, 0.32, w + 0.7), 0.35);
    g.translate(0, BOARD.floorY + 0.16, 0);
    return { g, m };
  }, []);

  const s = BOARD.strip;
  const b = BOARD.border;
  const inner = 4 + s; // outer edge of the strip
  const bc = inner + b / 2; // centre line of the border slabs
  const stripLen = 8 + 2 * s;

  return (
    <group>
      {/* playing surface */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow name="board-surface" userData={{ boardSurface: true }} material={surface}>
        <planeGeometry args={[8, 8]} />
      </mesh>
      {/* body under the surface */}
      <mesh position={[0, -0.31, 0]} material={mats.side} receiveShadow>
        <boxGeometry args={[8, 0.58, 8]} />
      </mesh>

      {/* thin rune strip */}
      {[0, 1, 2, 3].map((i) => (
        <Slab
          key={`s${i}`}
          length={i < 2 ? stripLen : 8}
          depth={s}
          top={BOARD.stripTop}
          bottom={-0.4}
          position={i === 0 ? [0, 4 + s / 2] : i === 1 ? [0, -4 - s / 2] : i === 2 ? [4 + s / 2, 0] : [-4 - s / 2, 0]}
          rotationY={i >= 2 ? Math.PI / 2 : 0}
          topMat={mats.strip}
          sideMat={mats.strip}
        />
      ))}

      {/* wide carved border, near/far run full width between the corner stones */}
      {[0, 1, 2, 3].map((i) => (
        <Slab
          key={`b${i}`}
          length={stripLen}
          depth={b}
          top={BOARD.borderTop}
          bottom={BOARD.floorY + 0.3}
          position={i === 0 ? [0, bc] : i === 1 ? [0, -bc] : i === 2 ? [bc, 0] : [-bc, 0]}
          rotationY={i === 0 ? 0 : i === 1 ? Math.PI : i === 2 ? Math.PI / 2 : -Math.PI / 2}
          topMat={mats.carved[i]!}
          sideMat={mats.side}
        />
      ))}
      {/* corner stones */}
      {[
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ].map(([sx, sz], i) => (
        <Slab
          key={`c${i}`}
          length={b}
          depth={b}
          top={BOARD.cornerTop}
          bottom={BOARD.floorY + 0.3}
          position={[sx! * bc, sz! * bc]}
          topMat={mats.corners[i]!}
          sideMat={mats.side}
        />
      ))}
      {/* stepped plinth on the hall floor */}
      <mesh geometry={plinth.g} material={plinth.m} receiveShadow castShadow />
      <EdgeLabels />
    </group>
  );
}
