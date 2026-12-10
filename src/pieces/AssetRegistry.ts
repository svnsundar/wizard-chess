import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Color, PieceType } from '../engine/types';
import { applyBoxUV } from '../scene/textures/canvasMaps';
import { chunksFromObject, fractureParts, partsFromObject, type Chunk } from './fracture';
import { sideMaterials } from './materials';
import { buildPiece, type PieceGeometry } from './sculpt/pieces';
import { weather } from './sculpt/weather';

/**
 * Where every piece's look comes from. For each side and type it serves either a real
 * model from public/models/{white|black}_{type}.glb (plus optional _lod1 and _fractured
 * versions and animation clips), or, until such a file exists, the procedural stand-in.
 * Renderers only ever call `get(color, type).instantiate()`, so swapping in real GLBs
 * needs no code changes: drop the files in and reload.
 */

export type ClipName = 'idle' | 'walk' | 'attack' | 'hit' | 'die';
export const CLIP_NAMES: ClipName[] = ['idle', 'walk', 'attack', 'hit', 'die'];

export const TYPE_NAMES: Record<PieceType, string> = { p: 'pawn', r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king' };
export const COLOR_NAMES: Record<Color, string> = { w: 'white', b: 'black' };

export function modelFileName(color: Color, type: PieceType, suffix: '' | '_lod1' | '_fractured' | '_ultra' = ''): string {
  return `${COLOR_NAMES[color]}_${TYPE_NAMES[type]}${suffix}.glb`;
}

/** Distance (world units) beyond which the lighter LOD1 is drawn. */
export const LOD_DISTANCE = 17;
/**
 * With full piece detail, the full model is drawn nearer than this; the regular one beyond.
 * Far enough that every camera preset sees the whole board at full detail (the player
 * view sits 10 to 16 units from the pieces): Full means full, not only when zoomed in.
 */
export const ULTRA_DISTANCE = 22;

/**
 * How much of a real model to draw: `light` only ever draws the LOD1 (about 40% of the
 * triangles), `standard` the regular model with LOD1 far away, `full` adds the
 * full-detail `_ultra` model up close.
 */
export type ModelDetail = 'light' | 'standard' | 'full';

export interface PieceInstance {
  /** Add this to the scene. A THREE.LOD holding the detail levels. */
  root: THREE.Object3D;
  /** Invisible, cheap cylinder used for pointer picking instead of the detailed mesh. */
  hitProxy: THREE.Mesh;
  /** 1 = resting glow; >1 brighter (hover, selection, attack, check). */
  setGlow(intensity: number): void;
  /** Play a named clip if the model has one. Returns false when it doesn't. */
  play(name: ClipName, opts?: { loop?: boolean; fade?: number }): boolean;
  update(dt: number): void;
  dispose(): void;
}

export interface PieceTemplate {
  color: Color;
  type: PieceType;
  source: 'procedural' | 'glb';
  height: number;
  clips: THREE.AnimationClip[];
  /** Pre-split model for shattering (when null, `chunks()` splits the model itself). */
  fractured: THREE.Object3D | null;
  instantiate(): PieceInstance;
  /** The statue broken into 20–40 chunks for shattering; computed once, then cached. */
  chunks(): Chunk[];
}

// ------------------------------------------------------------------ fracture

/** How many chunks each statue breaks into (the plan asks for 20–40). */
export const FRACTURE_CELLS: Record<PieceType, number> = { p: 22, r: 34, n: 30, b: 28, q: 32, k: 36 };

function once<T>(fn: () => T): () => T {
  let v: T | undefined;
  let done = false;
  return () => {
    if (!done) {
      v = fn();
      done = true;
    }
    return v as T;
  };
}

// ------------------------------------------------------------------ procedural

/** Sculpting detail (segment multiplier) for the stand-ins' levels: far, regular, full. */
export const STAND_IN_K = { lod1: 0.45, lod0: 1, full: 2.5 } as const;

const geometryCache = new Map<string, PieceGeometry>();
export function proceduralGeometry(color: Color, type: PieceType, lod: 0 | 1): PieceGeometry {
  return standInGeometry(color, type, lod === 0 ? STAND_IN_K.lod0 : STAND_IN_K.lod1);
}

/** A stand-in's geometry at sculpting detail `k` (segment multiplier), cached. */
export function standInGeometry(color: Color, type: PieceType, k: number): PieceGeometry {
  const key = `${color}${type}${k}`;
  let g = geometryCache.get(key);
  if (!g) {
    g = buildPiece(color, type, { k });
    // the finest sculpt is carved: dents, chips and cracks in the stone itself
    if (k >= STAND_IN_K.full) g = { ...g, body: weather(g.body, { seed: type.charCodeAt(0) + (color === 'w' ? 0 : 97), amplitude: 0.01, maxEdge: 0.03 }) };
    // fine-grained stone texture: one repeat every ~0.22 units
    g = { ...g, body: applyBoxUV(g.body, 4.5) };
    g.body.computeBoundingBox();
    geometryCache.set(key, g);
  }
  return g;
}

function hitProxy(height: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(0.33, 0.4, height, 10).translate(0, height / 2, 0),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  m.name = 'hit-proxy';
  return m;
}

function proceduralTemplate(color: Color, type: PieceType, detail: () => ModelDetail = () => 'standard'): PieceTemplate {
  const mats = sideMaterials(color);
  const lod0 = proceduralGeometry(color, type, 0);
  const height = lod0.body.boundingBox!.max.y;
  return {
    color,
    type,
    source: 'procedural',
    height,
    clips: [],
    fractured: null,
    chunks: once(() => {
      // the lighter LOD1 is plenty for flying rubble
      const g = proceduralGeometry(color, type, 1);
      const parts = [
        { geometry: g.body, material: mats.body },
        ...(g.runes ? [{ geometry: g.runes, material: mats.runes }] : []),
        ...(g.masonry ? [{ geometry: g.masonry, material: mats.masonry }] : []),
        { geometry: g.glow, material: mats.glow },
      ];
      return fractureParts(parts, { count: FRACTURE_CELLS[type], seed: type.charCodeAt(0) * (color === 'w' ? 3 : 5), coreMaterial: g.masonry && type === 'r' ? mats.masonry : mats.body });
    }),
    instantiate() {
      const glow = mats.glow.clone();
      const lod = new THREE.LOD();
      // light: the far sculpt only; standard: regular then far; full: a finer sculpt up close
      const levels: [number, number][] = {
        light: [[STAND_IN_K.lod1, 0]],
        standard: [
          [STAND_IN_K.lod0, 0],
          [STAND_IN_K.lod1, LOD_DISTANCE],
        ],
        full: [
          [STAND_IN_K.full, 0],
          [STAND_IN_K.lod0, ULTRA_DISTANCE],
        ],
      }[detail()] as [number, number][];
      for (const [k, dist] of levels) {
        const g = standInGeometry(color, type, k);
        const group = new THREE.Group();
        const add = (geom: THREE.BufferGeometry | null, mat: THREE.Material, shadows = true) => {
          if (!geom) return;
          const mesh = new THREE.Mesh(geom, mat);
          mesh.castShadow = shadows;
          mesh.receiveShadow = shadows;
          mesh.raycast = () => {};
          group.add(mesh);
        };
        add(g.body, mats.body);
        add(g.runes, mats.runes);
        add(g.masonry, mats.masonry);
        add(g.glow, glow, false);
        lod.addLevel(group, dist);
      }
      const proxy = hitProxy(height);
      return {
        root: lod,
        hitProxy: proxy,
        setGlow(k) {
          glow.color.copy(mats.glowColor).multiplyScalar(k);
        },
        play: () => false,
        update() {},
        dispose() {
          glow.dispose();
          proxy.geometry.dispose();
        },
      };
    },
  };
}

// ------------------------------------------------------------------ GLB models

const GLOW_NAME = /eye|glow|gem|visor|rune|ember/i;

/** Widest a loaded model may stand, in squares: the stand-ins' plinths are 0.84. */
export const MAX_FOOTPRINT = 0.86;

/**
 * Scale a loaded model to the stand-in's height, centre it on its square, base on y = 0.
 * A squat model (a kneeling figure, say) is scaled down further so it never spills over
 * its square: it then stands shorter than the stand-in. `fitScale` shrinks or grows the
 * fitted model further (a model sets it as `fitScale` in its glTF scene extras).
 */
export function normalizeModel(root: THREE.Object3D, targetHeight: number, maxFootprint = MAX_FOOTPRINT, fitScale = 1): void {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  if (size.y <= 0) return;
  const s = Math.min(targetHeight / size.y, maxFootprint / Math.max(size.x, size.z, 1e-9)) * fitScale;
  root.scale.multiplyScalar(s);
  root.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(root);
  const c = b2.getCenter(new THREE.Vector3());
  root.position.x -= c.x;
  root.position.z -= c.z;
  root.position.y -= b2.min.y;
}

/**
 * Stone texture repeats per board unit on bare models: finer than the stand-ins' 4.5, so
 * the grain stays smaller than the carved detail of a sculpted model.
 */
const STONE_UV_SCALE = 6.5;
/** Edges sharper than this stay hard when a bare model's normals are rebuilt. */
const CREASE_ANGLE = THREE.MathUtils.degToRad(50);

/**
 * Give a bare model the side's own stone. A mesh with no UVs (a converted 3D-print file,
 * say) cannot carry its own textured surface, so it gets `stone` (the side's limestone or
 * basalt body material, as on the stand-ins), box-projected at the same texel density,
 * with normals rebuilt so it shades smoothly but keeps its carved edges. Meshes with UVs keep their own materials,
 * and glow parts are left for the glow pass. Call after `normalizeModel`.
 */
export function dressBareModel(root: THREE.Object3D, stone: THREE.Material): void {
  root.updateMatrixWorld(true);
  const pos = new THREE.Vector3();
  const rot = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || mesh.geometry.getAttribute('uv')) return;
    const matName = Array.isArray(mesh.material) ? '' : (mesh.material?.name ?? '');
    if (GLOW_NAME.test(mesh.name) || GLOW_NAME.test(matName)) return;
    mesh.matrixWorld.decompose(pos, rot, scale);
    const unit = (scale.x + scale.y + scale.z) / 3;
    mesh.geometry = applyBoxUV(toCreasedNormals(mesh.geometry, CREASE_ANGLE), STONE_UV_SCALE * unit);
    mesh.material = stone;
  });
}

