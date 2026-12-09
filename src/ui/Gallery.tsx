import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Color, PieceType } from '../engine/types';
import { assets } from '../pieces/assets';

/**
 * Open with ?gallery: every piece for both sides in two rows, lit like a studio turntable,
 * laid out like references/piece-sheet.jpg for side-by-side comparison.
 * ?gallery&spin turns them slowly; ?gallery&lod=1 shows the lighter LOD.
 */
const ORDER: PieceType[] = ['p', 'r', 'n', 'b', 'q', 'k'];

function Exhibit({ color, type, x, z, spin, lod }: { color: Color; type: PieceType; x: number; z: number; spin: boolean; lod: number }) {
  const inst = useMemo(() => assets.get(color, type).instantiate(), [color, type]);
  const ref = useRef<THREE.Group>(null);
  useMemo(() => {
    const l = inst.root as THREE.LOD;
    if (l.isLOD) l.autoUpdate = false;
    l.levels.forEach((lv, i) => (lv.object.visible = i === Math.min(lod, l.levels.length - 1)));
  }, [inst, lod]);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.y = (spin ? clock.elapsedTime * 0.4 : 0) + Math.PI - 0.35; // pieces face -z; turn them to the camera
    inst.setGlow(1.4);
  });
  return (
    <group ref={ref} position={[x, 0, z]}>
      <primitive object={inst.root} />
    </group>
  );
}

export function Gallery() {
  const q = new URLSearchParams(location.search);
  const spin = q.has('spin');
  const lod = Number(q.get('lod') ?? 0);
  // ?cam=x,y,z&at=x,y,z for close-ups
  const cam = (q.get('cam') ?? '0,5.2,9.4').split(',').map(Number) as [number, number, number];
  const at = (q.get('at') ?? '0,0.5,0').split(',').map(Number) as [number, number, number];
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#1b1f27' }}>
      <Canvas shadows="percentage" camera={{ position: cam, fov: 38 }} gl={{ toneMapping: THREE.ACESFilmicToneMapping }}>
        <color attach="background" args={['#1d222b']} />
        <hemisphereLight args={['#c8d2e4', '#2a2620', 1.1]} />
        <directionalLight position={[3, 6, 6]} intensity={2.4} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-6} shadow-camera-right={6} shadow-camera-top={4} shadow-camera-bottom={-4} />
        <directionalLight position={[-5, 3, -4]} intensity={1.1} color="#9fb4ff" />
        {(['w', 'b'] as Color[]).map((c, row) =>
          ORDER.map((t, i) => <Exhibit key={c + t} color={c} type={t} x={(i - 2.5) * 1.5} z={row === 0 ? -1.5 : 1.5} spin={spin} lod={lod} />),
        )}
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[30, 30]} />
          <meshStandardMaterial color="#2a2f38" roughness={0.9} />
        </mesh>
        <OrbitControls target={at} />
      </Canvas>
    </div>
  );
}
