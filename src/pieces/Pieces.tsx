import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Actor } from '../director/SceneModel';
import { drawn, endPoses, facing, fallen, hidden, poses } from '../director/choreo/poses';
import { hitStop } from '../fx/hitStop';
import { director, gameStore, sceneStore } from '../runtime';
import { shake } from '../fx/shake';
import { squareToWorld } from '../scene/coords';
import { usePieceInstance } from './assets';
import { dormancy } from './dormancy';
import { dustCoat } from './dustCoat';

/** Snapshot of the director's actors, refreshed whenever the scene model changes. */
function useActors(): Actor[] {
  const [actors, setActors] = useState(() => director.model.all().map((a) => ({ ...a })));
  useEffect(
    () =>
      director.subscribe((e) => {
        if (e.type === 'model' || e.type === 'idle' || e.type === 'sequence-end') {
          setActors(director.model.all().map((a) => ({ ...a })));
        }
      }),
    [],
  );
  return actors;
}

/** Soft radial blob used as a contact shadow under every piece. */
const blobTexture = (() => {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const blobMaterial = new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false, opacity: 0.9 });
const blobGeometry = new THREE.PlaneGeometry(1.05, 1.05).rotateX(-Math.PI / 2);


/** Eye glow levels: resting, hovered, selected, on the move, king in check. */
const GLOW = { rest: 1, hover: 1.7, selected: 2.6, moving: 2.1, check: 3.2, hint: 2.8 };

function Piece({ actor }: { actor: Actor }) {
  const ref = useRef<THREE.Group>(null);
  const instance = usePieceInstance(actor.color, actor.type);
  const blobRef = useRef<THREE.Mesh>(null);
  const blobMat = useMemo(() => blobMaterial.clone(), []);
  const selected = useRef(false);
  const lit = useRef(false);
  const hinted = useRef(false);
  const coat = useMemo(() => dustCoat(instance.root), [instance]);
  useEffect(() => () => coat.dispose(), [coat]);
  const glow = useRef(GLOW.rest);
  const clip = useRef<string | undefined>(undefined);

  useEffect(
    () =>
      sceneStore.subscribe((s) => {
        selected.current = s.selected === actor.square;
        lit.current = selected.current || s.hovered === actor.square;
        hinted.current = s.hint?.from === actor.square;
      }),
    [actor.square],
  );

  useEffect(() => () => void drawn.delete(actor.id), [actor.id]);

  useFrame((_, frameDt) => {
    const g = ref.current;
    if (!g) return;
    const dt = frameDt * hitStop.scale();
    // broken apart or fallen off the board: the rubble has taken its place
    const gone = hidden.has(actor.id) || fallen.has(actor.id);
    g.visible = !gone;
    if (blobRef.current) blobRef.current.visible = !gone;
    if (gone) return;
    g.rotation.order = 'YXZ'; // turn, then lean forward/back, then rock side to side
    const t = performance.now();
    const wake = dormancy.state(actor.id);
    coat.set(wake.dust);
    const pose = poses.get(actor.id) ?? endPoses.get(actor.id);
    if (pose) {
      // the choreography is driving this statue: show its pose exactly
      g.position.set(pose.x, pose.y, pose.z);
      g.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ');
      g.scale.setScalar(pose.scale ?? 1);
    } else {
      g.scale.setScalar(1);
      // at rest on its square; ease there so reconciliation never pops
      const [x, z] = squareToWorld(actor.square);
      // a rook's stomp makes resting statues quiver on their plinths
      const quake = shake.tremor();
      const y = wake.lift + (selected.current ? 0.14 : 0) + (quake > 0 ? Math.abs(Math.sin(t / 23 + x * 3 + z * 5)) * quake * 0.025 : 0);
      const k = 1 - Math.exp(-dt * 14);
      g.position.x += (x - g.position.x) * k;
      g.position.z += (z - g.position.z) * k;
      g.position.y += (y - g.position.y) * (1 - Math.exp(-dt * (wake.lift > 0 ? 30 : 10)));
      let dr = facing(actor.color) - g.rotation.y;
      dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      g.rotation.y += dr * (1 - Math.exp(-dt * 9));
      // hovered: the statue shifts its weight from foot to foot
      const sway = lit.current && !selected.current ? Math.sin(t / 260) * 0.035 : 0;
      g.rotation.z += (sway - g.rotation.z) * (1 - Math.exp(-dt * 8));
      g.rotation.x += (0 - g.rotation.x) * (1 - Math.exp(-dt * 8));
    }
    drawn.set(actor.id, { x: g.position.x, y: g.position.y, z: g.position.z, yaw: g.rotation.y, pitch: g.rotation.x, roll: g.rotation.z });
    const blob = blobRef.current;
    if (blob) {
      blob.position.set(g.position.x, 0.004, g.position.z);
      const lift = Math.max(0, g.position.y);
      blob.scale.setScalar(1 + lift * 0.5);
      blob.visible = g.position.y > -0.3 && Math.abs(g.position.x) < 5.7 && Math.abs(g.position.z) < 5.7;
      (blob.material as THREE.MeshBasicMaterial).opacity = 0.9 / (1 + lift * 2.5);
    }
    // Eyes and gems brighten when hovered, selected, moving, or when the king is in check.
    const st = gameStore.getState().status;
    const inCheck = actor.type === 'k' && st.inCheck && st.turn === actor.color && !sceneStore.getState().animating && !endPoses.has(actor.id);
    let want = GLOW.rest;
    if (pose?.glow !== undefined) want = pose.glow;
    else if (pose && pose.y > -0.2) want = GLOW.moving;
    else if (selected.current) want = GLOW.selected;
    else if (lit.current) want = GLOW.hover;
    else if (hinted.current) want = GLOW.hint * (0.75 + 0.25 * Math.sin(t / 150));
    if (inCheck) want = GLOW.check * (0.8 + 0.2 * Math.sin(t / 120));
    // dormant statues' eyes are dark; they flare as they wake
    want = want * (1 - wake.dust) + wake.flare;
    glow.current += (want - glow.current) * (1 - Math.exp(-dt * 10));
    instance.setGlow(glow.current);
    // real models with animation clips act out what the choreography is doing
    if (pose?.clip !== clip.current) {
      clip.current = pose?.clip;
      instance.play(pose?.clip ?? 'idle', { loop: !pose?.clip || pose.clip === 'walk' });
    }
    instance.update(dt);
  });

  const [x0, z0] = squareToWorld(actor.square);
  return (
    <>
    <mesh ref={blobRef} geometry={blobGeometry} material={blobMat} position={[x0, 0.004, z0]} renderOrder={1} raycast={() => null} />
    <group ref={ref} position={[x0, 0, z0]} rotation-y={facing(actor.color)} name={`piece-${actor.id}`}>
      <primitive object={instance.root} />
      <primitive object={instance.hitProxy} userData={{ actorId: actor.id }} />
    </group>
    </>
  );
}

export function Pieces() {
  const actors = useActors();
  return (
    <group>
      {actors.map((a) => (
        <Piece key={`${a.id}-${a.type}`} actor={a} />
      ))}
    </group>
  );
}