/** A model's own size hint: `fitScale` in its glTF scene extras, else 1. */
export function fitScaleOf(gltf: GLTF): number {
  const v = Number((gltf.scene.userData as { fitScale?: unknown }).fitScale);
  return Number.isFinite(v) && v > 0 ? v : 1;
}

function glbTemplate(
  color: Color,
  type: PieceType,
  main: GLTF,
  lod1: GLTF | null,
  fractured: GLTF | null,
  height: number,
  /** The detail level now, and the full-detail scene once it has loaded. */
  detail: () => { level: ModelDetail; full: THREE.Object3D | null } = () => ({ level: 'standard', full: null }),
): PieceTemplate {
  const { glowColor, body } = sideMaterials(color);
  for (const gltf of [main, lod1, fractured]) {
    if (!gltf) continue;
    normalizeModel(gltf.scene, height, MAX_FOOTPRINT, fitScaleOf(main));
    dressBareModel(gltf.scene, body);
  }
  return {
    color,
    type,
    source: 'glb',
    height,
    clips: main.animations,
    fractured: fractured?.scene ?? null,
    chunks: once(() => {
      if (fractured) return chunksFromObject(fractured.scene);
      const parts = partsFromObject((lod1 ?? main).scene);
      return fractureParts(parts, { count: FRACTURE_CELLS[type], seed: 11 });
    }),
    instantiate() {
      const glowMats: THREE.MeshBasicMaterial[] = [];
      const prepare = (scene: THREE.Object3D) => {
        const copy = cloneSkinned(scene);
        copy.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.raycast = () => {};
          const matName = Array.isArray(mesh.material) ? '' : (mesh.material?.name ?? '');
          if (GLOW_NAME.test(mesh.name) || GLOW_NAME.test(matName)) {
            const m = new THREE.MeshBasicMaterial({ color: glowColor.clone(), toneMapped: false });
            glowMats.push(m);
            mesh.material = m;
            mesh.castShadow = false;
          }
        });
        return copy;
      };
      const lod = new THREE.LOD();
      const { level, full } = detail();
      const level0 = prepare(level === 'light' && lod1 ? lod1.scene : main.scene);
      if (level === 'full' && full) {
        lod.addLevel(prepare(full), 0);
        lod.addLevel(level0, ULTRA_DISTANCE);
      } else {
        lod.addLevel(level0, 0);
        if (lod1 && level !== 'light') lod.addLevel(prepare(lod1.scene), LOD_DISTANCE);
      }

      const mixer = main.animations.length ? new THREE.AnimationMixer(level0) : null;
      let current: THREE.AnimationAction | null = null;
      const proxy = hitProxy(height);
      const inst: PieceInstance = {
        root: lod,
        hitProxy: proxy,
        setGlow(k) {
          for (const m of glowMats) m.color.copy(glowColor).multiplyScalar(k);
        },
        play(name, opts = {}) {
          if (!mixer) return false;
          const clip = THREE.AnimationClip.findByName(main.animations, name);
          if (!clip) return false;
          const action = mixer.clipAction(clip);
          action.reset();
          action.setLoop(opts.loop === false ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
          action.clampWhenFinished = opts.loop === false;
          action.play();
          if (current && current !== action) current.crossFadeTo(action, opts.fade ?? 0.25, false);
          current = action;
          return true;
        },
        update(dt) {
          mixer?.update(dt);
        },
        dispose() {
          mixer?.stopAllAction();
          for (const m of glowMats) m.dispose();
          proxy.geometry.dispose();
        },
      };
      inst.play('idle');
      return inst;
    },
  };
}

