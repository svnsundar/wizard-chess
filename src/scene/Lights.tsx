/**
 * Phase 2 lighting: cool moonlit key with soft shadows and warm fire-coloured fills at
 * the four corners. Phase 3 replaces this with the full torch-lit dungeon hall.
 */
export function Lights() {
  return (
    <>
      <color attach="background" args={['#07080c']} />
      <fog attach="fog" args={['#0b0d13', 14, 34]} />
      <hemisphereLight args={['#9fb2d4', '#2a2018', 0.75]} />
      <directionalLight
        position={[-4, 12, 7]}
        intensity={1.9}
        color="#b9c8e6"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-camera-near={1}
        shadow-camera-far={30}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      {[
        [-6.5, 2.4, 3],
        [6.5, 2.4, 3],
        [-6.5, 2.4, -4],
        [6.5, 2.4, -4],
      ].map((p, i) => (
        <pointLight key={i} position={p as [number, number, number]} color="#ff9a4a" intensity={9} distance={14} decay={2} />
      ))}
    </>
  );
}
