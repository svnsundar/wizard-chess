import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { applyBoxUV } from '../scene/textures/canvasMaps';

/**
 * Splitting a statue into chunks for shattering. Works on any meshes (procedural
 * stand-ins or loaded GLBs): triangles are clustered into Voronoi-like cells around
 * seed points that are balanced with a few rounds of k-means, so the chunks come out
 * at similar sizes. Each chunk keeps its slice of the statue's surface (with its
 * original materials) plus a convex "core" in the body stone, so a tumbling chunk
 * looks solid from every side instead of showing the hollow inside of a shell.
 */

export interface FracturePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export interface Chunk {
  /** Surface pieces and the solid core, positioned relative to `center`. */
  parts: FracturePart[];
  /** Where the chunk sat inside the statue (statue-local coordinates). */
  center: THREE.Vector3;
  /** Points of the chunk's convex hull relative to `center` (for a physics collider). */
  hull: Float32Array;
  /** Rough radius, for fallbacks and impulses. */
  radius: number;
  triangles: number;
}

export interface FractureOptions {
  /** Number of cells; the build plan asks for 20–40. */
  count?: number;
  seed?: number;
  /** Material for the solid core of each chunk (defaults to the first part's). */
  coreMaterial?: THREE.Material;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface Tri {
  part: number;
  /** Index of the triangle's first vertex in its part's non-indexed geometry. */
  first: number;
  cx: number;
  cy: number;
  cz: number;
}

export function fractureParts(input: FracturePart[], opts: FractureOptions = {}): Chunk[] {
  const count = Math.max(2, opts.count ?? 28);
  const rand = rng(opts.seed ?? 7);
  const parts = input.map((p) => ({
    material: p.material,
    geometry: p.geometry.index ? p.geometry.toNonIndexed() : p.geometry,
  }));

  // every triangle with its centroid
  const tris: Tri[] = [];
  parts.forEach((p, part) => {
    const pos = p.geometry.getAttribute('position');
    for (let i = 0; i + 2 < pos.count; i += 3) {
      tris.push({
        part,
        first: i,
        cx: (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3,
        cy: (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3,
        cz: (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3,
      });
    }
  });
  if (tris.length === 0) return [];
  const k = Math.min(count, tris.length);

  // seeds: random triangle centroids pulled toward the statue's axis, so cells cut
  // through the body rather than skimming its surface
  const seeds = new Float32Array(k * 3);
  for (let s = 0; s < k; s++) {
    const t = tris[Math.floor(rand() * tris.length)]!;
    seeds.set([t.cx * 0.6, t.cy, t.cz * 0.6], s * 3);
  }
  const owner = new Int32Array(tris.length);
  const assign = () => {
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i]!;
      let best = 0;
      let bd = Infinity;
      for (let s = 0; s < k; s++) {
        const dx = t.cx - seeds[s * 3]!;
        // squash height a little: chunks come out chunky rather than as thin slices
        const dy = (t.cy - seeds[s * 3 + 1]!) * 1.25;
        const dz = t.cz - seeds[s * 3 + 2]!;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      owner[i] = best;
    }
  };
  for (let iter = 0; iter < 4; iter++) {
    assign();
    const sum = new Float64Array(k * 4);
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i]!;
      const o = owner[i]! * 4;
      sum[o] = sum[o]! + t.cx;
      sum[o + 1] = sum[o + 1]! + t.cy;
      sum[o + 2] = sum[o + 2]! + t.cz;
      sum[o + 3] = sum[o + 3]! + 1;
    }
    for (let s = 0; s < k; s++) {
      const n = sum[s * 4 + 3]!;
      if (n > 0) seeds.set([sum[s * 4]! / n, sum[s * 4 + 1]! / n, sum[s * 4 + 2]! / n], s * 3);
      else {
        const t = tris[Math.floor(rand() * tris.length)]!;
        seeds.set([t.cx, t.cy, t.cz], s * 3);
      }
    }
  }
  assign();

  // group triangles by cell and part
  const cells: number[][][] = Array.from({ length: k }, () => parts.map(() => []));
  for (let i = 0; i < tris.length; i++) cells[owner[i]!]![tris[i]!.part]!.push(tris[i]!.first);

  const core = opts.coreMaterial ?? parts[0]!.material;
  const chunks: Chunk[] = [];
  for (const cell of cells) {
    const triangles = cell.reduce((n, l) => n + l.length, 0);
    if (triangles === 0) continue;
    // centre: mean of the cell's vertices
    const center = new THREE.Vector3();
    let n = 0;
    cell.forEach((firsts, part) => {
      const pos = parts[part]!.geometry.getAttribute('position');
      for (const f of firsts) {
        for (let v = 0; v < 3; v++) center.add(new THREE.Vector3(pos.getX(f + v), pos.getY(f + v), pos.getZ(f + v)));
        n += 3;
      }
    });
    center.divideScalar(n);

    const outParts: FracturePart[] = [];
    const points: THREE.Vector3[] = [];
    cell.forEach((firsts, part) => {
      if (firsts.length === 0) return;
      const src = parts[part]!;
      const g = extract(src.geometry, firsts, center);
      outParts.push({ geometry: g, material: src.material });
      const p = g.getAttribute('position');
      // a sparse sample of the surface is plenty for the hull
      const step = Math.max(1, Math.floor(p.count / 90));
      for (let i = 0; i < p.count; i += step) points.push(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)));
    });

