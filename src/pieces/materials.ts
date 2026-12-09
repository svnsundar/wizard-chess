import * as THREE from 'three';
import type { Color } from '../engine/types';
import { canvas, crack, mottle, normalFromHeight, rng, toTexture, type MaterialMaps } from '../scene/textures/canvasMaps';
import { drawGlyph, runeWord } from '../scene/textures/runes';
import { blocks } from '../scene/textures/stone';

/**
 * Shared materials for each side: weathered limestone for white, volcanic basalt for
 * black. One set per side is shared by all of that side's pieces; only the glow
 * material is cloned per piece so its brightness can react to hover, selection and
 * attacks.
 */

function statueStone(color: Color): MaterialMaps {
  const size = 512;
  const [col, g] = canvas(size);
  const [hgt, hg] = canvas(size);
  const [rough, rg] = canvas(size);
  const r = rng(color === 'w' ? 101 : 202);
  const white = color === 'w';
  g.fillStyle = white ? 'rgb(200,197,189)' : 'rgb(74,72,75)';
  g.fillRect(0, 0, size, size);
  hg.fillStyle = '#999';
  hg.fillRect(0, 0, size, size);
  rg.fillStyle = white ? '#d8d8d8' : '#8a8a8a';
  rg.fillRect(0, 0, size, size);

  // tonal variation, then grime pooled in blotches (white) or pale mineral flecks (black)
  mottle(g, r, 0, 0, size, size, 700, white ? 0.045 : 0.035);
  for (let i = 0; i < (white ? 70 : 30); i++) {
    const x = r() * size;
    const y = r() * size;
    const s = 4 + r() * 22;
    const grad = g.createRadialGradient(x, y, 0, x, y, s);
    grad.addColorStop(0, white ? `rgba(80,68,50,${0.08 + r() * 0.1})` : `rgba(0,0,0,${0.12 + r() * 0.15})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  // speckle / pores
  for (let i = 0; i < 6000; i++) {
    const x = r() * size;
    const y = r() * size;
    const a = r();
    if (white) {
      g.fillStyle = `rgba(${a < 0.5 ? '60,55,45' : '245,240,228'},${0.03 + r() * 0.07})`;
    } else {
      g.fillStyle = a < 0.85 ? `rgba(10,10,12,${0.2 + r() * 0.3})` : `rgba(150,140,130,${0.15 + r() * 0.25})`;
    }
    g.fillRect(x, y, 1 + (r() < 0.1 ? 1 : 0), 1);
    hg.fillStyle = a < 0.5 ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.2)';
    hg.fillRect(x, y, 1, 1);
  }
  // hairline cracks and chips
  for (let i = 0; i < (white ? 26 : 16); i++) crack(g, hg, r, r() * size, r() * size, 20 + r() * 60, 6);
  // roughness: basalt has glassy, polished patches
  for (let i = 0; i < 120; i++) {
    const v = white ? 190 + r() * 60 : 60 + r() * 90;
    rg.fillStyle = `rgba(${v},${v},${v},0.5)`;
    rg.beginPath();
    rg.ellipse(r() * size, r() * size, 4 + r() * 30, 3 + r() * 14, r() * 3, 0, Math.PI * 2);
    rg.fill();
  }
  return {
    map: toTexture(col, true),
    normalMap: toTexture(normalFromHeight(hgt, 1.6), false),
    roughnessMap: toTexture(rough, false),
  };
}

/** A strip of carved runes that wraps once around a plinth (u around, v up). */
function runeBand(color: Color): MaterialMaps {
  const w = 1024;
  const h = 64;
  const [col, g] = canvas(w, h);
  const [hgt, hg] = canvas(w, h);
  const r = rng(color === 'w' ? 7 : 8);
  const white = color === 'w';
  g.fillStyle = white ? 'rgb(192,189,181)' : 'rgb(66,64,67)';
  g.fillRect(0, 0, w, h);
  mottle(g, r, 0, 0, w, h, 160, 0.08);
  hg.fillStyle = '#aaa';
  hg.fillRect(0, 0, w, h);
  // repeated groups of runes separated by diamonds, like the sheet
  const glyphs = runeWord(color === 'w' ? 3 : 9, 24);
  let x = 14;
  glyphs.forEach((gl, i) => {
    for (const [c, style, lw] of [
      [g, white ? 'rgba(70,62,50,0.85)' : 'rgba(10,10,10,0.9)', 4],
      [hg, '#222', 5],
    ] as const) {
      c.strokeStyle = style;
      c.lineWidth = lw;
      drawGlyph(c, gl, x, 14, 22, 36);
    }
    x += 34;
    if (i % 4 === 3) {
      for (const [c, style] of [
        [g, white ? 'rgba(70,62,50,0.85)' : 'rgba(10,10,10,0.9)'],
        [hg, '#222'],
      ] as const) {
        c.fillStyle = style;
        c.beginPath();
        c.moveTo(x + 6, 32);
        c.lineTo(x + 14, 20);
        c.lineTo(x + 22, 32);
        c.lineTo(x + 14, 44);
        c.fill();
      }
      x += 34;
    }
  });
  // carved border lines
  for (const y of [4, h - 4]) {
    for (const [c, style] of [
      [g, 'rgba(0,0,0,0.35)'],
      [hg, '#333'],
    ] as const) {
      c.fillStyle = style;
      c.fillRect(0, y - 1, w, 2);
    }
  }
  const map = toTexture(col, true);
  map.wrapT = THREE.ClampToEdgeWrapping;
  const normalMap = toTexture(normalFromHeight(hgt, 2.5), false);
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  return { map, normalMap, roughnessMap: toTexture(canvas(4)[0], false) };
}

export interface SideMaterials {
  body: THREE.MeshStandardMaterial;
  runes: THREE.MeshStandardMaterial;
  masonry: THREE.MeshStandardMaterial;
  /** Template; every piece clones it. */
  glow: THREE.MeshBasicMaterial;
  /** HDR colour of the glow at rest. */
  glowColor: THREE.Color;
}

const cache = new Map<Color, SideMaterials>();

export function sideMaterials(color: Color): SideMaterials {
  let m = cache.get(color);
  if (m) return m;
  const white = color === 'w';
  const stone = statueStone(color);
  const body = new THREE.MeshStandardMaterial({
    map: stone.map,
    normalMap: stone.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: stone.roughnessMap,
    roughness: white ? 0.95 : 0.62,
    metalness: white ? 0 : 0.12,
    color: white ? '#f4f4f6' : '#c4c3c6',
  });
  const band = runeBand(color);
  const runes = new THREE.MeshStandardMaterial({
    map: band.map,
    normalMap: band.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: white ? 0.9 : 0.7,
    metalness: white ? 0 : 0.08,
    color: white ? '#ffffff' : '#bdbab8',
  });
  const bricks = blocks({
    size: 512,
    seed: white ? 41 : 42,
    rows: 12,
    minLen: 1.3,
    maxLen: 2.2,
    base: white ? [196, 192, 184] : [72, 70, 73],
    variance: white ? 26 : 14,
    mortar: white ? '#6f675b' : '#1a191a',
    mortarWidth: 4,
    cracks: 8,
    bevel: 0.1,
  });
  bricks.map.repeat.set(2, 1.4);
  bricks.normalMap.repeat.set(2, 1.4);
  bricks.roughnessMap.repeat.set(2, 1.4);
  const masonry = new THREE.MeshStandardMaterial({
    ...bricks,
    roughness: white ? 0.95 : 0.8,
    metalness: white ? 0 : 0.06,
    normalScale: new THREE.Vector2(1.2, 1.2),
  });
  const glowColor = white ? new THREE.Color(2.6, 1.55, 0.5) : new THREE.Color(3.0, 0.45, 0.12);
  const glow = new THREE.MeshBasicMaterial({ color: glowColor.clone(), toneMapped: false });
  m = { body, runes, masonry, glow, glowColor };
  cache.set(color, m);
  return m;
}