// ------------------------------------------------------------------ registry

export class AssetRegistry {
  private templates = new Map<string, PieceTemplate>();
  private listeners = new Set<() => void>();
  private _version = 0;

  constructor(private manifest: readonly string[] = []) {}

  get version(): number {
    return this._version;
  }

  /**
   * The current template for a piece: the real model once loaded (and while model files
   * are switched on), else the built-in stand-in.
   */
  get(color: Color, type: PieceType): PieceTemplate {
    const key = color + type;
    return (this.useModels ? this.templates.get(key) : undefined) ?? this.standIn(color, type);
  }

  /** The built-in procedural statue, whatever model files exist. */
  standIn(color: Color, type: PieceType): PieceTemplate {
    const key = color + type;
    let t = this.standIns.get(key);
    if (!t) {
      t = proceduralTemplate(color, type, () => this.detailLevel);
      this.standIns.set(key, t);
    }
    return t;
  }

  /** True when there are model files to switch between. */
  get hasModels(): boolean {
    return this.available().length > 0;
  }

  get modelsOn(): boolean {
    return this.useModels;
  }

  /**
   * Draw the model files (true) or the built-in statues (false). Models are downloaded
   * the first time they are switched on.
   */
  async setModels(on: boolean, renderer: THREE.WebGLRenderer): Promise<void> {
    if (on === this.useModels && (!on || this.modelsLoad)) return;
    this.useModels = on;
    if (on) {
      this.modelsLoad ??= this.loadModels(renderer);
      await this.modelsLoad;
    }
    this.changed();
  }