    let radius = 0;
    for (const p of points) radius = Math.max(radius, p.length());
    const hull = new Float32Array(points.flatMap((p) => [p.x, p.y, p.z]));
    if (points.length >= 4) {
      try {
        const coreGeom = new ConvexGeometry(points.map((p) => p.clone().multiplyScalar(0.94)));
        if (coreGeom.getAttribute('position').count >= 12) {
          applyBoxUV(coreGeom, 4.5);
          outParts.push({ geometry: coreGeom, material: core });
        }
      } catch {
        // coplanar points: no core, the shell alone will do
      }
    }
    chunks.push({ parts: outParts, center, hull, radius: Math.max(radius, 0.03), triangles });
  }
  return chunks;
}

/** Copy the listed triangles into a new geometry, shifted so `center` is the origin. */
function extract(src: THREE.BufferGeometry, firsts: number[], center: THREE.Vector3): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of Object.keys(src.attributes)) {
    const a = src.getAttribute(name) as THREE.BufferAttribute;
    const size = a.itemSize;
    const out = new Float32Array(firsts.length * 3 * size);
    let o = 0;
    for (const f of firsts) {
      for (let v = 0; v < 3; v++) {
        for (let c = 0; c < size; c++) out[o++] = a.getComponent(f + v, c);
      }
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, size, a.normalized));
  }
  g.translate(-center.x, -center.y, -center.z);
  g.computeBoundingSphere();
  return g;
}

/**
 * Turn a model's meshes into fracture parts in the model's own space (world matrices
 * baked in). Used for loaded GLBs.
 */
export function partsFromObject(root: THREE.Object3D): FracturePart[] {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out: FracturePart[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const g = mesh.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
    const mat = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    out.push({ geometry: g, material: mat });
  });
  return out;
}

/**
 * A pre-split `_fractured.glb`: every mesh is one chunk, used as it is.
 */
export function chunksFromObject(root: THREE.Object3D): Chunk[] {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out: Chunk[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const g = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(
      new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld),
    );
    g.computeBoundingBox();
    const center = g.boundingBox!.getCenter(new THREE.Vector3());
    g.translate(-center.x, -center.y, -center.z);
    g.computeBoundingSphere();
    const pos = g.getAttribute('position');
    const step = Math.max(1, Math.floor(pos.count / 90));
    const hull: number[] = [];
    for (let i = 0; i < pos.count; i += step) hull.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    const mat = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    out.push({
      parts: [{ geometry: g, material: mat }],
      center,
      hull: new Float32Array(hull),
      radius: Math.max(0.03, g.boundingSphere!.radius),
      triangles: pos.count / 3,
    });
  });
  return out;
}
