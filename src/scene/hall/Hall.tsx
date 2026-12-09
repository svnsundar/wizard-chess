import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Fire } from '../../fx/Fire';
import { FlickerLight } from '../../fx/FlickerLight';
import { CorridorHaze, GroundFog, LightShaft } from '../../fx/Atmosphere';
import { DustMotes, Embers } from '../../fx/Particles';
import type { QualityProfile } from '../quality';
import { floorMaps, stoneMaterial, wallMaps } from '../textures/stone';
import { BRAZIERS, HALL, TORCHES, buildFloor, buildHallStone } from './hallGeometry';

const Y0 = HALL.floorY;

function niNoUv(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (out.getAttribute('uv')) out.deleteAttribute('uv');
  return out;
}
const BOWL_Y = Y0 + 1.55;

/** Iron brazier on a tripod: legs, a ribbed bowl and glowing coals. */
function useBrazierGeometry() {
  return useMemo(() => {
    const iron: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = new THREE.CylinderGeometry(0.035, 0.05, 1.7, 6);
      leg.rotateZ(0.32);
      leg.rotateY(a);
      leg.translate(Math.cos(a) * 0.32, Y0 + 0.8, -Math.sin(a) * 0.32);
      iron.push(leg);
      const foot = new THREE.BoxGeometry(0.16, 0.05, 0.16);
      foot.translate(Math.cos(a) * 0.6, Y0 + 0.025, -Math.sin(a) * 0.6);
      iron.push(foot);
    }
    const ring = new THREE.TorusGeometry(0.42, 0.03, 6, 20);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, Y0 + 0.9, 0);
    iron.push(ring);
    const bowl = new THREE.LatheGeometry(
      [
        [0.0, -0.32],
        [0.18, -0.3],
        [0.42, -0.14],
        [0.56, 0.06],
        [0.6, 0.1],
        [0.56, 0.1],
        [0.52, 0.06],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      24,
    );
    bowl.translate(0, BOWL_Y, 0);
    iron.push(bowl);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rib = new THREE.BoxGeometry(0.05, 0.36, 0.05);
      rib.rotateZ(-0.7);
      rib.rotateY(a);
      rib.translate(Math.cos(a) * 0.46, BOWL_Y - 0.08, -Math.sin(a) * 0.46);
      iron.push(rib);
    }
    const coals = new THREE.SphereGeometry(0.5, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    coals.scale(1, 0.25, 1);
    coals.translate(0, BOWL_Y + 0.02, 0);
    return {
      iron: mergeGeometries(iron.map(niNoUv))!,
      coals,
    };
  }, []);
}

/** A wall torch: iron bracket, wooden haft, pitch-soaked head. */
function useTorchGeometry() {
  return useMemo(() => {
    const parts: THREE.BufferGeometry[] = [];
    const bracket = new THREE.BoxGeometry(0.08, 0.08, 0.5);
    bracket.translate(0, -0.25, -0.25);
    parts.push(bracket);
    const cup = new THREE.CylinderGeometry(0.1, 0.06, 0.18, 8);
    cup.translate(0, -0.2, -0.5);
    parts.push(cup);
    const haft = new THREE.CylinderGeometry(0.045, 0.035, 0.7, 6);
    haft.rotateX(-0.35);
    haft.translate(0, -0.05, -0.58);
    parts.push(haft);
    return mergeGeometries(parts.map(niNoUv))!;
  }, []);
}

export function Hall({ quality }: { quality: QualityProfile }) {
  const stone = useMemo(() => buildHallStone(), []);
  const floor = useMemo(() => buildFloor(), []);
  const stoneMat = useMemo(() => stoneMaterial(wallMaps(), { color: '#b4ada4' }), []);
  const floorMat = useMemo(
    () => stoneMaterial(floorMaps(), { color: '#c4c0ba', roughness: 0.78, normalScale: new THREE.Vector2(1.2, 1.2) }),
    [],
  );
  const ironMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.55, metalness: 0.45 }), []);
  const coalMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#1a0d08', emissive: new THREE.Color(1.3, 0.3, 0.06), roughness: 1, toneMapped: false }),
    [],
  );
  const brazier = useBrazierGeometry();
  const torch = useTorchGeometry();

  const fireTops = useMemo(() => BRAZIERS.map(([x, z]) => [x, BOWL_Y + 0.05, z] as [number, number, number]), []);
  // Torches on pillars face the nave: rotate each so the bracket comes out of the pillar.
  const torches = TORCHES;

  return (
    <group>
      <mesh geometry={stone} material={stoneMat} receiveShadow castShadow raycast={() => null} />
      <mesh geometry={floor} material={floorMat} receiveShadow raycast={() => null} />

      {BRAZIERS.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh geometry={brazier.iron} material={ironMat} castShadow raycast={() => null} />
          <mesh geometry={brazier.coals} material={coalMat} raycast={() => null} />
        </group>
      ))}
      {fireTops.map((p, i) => (
        <Fire key={i} position={p} width={0.95} height={1.45} intensity={0.9} seed={i * 2.3} />
      ))}
      {fireTops.slice(0, quality.fireLights).map((p, i) => (
        <FlickerLight key={i} position={[p[0], p[1] + 0.7, p[2]]} intensity={14} distance={17} seed={i} />
      ))}

      {torches.map(([x, y, z], i) => (
        <group key={i} position={[x, y, z]} rotation-y={x < 0 ? -Math.PI / 2 : Math.PI / 2}>
          <mesh geometry={torch} material={ironMat} raycast={() => null} />
          <Fire position={[0, 0.3, -0.7]} width={0.38} height={0.62} intensity={1} seed={10 + i * 1.7} />
        </group>
      ))}
      {quality.torchLights &&
        torches
          .filter((_, i) => i % 2 === 0 || i < 4)
          .slice(0, 4)
          .map(([x, y, z], i) => (
            <FlickerLight key={i} position={[x * 0.93, y + 0.6, z]} intensity={4} distance={8} seed={20 + i} color="#ff9a50" />
          ))}

      {quality.corridorLight && <pointLight position={[0, 2.6, -30]} color="#6f8fbf" intensity={18} distance={26} decay={1.4} />}

      <Embers sources={fireTops} perSource={Math.round(60 * quality.particles)} />
      <DustMotes count={Math.round(420 * quality.particles)} />
      {quality.groundFog && <GroundFog floorY={Y0} width={HALL.wallX * 2} zFrom={HALL.nearZ - 2} zTo={HALL.farZ - 8} />}
      <CorridorHaze z={HALL.farZ - 12} width={HALL.corridorHalf * 2.2} height={7} floorY={Y0} />
      {quality.lightShafts && (
        <>
          <LightShaft from={[-7, 13, -11]} to={[-1.5, Y0, -0.5]} width={2.6} />
          <LightShaft from={[6, 13, -9]} to={[2.5, Y0, 1.5]} width={2.2} opacity={0.05} />
        </>
      )}
    </group>
  );
}
