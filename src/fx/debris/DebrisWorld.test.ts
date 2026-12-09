import R from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { proceduralGeometry } from '../../pieces/AssetRegistry';
import { fractureParts } from '../../pieces/fracture';
import { DebrisWorld, DEBRIS_WORLD } from './DebrisWorld';

beforeAll(async () => {
  await R.init();
});

function chunks() {
  const g = proceduralGeometry('w', 'p', 1);
  return fractureParts([{ geometry: g.body, material: new THREE.MeshBasicMaterial() }], { count: 22, seed: 4 });
}

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const run = (w: DebrisWorld, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) w.update(1 / 60);
};

describe('debris physics', () => {
  it('flings chunks away from the blow, then removes every body once the rubble settles', () => {
    const w = new DebrisWorld(R, rng(1));
    const at = new THREE.Matrix4().makeTranslation(0.5, 0, 0.5);
    const shards = w.shatter({ key: 'wp', chunks: chunks(), matrix: at, dir: { x: 1, z: 0 }, hit: new THREE.Vector3(0.3, 0.6, 0.5), power: 1 });
    expect(shards.length).toBeGreaterThanOrEqual(20);
    expect(w.bodies).toBe(shards.length);
    run(w, 0.6);
    const meanX = shards.reduce((n, s) => n + s.position.x, 0) / shards.length;
    expect(meanX).toBeGreaterThan(0.9); // carried along the blow
    expect(Math.max(...shards.map((s) => s.position.y))).toBeGreaterThan(0.2); // and up into the air
    run(w, DEBRIS_WORLD.restAfter + 2.5);
    expect(w.bodies).toBe(0); // physics bodies removed once settled
    // nothing fell through the board
    for (const s of shards) if (Math.abs(s.position.x) < DEBRIS_WORLD.edge - 0.3 && Math.abs(s.position.z) < DEBRIS_WORLD.edge - 0.3) expect(s.position.y).toBeGreaterThan(-0.45);
    run(w, DEBRIS_WORLD.sinkTime + 0.2);
    expect(w.alive).toBe(0); // sunk, faded and gone
    w.dispose();
  });

  it('shards fade out while they sink', () => {
    const w = new DebrisWorld(R, rng(2));
    w.shatter({ key: 'wp', chunks: chunks(), matrix: new THREE.Matrix4(), dir: { x: 0, z: 1 }, hit: new THREE.Vector3(0, 0.5, -0.2), power: 0.6 });
    let sawFading = false;
    for (let t = 0; t < 8 && w.alive > 0; t += 1 / 60) {
      w.update(1 / 60);
      if (w.shards.some((s) => s.state === 'sinking' && s.opacity < 0.9 && s.opacity > 0.1)) sawFading = true;
      for (const s of w.shards) if (s.state === 'flying') expect(s.opacity).toBe(1);
    }
    expect(sawFading).toBe(true);
    expect(w.alive).toBe(0);
    w.dispose();
  });

  it('rubble knocked past the edge falls to the hall floor below the board', () => {
    const w = new DebrisWorld(R, rng(3));
    const at = new THREE.Matrix4().makeTranslation(DEBRIS_WORLD.edge + 0.6, -0.1, 0);
    const shards = w.shatter({ key: 'wp', chunks: chunks(), matrix: at, dir: { x: 1, z: 0 }, hit: new THREE.Vector3(DEBRIS_WORLD.edge, 0.4, 0), power: 0.4 });
    run(w, 1.5);
    const below = shards.filter((s) => s.position.y < -0.4).length;
    expect(below / shards.length).toBeGreaterThan(0.8);
    w.dispose();
  });

  it('caps the amount of live rubble', () => {
    const w = new DebrisWorld(R, rng(4));
    for (let i = 0; i < 16; i++) {
      w.shatter({ key: 'wp', chunks: chunks(), matrix: new THREE.Matrix4().makeTranslation(i % 4, 0, (i >> 2) - 2), dir: { x: 1, z: 0 }, hit: new THREE.Vector3(i % 4, 0.5, 0), power: 0.5 });
    }
    expect(w.bodies).toBeLessThanOrEqual(DEBRIS_WORLD.maxShards);
    w.dispose();
  });

  it('a hit-stop (dt = 0) freezes the rubble', () => {
    const w = new DebrisWorld(R, rng(5));
    const shards = w.shatter({ key: 'wp', chunks: chunks(), matrix: new THREE.Matrix4(), dir: { x: 1, z: 0 }, hit: new THREE.Vector3(0, 0.5, 0), power: 1 });
    run(w, 0.1);
    const before = shards.map((s) => s.position.clone());
    w.update(0);
    w.update(0);
    shards.forEach((s, i) => expect(s.position.distanceTo(before[i]!)).toBe(0));
    w.dispose();
  });
});