  private useModels = true;
  private modelsLoad: Promise<void> | null = null;
  private standIns = new Map<string, PieceTemplate>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Which pieces have a real model available (from the manifest). */
  available(): { color: Color; type: PieceType; lod1: boolean; fractured: boolean; ultra: boolean }[] {
    const out = [];
    for (const color of ['w', 'b'] as Color[]) {
      for (const type of Object.keys(TYPE_NAMES) as PieceType[]) {
        if (!this.manifest.includes(modelFileName(color, type))) continue;
        out.push({
          color,
          type,
          lod1: this.manifest.includes(modelFileName(color, type, '_lod1')),
          fractured: this.manifest.includes(modelFileName(color, type, '_fractured')),
          ultra: this.manifest.includes(modelFileName(color, type, '_ultra')),
        });
      }
    }
    return out;
  }

  /**
   * Load every real model listed in the manifest. Failures are logged once and the
   * stand-in stays in place, so a broken file never breaks the game.
   */
  async loadModels(renderer: THREE.WebGLRenderer, baseUrl = `${import.meta.env.BASE_URL}models/`): Promise<void> {
    const todo = this.available();
    if (todo.length === 0) return;
    const { load, dispose } = modelLoader(renderer, baseUrl);

    await Promise.all(
      todo.map(async ({ color, type, lod1, fractured }) => {
        try {
          const height = this.standIn(color, type).height;
          const [main, l1, fr] = await Promise.all([
            load(modelFileName(color, type)),
            lod1 ? load(modelFileName(color, type, '_lod1')) : Promise.resolve(null),
            fractured ? load(modelFileName(color, type, '_fractured')) : Promise.resolve(null),
          ]);
          const key = color + type;
          const detail = () => ({ level: this.detailLevel, full: this.ultraScenes.get(key) ?? null });
          this.templates.set(key, glbTemplate(color, type, main, l1, fr, height, detail));
        } catch (e) {
          console.warn(`[assets] could not load ${modelFileName(color, type)}; keeping the stand-in`, e);
        }
      }),
    );
    dispose();
    this.changed();
  }

