import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AssetRegistry, STAND_IN_K, dressBareModel, fitScaleOf, modelFileName, normalizeModel, standInGeometry } from './AssetRegistry';

describe('AssetRegistry', () => {
  it('names model files as {white|black}_{type}[suffix].glb', () => {
    expect(modelFileName('w', 'p')).toBe('white_pawn.glb');
    expect(modelFileName('b', 'n', '_lod1')).toBe('black_knight_lod1.glb');
    expect(modelFileName('b', 'k', '_fractured')).toBe('black_king_fractured.glb');
    expect(modelFileName('w', 'q', '_ultra')).toBe('white_queen_ultra.glb');
  });

  it('only reports real models that exist in the manifest, with their extras', () => {
    const reg = new AssetRegistry(['white_pawn.glb', 'white_pawn_lod1.glb', 'white_pawn_ultra.glb', 'black_queen.glb', 'black_queen_fractured.glb', 'readme.glb']);
    expect(reg.available()).toEqual([
      { color: 'w', type: 'p', lod1: true, fractured: false, ultra: true },
      { color: 'b', type: 'q', lod1: false, fractured: true, ultra: false },
    ]);
    expect(new AssetRegistry([]).available()).toEqual([]);
  });

  it('a stray _lod1 or _ultra without its main model is ignored', () => {
    expect(new AssetRegistry(['white_rook_lod1.glb', 'white_rook_ultra.glb']).available()).toEqual([]);
  });

  it('normalizes any model to the target height, centred on its square, standing on y = 0', () => {
    const root = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 6, 1));
    mesh.position.set(5, 10, -3); // authored off-centre, floating, 6 units tall
    root.add(mesh);
    normalizeModel(root, 1.5);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    expect(box.max.y - box.min.y).toBeCloseTo(1.5, 5);
    expect(box.min.y).toBeCloseTo(0, 5);
    expect((box.min.x + box.max.x) / 2).toBeCloseTo(0, 5);
    expect((box.min.z + box.max.z) / 2).toBeCloseTo(0, 5);
  });

  it("dresses a bare model in the side's stone and leaves textured or glowing parts alone", () => {
    const bare = new THREE.BoxGeometry(1, 3, 1);
    bare.deleteAttribute('uv');
    bare.deleteAttribute('normal');
    const plain = new THREE.Mesh(bare);
    const ownMat = new THREE.MeshStandardMaterial({ name: 'painted' });
    const textured = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), ownMat);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1).deleteAttribute('uv'), new THREE.MeshBasicMaterial({ name: 'Eye' }));
    const root = new THREE.Group().add(plain, textured, eye);
    const stone = new THREE.MeshStandardMaterial({ name: 'basalt' });
    dressBareModel(root, stone);
    expect(plain.material).toBe(stone);
    expect(plain.geometry.getAttribute('uv')).toBeDefined();
    expect(plain.geometry.getAttribute('normal')).toBeDefined();
    expect(textured.material).toBe(ownMat);
    expect(eye.geometry.getAttribute('uv')).toBeUndefined();
  });

  it('scales a squat model down so it stays within its square', () => {
    const root = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(4, 3, 2)));
    normalizeModel(root, 1.5, 0.8);
    root.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(0.8, 5);
    expect(size.y).toBeCloseTo(0.6, 5);
  });

  it("applies a model's fitScale after fitting it", () => {
    const root = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 2, 0.5)));
    normalizeModel(root, 1.5, 0.86, 0.75);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    expect(box.max.y - box.min.y).toBeCloseTo(1.125, 5);
    expect(box.min.y).toBeCloseTo(0, 5);
  });

  it('reads fitScale from the glTF scene extras, ignoring junk', () => {
    const gltf = (userData: Record<string, unknown>) => ({ scene: Object.assign(new THREE.Group(), { userData }) }) as unknown as GLTF;
    expect(fitScaleOf(gltf({ fitScale: 0.75 }))).toBe(0.75);
    expect(fitScaleOf(gltf({}))).toBe(1);
    expect(fitScaleOf(gltf({ fitScale: -2 }))).toBe(1);
    expect(fitScaleOf(gltf({ fitScale: 'big' }))).toBe(1);
  });

  it('sculpts the stand-ins finer for full detail', () => {
    const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    for (const t of ['p', 'n', 'k'] as const) {
      const light = tris(standInGeometry('w', t, STAND_IN_K.lod1).body);
      const standard = tris(standInGeometry('w', t, STAND_IN_K.lod0).body);
      const full = tris(standInGeometry('w', t, STAND_IN_K.full).body);
      expect(standard).toBeGreaterThan(light);
      expect(full).toBeGreaterThan(standard * 3);
    }
  });
});
