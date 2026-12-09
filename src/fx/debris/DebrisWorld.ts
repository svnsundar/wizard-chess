import type RAPIER_NS from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Chunk } from '../../pieces/fracture';

type Rapier = typeof RAPIER_NS;
type Body = RAPIER_NS.RigidBody;

/**
 * Physics for shattered statues. Chunks become Rapier rigid bodies, are flung away from
 * the blow, tumble and scatter across the board (or fall off its edge into the dark),
 * and once they come to rest their bodies are removed and they sink into the board and
 * fade. Rendering lives in Debris.tsx; this class only owns bodies and shard state, so
 * it can be tested in Node.
 */

export type ShardState = 'flying' | 'sinking' | 'dead';

export interface Shard {
  id: number;
  chunk: Chunk;
  /** Key for pooling render objects (one pool per template). */
  key: string;
  body: Body | null;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  state: ShardState;
  age: number;
  /** Seconds spent sinking. */
  sink: number;
  /** 1 → 0 while sinking. */
  opacity: number;
}

export interface ShatterSpec {
  key: string;
  chunks: Chunk[];
  /** World transform of the statue at the moment it breaks. */
  matrix: THREE.Matrix4;
  /** Direction of the blow (world, horizontal). */
  dir: { x: number; z: number };
  /** Point the blow landed (world). */
  hit: THREE.Vector3;
  /** 0..1.5: how hard the chunks are flung. */
  power: number;
}

/** Board top is y = 0, the outer edge of its border at ±EDGE; the hall floor lies below. */
export const DEBRIS_WORLD = { edge: 5.66, floorY: -0.75, maxShards: 260, restAfter: 2.6, sinkTime: 1.5, sinkDepth: 0.35 };

const STEP = 1 / 60;

export class DebrisWorld {
  readonly world: RAPIER_NS.World;
  shards: Shard[] = [];
  private R: Rapier;
  private acc = 0;
  private nextId = 1;
  private obstacles: RAPIER_NS.Collider[] = [];
  private rand: () => number;