  /**
   * Switch how much of each real model is drawn (see `ModelDetail`). The full-detail
   * `_ultra` models are only downloaded the first time `full` is chosen; pieces without
   * one keep their regular model.
   */
  async setDetail(level: ModelDetail, renderer: THREE.WebGLRenderer, baseUrl = `${import.meta.env.BASE_URL}models/`): Promise<void> {
    if (level === this.detailLevel) return;
    this.detailLevel = level;
    if (level === 'full') {
      this.ultraLoad ??= this.loadUltra(renderer, baseUrl);
      await this.ultraLoad;
      if (this.detailLevel !== 'full') return; // changed again while downloading
    }
    this.changed();
  }

  get detail(): ModelDetail {
    return this.detailLevel;
  }

  private detailLevel: ModelDetail = 'standard';
  private ultraLoad: Promise<void> | null = null;
  private ultraScenes = new Map<string, THREE.Object3D>();

  private async loadUltra(renderer: THREE.WebGLRenderer, baseUrl: string): Promise<void> {
    const todo = this.available().filter((a) => a.ultra);
    if (todo.length === 0) return;
    const { load, dispose } = modelLoader(renderer, baseUrl);
    await Promise.all(
      todo.map(async ({ color, type }) => {
        try {
          const gltf = await load(modelFileName(color, type, '_ultra'));
          normalizeModel(gltf.scene, this.standIn(color, type).height, MAX_FOOTPRINT, fitScaleOf(gltf));
          dressBareModel(gltf.scene, sideMaterials(color).body);
          this.ultraScenes.set(color + type, gltf.scene);
        } catch (e) {
          console.warn(`[assets] could not load ${modelFileName(color, type, '_ultra')}; using the regular model`, e);
        }
      }),
    );
    dispose();
  }

  private changed(): void {
    this._version++;
    for (const fn of this.listeners) fn();
  }
}

function modelLoader(renderer: THREE.WebGLRenderer, baseUrl: string) {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}decoders/draco/`);
  const ktx2 = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}decoders/basis/`).detectSupport(renderer);
  loader.setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  return {
    load: (file: string) => loader.loadAsync(baseUrl + file),
    dispose() {
      draco.dispose();
      ktx2.dispose();
    },
  };
}
