import type { QualityProfile } from './quality';

/**
 * Cool moonlight from high up (the only shadow-casting light) against warm firelight
 * from the braziers (in Hall), a dim cool hemisphere fill, and blue-grey distance fog.
 */
export function Lights({ quality }: { quality: QualityProfile }) {
  return (
    <>
      <color attach="background" args={['#0a0d13']} />
      <fog attach="fog" args={['#2a3442', 22, 56]} />
      <hemisphereLight args={['#93a7c9', '#3d3024', 1.35]} />
      <ambientLight color="#ffb27a" intensity={0.12} />
      <directionalLight
        position={[-6, 14, 5]}
        intensity={1.6}
        color="#b4c4e2"
        castShadow
        shadow-mapSize={[quality.shadowMapSize, quality.shadowMapSize]}
        shadow-camera-left={-7.5}
        shadow-camera-right={7.5}
        shadow-camera-top={7.5}
        shadow-camera-bottom={-7.5}
        shadow-camera-near={2}
        shadow-camera-far={32}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />
      {/* soft warm key from in front of the board so the near pieces read like the mockup */}
      <spotLight
        position={[0, 9, 13]}
        angle={0.55}
        penumbra={0.9}
        intensity={48}
        distance={30}
        decay={1.6}
        color="#ffdcb8"
      />
    </>
  );
}
