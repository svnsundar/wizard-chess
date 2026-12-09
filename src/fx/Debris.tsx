import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { drawn, hidden } from '../director/choreo/poses';
import { assets } from '../pieces/assets';
import type { Chunk } from '../pieces/fracture';
import { DebrisWorld, type Shard } from './debris/DebrisWorld';
import { fxBus } from './fxBus';
import { hitStop } from './hitStop';

/**
 * Draws the rubble of shattered statues. Physics runs in DebrisWorld (Rapier, loaded on
 * first use); this component turns shards into meshes. Render objects are pooled per
 * chunk, so a capture allocates nothing once each statue has broken once.
 */

let rapier: Promise<typeof RAPIER_NS> | null = null;
function loadRapier() {
  rapier ??= import('@dimforge/rapier3d-compat').then(async (m) => {
    const R = (m as unknown as { default?: typeof RAPIER_NS }).default ?? (m as unknown as typeof RAPIER_NS);
    await R.init();
    return R;
  });
  return rapier;
}

interface Visual {
  group: THREE.Group;
  mats: THREE.Material[];
}

function makeVisual(chunk: Chunk): Visual {
  const group = new THREE.Group();
  const mats: THREE.Material[] = [];
  for (const part of chunk.parts) {
    // each shard fades on its own, so it gets its own copy of the material (textures shared)
    const m = part.material.clone();
    m.transparent = false;
    mats.push(m);
    const mesh = new THREE.Mesh(part.geometry, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    group.add(mesh);
  }
  return { group, mats };
}

const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpScale = new THREE.Vector3(1, 1, 1);
const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

export function Debris() {
  const root = useRef<THREE.Group>(null);
  const world = useRef<DebrisWorld | null>(null);
  const pool = useMemo(() => new Map<Chunk, Visual[]>(), []);
  const live = useMemo(() => new Map<number, { v: Visual; chunk: Chunk }>(), []);

  useEffect(() => {
    let disposed = false;
    // warm up the physics engine and the fracture cache in the background
    void loadRapier().then((R) => {
      if (!disposed) world.current ??= new DebrisWorld(R);
    });
    const idle = (globalThis as { requestIdleCallback?: (fn: () => void) => number }).requestIdleCallback ?? ((fn: () => void) => setTimeout(fn, 300));
    const warm = (['w', 'b'] as const).flatMap((c) => (['p', 'n', 'b', 'r', 'q', 'k'] as const).map((t) => [c, t] as const));
    const next = () => {
      const job = warm.shift();
      if (!job || disposed) return;
      assets.get(job[0], job[1]).chunks();
      idle(next);
    };
    idle(next);

    const off = fxBus.subscribe((e) => {
      if (e.type !== 'shatter') return;
      const spawn = (w: DebrisWorld) => {
        const p = e.pose;
        tmpEuler.set(p.pitch, p.yaw, p.roll, 'YXZ');
        tmpQuat.setFromEuler(tmpEuler);
        const matrix = new THREE.Matrix4().compose(tmpPos.set(p.x, p.y, p.z), tmpQuat, tmpScale);
        // the standing statues are obstacles the rubble bounces off
        w.setObstacles(
          [...drawn.entries()]
            .filter(([id, q]) => !hidden.has(id) && q.y > -0.3 && Math.abs(q.pitch) < 0.6 && Math.hypot(q.x - p.x, q.z - p.z) > 0.5)
            .map(([, q]) => ({ x: q.x, z: q.z })),
        );
        const hit = new THREE.Vector3(p.x - e.dirX * 0.3, e.far ? p.y + 0.3 : e.hitY, p.z - e.dirZ * 0.3);
        const chunks = assets.get(e.color, e.piece).chunks();
        const shards = w.shatter({ key: e.color + e.piece, chunks, matrix, dir: { x: e.dirX, z: e.dirZ }, hit, power: e.power });
        for (const s of shards) attach(s);
      };
      if (world.current) spawn(world.current);
      else void loadRapier().then((R) => spawn((world.current ??= new DebrisWorld(R))));
    });
    return () => {
      disposed = true;
      off();
      world.current?.dispose();
      world.current = null;
    };
  }, []);

  const attach = (s: Shard) => {
    const free = pool.get(s.chunk);
    const v = free?.pop() ?? makeVisual(s.chunk);
    for (const m of v.mats) {
      if (m.transparent) m.needsUpdate = true;
      m.transparent = false;
      m.opacity = 1;
      m.depthWrite = true;
    }
    v.group.position.copy(s.position);
    v.group.quaternion.copy(s.quaternion);
    v.group.visible = true;
    root.current?.add(v.group);
    live.set(s.id, { v, chunk: s.chunk });
  };

  useFrame((_, dt) => {
    const w = world.current;
    if (!w) return;
    w.update(Math.min(dt, 0.05) * hitStop.scale());
    const seen = new Set<number>();
    for (const s of w.shards) {
      const v = live.get(s.id)?.v;
      if (!v) continue;
      seen.add(s.id);
      v.group.position.copy(s.position);
      v.group.quaternion.copy(s.quaternion);
      if (s.opacity < 1) {
        for (const m of v.mats) {
          if (!m.transparent) {
            m.transparent = true;
            m.depthWrite = false;
            m.needsUpdate = true;
          }
          m.opacity = s.opacity;
        }
      }
    }
    // shards that are gone go back to the pool
    for (const [id, { v, chunk }] of live) {
      if (seen.has(id)) continue;
      live.delete(id);
      v.group.visible = false;
      root.current?.remove(v.group);
      const list = pool.get(chunk) ?? [];
      list.push(v);
      pool.set(chunk, list);
    }
  });

  return <group ref={root} name="debris" />;
}
