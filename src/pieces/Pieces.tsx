import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Actor } from '../director/SceneModel';
import { dying, motions } from '../director/motion';
import type { Color } from '../engine/types';
import { director, gameStore, sceneStore } from '../runtime';
import { squareToWorld } from '../scene/coords';
import { usePieceInstance } from './assets';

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

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const facing = (c: Color) => (c === 'w' ? 0 : Math.PI);

/** Eye glow levels: resting, hovered, selected, on the move, king in check. */
const GLOW = { rest: 1, hover: 1.7, selected: 2.6, moving: 2.1, check: 3.2 };

function Piece({ actor }: { actor: Actor }) {
  const ref = useRef<THREE.Group>(null);
  const instance = usePieceInstance(actor.color, actor.type);
  const blobRef = useRef<THREE.Mesh>(null);
  const blobMat = useMemo(() => blobMaterial.clone(), []);
  const selected = useRef(false);
  const lit = useRef(false);
  const glow = useRef(GLOW.rest);

  useEffect(
    () =>
      sceneStore.subscribe((s) => {
        selected.current = s.selected === actor.square;
        lit.current = selected.current || s.hovered === actor.square;
      }),
    [actor.square],
  );

  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const t = performance.now();
    const m = motions.get(actor.id);
    let x: number, z: number, y = 0;
    let face = facing(actor.color);
    if (m) {
      const k = Math.min(1, (t - m.start) / m.duration);
      const e = easeInOut(k);
      const [fx, fz] = squareToWorld(m.from);
      const [tx, tz] = squareToWorld(m.to);
      x = fx + (tx - fx) * e;
      z = fz + (tz - fz) * e;
      y = Math.sin(Math.PI * k) * m.arc;
      // turn to face the direction of travel, then back at the end
      if (k < 1 && (tx !== fx || tz !== fz)) face = Math.atan2(-(tx - fx), -(tz - fz));
    } else {
      [x, z] = squareToWorld(actor.square);
      if (selected.current) y = 0.14;
    }
    // Ease toward the target so reconciliation snaps and selection lifts never pop.
    const damp = m ? 1 : 1 - Math.exp(-dt * 14);
    g.position.x += (x - g.position.x) * damp;
    g.position.z += (z - g.position.z) * damp;
    g.position.y += (y - g.position.y) * (m ? 1 : 1 - Math.exp(-dt * 10));
    let dr = face - g.rotation.y;
    dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    g.rotation.y += dr * (1 - Math.exp(-dt * 9));

    const d = dying.get(actor.id);
    if (d) {
      const k = Math.min(1, (t - d.start) / d.duration);
      g.position.y = -k * 0.6;
      g.rotation.x = k * 0.5;
    }
    const blob = blobRef.current;
    if (blob) {
      blob.position.set(g.position.x, 0.004, g.position.z);
      const lift = Math.max(0, g.position.y);
      blob.scale.setScalar(1 + lift * 0.5);
      blob.visible = g.position.y > -0.3;
      (blob.material as THREE.MeshBasicMaterial).opacity = 0.9 / (1 + lift * 2.5);
    }
    // Eyes and gems brighten when hovered, selected, moving, or when the king is in check.
    const st = gameStore.getState().status;
    const inCheck = actor.type === 'k' && st.inCheck && st.turn === actor.color && !sceneStore.getState().animating;
    let want = GLOW.rest;
    if (m) want = GLOW.moving;
    else if (selected.current) want = GLOW.selected;
    else if (lit.current) want = GLOW.hover;
    if (inCheck) want = GLOW.check * (0.8 + 0.2 * Math.sin(t / 120));
    glow.current += (want - glow.current) * (1 - Math.exp(-dt * 10));
    instance.setGlow(glow.current);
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