  constructor(R: Rapier, rand: () => number = Math.random) {
    this.R = R;
    this.rand = rand;
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    const e = DEBRIS_WORLD.edge;
    // the raised board with its border, and the hall floor around it
    this.world.createCollider(R.ColliderDesc.cuboid(e, 0.4, e).setTranslation(0, -0.4, 0).setFriction(0.9).setRestitution(0.12));
    this.world.createCollider(
      R.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, DEBRIS_WORLD.floorY - 0.5, 0).setFriction(0.9).setRestitution(0.1),
    );
  }

  /** Statues still standing, as cylinders the rubble bounces off. */
  setObstacles(points: { x: number; z: number }[]): void {
    for (const c of this.obstacles) this.world.removeCollider(c, false);
    this.obstacles = points.map((p) =>
      this.world.createCollider(this.R.ColliderDesc.cylinder(0.6, 0.3).setTranslation(p.x, 0.6, p.z).setFriction(0.6)),
    );
  }

  get bodies(): number {
    return this.world.bodies.len();
  }

  get alive(): number {
    return this.shards.length;
  }

  shatter(spec: ShatterSpec): Shard[] {
    const R = this.R;
    const out: Shard[] = [];
    const rot = new THREE.Quaternion().setFromRotationMatrix(spec.matrix);
    const dlen = Math.hypot(spec.dir.x, spec.dir.z) || 1;
    const dx = spec.dir.x / dlen;
    const dz = spec.dir.z / dlen;
    for (const chunk of spec.chunks) {
      const p = chunk.center.clone().applyMatrix4(spec.matrix);
      const desc = R.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setRotation({ x: rot.x, y: rot.y, z: rot.z, w: rot.w })
        .setLinearDamping(0.15)
        .setAngularDamping(0.4)
        .setCcdEnabled(true);
      const body = this.world.createRigidBody(desc);
      let col = chunk.hull.length >= 12 ? R.ColliderDesc.convexHull(chunk.hull) : null;
      col ??= R.ColliderDesc.ball(Math.min(0.2, chunk.radius * 0.7));
      this.world.createCollider(col.setDensity(2.4).setFriction(0.85).setRestitution(0.18), body);

      // fling: away from the blow, outward from the hit point, and up
      const m = body.mass();
      const ox = p.x - spec.hit.x;
      const oz = p.z - spec.hit.z;
      const ol = Math.hypot(ox, oz) || 1;
      const up = 0.5 + this.rand() * 1.4 + Math.max(0, p.y - spec.hit.y) * 0.8;
      const spread = 0.4 + this.rand() * 1.0;
      const push = 0.9 + this.rand() * 1.5;
      const v = {
        x: (dx * push + (ox / ol) * spread + (this.rand() - 0.5) * 1.2) * spec.power,
        y: up * spec.power,
        z: (dz * push + (oz / ol) * spread + (this.rand() - 0.5) * 1.2) * spec.power,
      };
      body.applyImpulse({ x: v.x * m, y: v.y * m, z: v.z * m }, true);
      const tq = 0.02 * m * spec.power;
      body.applyTorqueImpulse({ x: (this.rand() - 0.5) * tq, y: (this.rand() - 0.5) * tq, z: (this.rand() - 0.5) * tq }, true);

      const s: Shard = {
        id: this.nextId++,
        chunk,
        key: spec.key,
        body,
        position: p,
        quaternion: rot.clone(),
        state: 'flying',
        age: 0,
        sink: 0,
        opacity: 1,
      };
      out.push(s);
      this.shards.push(s);
    }
    // too much rubble at once: the oldest starts sinking early
    const flying = this.shards.filter((s) => s.state === 'flying');
    for (let i = 0; i < flying.length - DEBRIS_WORLD.maxShards; i++) this.rest(flying[i]!);
    return out;
  }

  /** Advance by dt seconds (fixed physics steps; dt = 0 during hit-stop). */
  update(dt: number): void {
    if (dt <= 0) return;
    this.acc = Math.min(this.acc + dt, STEP * 4);
    while (this.acc >= STEP) {
      this.world.step();
      this.acc -= STEP;
    }
    for (const s of this.shards) {
      s.age += dt;
      if (s.state === 'flying' && s.body) {
        const t = s.body.translation();
        const r = s.body.rotation();
        s.position.set(t.x, t.y, t.z);
        s.quaternion.set(r.x, r.y, r.z, r.w);
        const v = s.body.linvel();
        const v2 = v.x * v.x + v.y * v.y + v.z * v.z;
        const settled = s.body.isSleeping() || (v2 < 0.004 && s.age > 0.8) || (v2 < 0.6 && s.age > DEBRIS_WORLD.restAfter);
        if (settled || s.age > DEBRIS_WORLD.restAfter + 2 || t.y < DEBRIS_WORLD.floorY - 2) {
          this.rest(s);
        }
      } else if (s.state === 'sinking') {
        s.sink += dt;
        const k = Math.min(1, s.sink / DEBRIS_WORLD.sinkTime);
        // linger a moment, then sink into the board and fade
        const fade = Math.max(0, (k - 0.25) / 0.75);
        s.position.y -= dt * (DEBRIS_WORLD.sinkDepth / DEBRIS_WORLD.sinkTime) * (0.4 + fade);
        s.opacity = 1 - fade * fade;
        if (k >= 1) s.state = 'dead';
      }
    }
    if (this.shards.some((s) => s.state === 'dead')) this.shards = this.shards.filter((s) => s.state !== 'dead');
  }

  /** Stop simulating a shard: remove its body (it settles as a still chunk, then sinks). */
  private rest(s: Shard): void {
    if (s.body) {
      this.world.removeRigidBody(s.body);
      s.body = null;
    }
    s.state = 'sinking';
  }

  clear(): void {
    for (const s of this.shards) if (s.body) this.world.removeRigidBody(s.body);
    this.shards = [];
  }

  dispose(): void {
    this.clear();
    this.world.free();
  }
}
