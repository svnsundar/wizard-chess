import * as THREE from 'three';

/** Deterministic PRNG so textures look the same every visit. */
export function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export interface MaterialMaps {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

/**
 * Build a normal map from a height canvas (white = high) with a Sobel filter.
 * `strength` scales the slope.
 */
export function normalFromHeight(height: HTMLCanvasElement, strength = 2): HTMLCanvasElement {
  const w = height.width;
  const h = height.height;
  const src = height.getContext('2d')!.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const H = (x: number, y: number) => src[(((y + h) % h) * w + ((x + w) % w)) * 4]! / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx =
        H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1));
      const dy =
        H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1));
      let nx = -dx * strength;
      let ny = dy * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * w + x) * 4;
      img.data[i] = (nx * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

export function canvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export function toTexture(c: HTMLCanvasElement, srgb: boolean, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Sprinkle soft blotches for natural tonal variation. */
export function mottle(g: CanvasRenderingContext2D, r: () => number, x: number, y: number, w: number, h: number, n: number, alpha: number, light = true) {
  for (let i = 0; i < n; i++) {
    const a = r() * alpha;
    g.fillStyle = light && r() < 0.45 ? `rgba(255,248,230,${a})` : `rgba(0,0,0,${a})`;
    const s = 2 + r() * Math.min(w, h) * 0.22;
    g.beginPath();
    g.ellipse(x + r() * w, y + r() * h, s, s * (0.4 + r() * 0.8), r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
}

/** A jagged crack line on both the colour and height canvases. */
export function crack(
  col: CanvasRenderingContext2D,
  hgt: CanvasRenderingContext2D,
  r: () => number,
  x: number,
  y: number,
  len: number,
  steps = 7,
) {
  const pts: [number, number][] = [[x, y]];
  let a = r() * Math.PI * 2;
  for (let i = 0; i < steps; i++) {
    a += (r() - 0.5) * 1.2;
    const [px, py] = pts[pts.length - 1]!;
    pts.push([px + Math.cos(a) * (len / steps), py + Math.sin(a) * (len / steps)]);
  }
  for (const [g, style, w] of [
    [col, 'rgba(12,10,8,0.65)', 1.4],
    [hgt, 'rgba(0,0,0,0.9)', 2.2],
  ] as const) {
    g.strokeStyle = style;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(pts[0]![0], pts[0]![1]);
    for (const [px, py] of pts.slice(1)) g.lineTo(px, py);
    g.stroke();
  }
}

/**
 * Re-project UVs of a (non-indexed) geometry from world-space position by each face's
 * dominant axis, so stone textures keep the same texel density across merged parts.
 */
export function applyBoxUV(geom: THREE.BufferGeometry, scale = 1): THREE.BufferGeometry {
  const g = geom.index ? geom.toNonIndexed() : geom;
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c;
      let u: number, v: number;
      if (ay >= ax && ay >= az) [u, v] = [p.x, p.z];
      else if (ax >= az) [u, v] = [p.z, p.y];
      else [u, v] = [p.x, p.y];
      uv[(i + k) * 2] = u * scale;
      uv[(i + k) * 2 + 1] = v * scale;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
