import * as THREE from 'three';
import { canvas, crack, mottle, normalFromHeight, rng, toTexture, type MaterialMaps } from './textures/canvasMaps';
import { LABEL_GLYPHS, drawGlyph, runeWord } from './textures/runes';

/**
 * The playing surface: cream and charcoal marble tiles with veins, worn edges, cracks
 * and grout, plus matching normal (grooves) and roughness (polished vs. worn) maps.
 */
export function createBoardMaps(size = 1024): MaterialMaps {
  const [col, g] = canvas(size);
  const [hgt, hg] = canvas(size);
  const [rough, rg] = canvas(size);
  const r = rng(7);
  const t = size / 8;
  hg.fillStyle = '#ccc';
  hg.fillRect(0, 0, size, size);

  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const dark = (file + rank) % 2 === 0; // a1 dark
      const x = file * t;
      const y = (7 - rank) * t;
      const base: [number, number, number] = dark ? [78, 75, 72] : [196, 186, 166];
      const j = (r() - 0.5) * 18;
      g.fillStyle = `rgb(${base[0] + j},${base[1] + j},${base[2] + j * 0.8})`;
      g.fillRect(x, y, t, t);
      mottle(g, r, x, y, t, t, 140, dark ? 0.07 : 0.06);

      // marble veins
      g.lineCap = 'round';
      for (let v = 0; v < 3; v++) {
        g.strokeStyle = dark ? `rgba(160,155,150,${0.1 + r() * 0.14})` : `rgba(95,85,72,${0.08 + r() * 0.12})`;
        g.lineWidth = 0.6 + r() * 1.6;
        g.beginPath();
        let px = x + r() * t;
        let py = y;
        g.moveTo(px, py);
        while (py < y + t) {
          px += (r() - 0.5) * t * 0.25;
          py += r() * t * 0.15;
          g.lineTo(Math.min(x + t, Math.max(x, px)), Math.min(y + t, py));
        }
        g.stroke();
      }
      if (r() < 0.45) crack(g, hg, r, x + r() * t, y + r() * t, t * (0.3 + r() * 0.5), 6);
      // chipped corners
      if (r() < 0.35) {
        const cx = x + (r() < 0.5 ? 0 : t);
        const cy = y + (r() < 0.5 ? 0 : t);
        const s = 6 + r() * 14;
        g.fillStyle = 'rgba(20,16,12,0.5)';
        hg.fillStyle = '#555';
        for (const c of [g, hg]) {
          c.beginPath();
          c.moveTo(cx, cy);
          c.lineTo(cx + (cx === x ? s : -s), cy);
          c.lineTo(cx, cy + (cy === y ? s : -s));
          c.fill();
        }
      }
      // worn, darker edges
      const edge = g.createLinearGradient(x, y, x + t, y + t);
      edge.addColorStop(0, 'rgba(0,0,0,0.14)');
      edge.addColorStop(0.12, 'rgba(0,0,0,0)');
      edge.addColorStop(0.88, 'rgba(0,0,0,0)');
      edge.addColorStop(1, 'rgba(0,0,0,0.2)');
      g.fillStyle = edge;
      g.fillRect(x, y, t, t);
      // roughness: polished marble with scuffed patches
      const base_r = dark ? 70 : 95;
      rg.fillStyle = `rgb(${base_r},${base_r},${base_r})`;
      rg.fillRect(x, y, t, t);
      for (let i = 0; i < 30; i++) {
        rg.fillStyle = `rgba(220,220,220,${r() * 0.25})`;
        rg.beginPath();
        rg.ellipse(x + r() * t, y + r() * t, 4 + r() * 22, 3 + r() * 10, r() * 3, 0, Math.PI * 2);
        rg.fill();
      }
    }
  }
  // grout
  for (const [c, style, w] of [
    [g, 'rgba(20,17,14,0.85)', size / 380],
    [hg, '#000', size / 260],
    [rg, '#fff', size / 300],
  ] as const) {
    c.strokeStyle = style;
    c.lineWidth = w;
    c.beginPath();
    for (let i = 0; i <= 8; i++) {
      c.moveTo(i * t, 0);
      c.lineTo(i * t, size);
      c.moveTo(0, i * t);
      c.lineTo(size, i * t);
    }
    c.stroke();
  }
  return {
    map: toTexture(col, true, false),
    normalMap: toTexture(normalFromHeight(hgt, 3), false, false),
    roughnessMap: toTexture(rough, false, false),
  };
}

/**
 * The thin rune strip around the board: glowing label glyphs (one per file or rank)
 * flanked by small decorative runes. Black background (used as an emissive map) and
 * transparent everywhere else.
 */
export function createLabelTexture(labels: string[], seed = 1): THREE.CanvasTexture {
  const cell = 128;
  const [c, g] = canvas(cell * labels.length, 48);
  g.shadowColor = 'rgba(255,170,60,1)';
  g.shadowBlur = 10;
  g.strokeStyle = '#ffcf80';
  labels.forEach((l, i) => {
    const x0 = i * cell;
    g.lineWidth = 3.4;
    drawGlyph(g, LABEL_GLYPHS[l]!, x0 + cell / 2 - 13, 9, 26, 30);
    // decorative rune pairs either side, dimmer
    g.globalAlpha = 0.5;
    g.lineWidth = 2;
    runeWord(seed * 31 + i, 4).forEach((gl, k) => {
      const dx = k < 2 ? x0 + 10 + k * 18 : x0 + cell - 46 + (k - 2) * 18;
      drawGlyph(g, gl, dx, 15, 14, 18);
    });
    g.globalAlpha = 1;
  });
  return toTexture(c, true, false);
}

/** Top of the wide outer border: dressed stone with large carved (non-glowing) runes. */
export function createCarvedBorderMaps(seed: number, w = 2048, h = 256): MaterialMaps {
  const [col, g] = canvas(w, h);
  const [hgt, hg] = canvas(w, h);
  const [rough, rg] = canvas(w, h);
  const r = rng(seed);
  g.fillStyle = 'rgb(116,110,100)';
  g.fillRect(0, 0, w, h);
  hg.fillStyle = '#bbb';
  hg.fillRect(0, 0, w, h);
  rg.fillStyle = '#d8d8d8';
  rg.fillRect(0, 0, w, h);
  // stone blocks across the strip
  let x = 0;
  while (x < w) {
    const len = 300 + r() * 380;
    const j = (r() - 0.5) * 24;
    g.fillStyle = `rgb(${116 + j},${110 + j},${100 + j})`;
    g.fillRect(x + 3, 3, len - 6, h - 6);
    mottle(g, r, x, 0, len, h, 120, 0.08);
    g.strokeStyle = 'rgba(25,22,18,0.8)';
    g.lineWidth = 6;
    g.strokeRect(x, 0, len, h);
    hg.strokeStyle = '#000';
    hg.lineWidth = 8;
    hg.strokeRect(x, 0, len, h);
    x += len;
  }
  for (let i = 0; i < 5; i++) crack(g, hg, r, r() * w, r() * h, 60 + r() * 120, 8);
  // carved rune words, leaving a gap in the middle like the mockup
  const word = runeWord(seed, 14);
  const gw = 92;
  word.forEach((gl, i) => {
    const gx = 90 + i * (gw + 30) + (i >= 7 ? 250 : 0);
    if (gx + gw > w - 40) return;
    g.strokeStyle = 'rgba(28,24,20,0.85)';
    g.lineWidth = 14;
    drawGlyph(g, gl, gx, 50, gw, h - 100);
    g.strokeStyle = 'rgba(190,180,160,0.25)';
    g.lineWidth = 4;
    drawGlyph(g, gl, gx + 3, 55, gw, h - 100);
    hg.strokeStyle = '#222';
    hg.lineWidth = 16;
    drawGlyph(hg, gl, gx, 50, gw, h - 100);
  });
  return {
    map: toTexture(col, true, false),
    normalMap: toTexture(normalFromHeight(hgt, 2.5), false, false),
    roughnessMap: toTexture(rough, false, false),
  };
}

/** A square corner stone with one big carved rune. */
export function createCornerMaps(seed: number, size = 256): MaterialMaps {
  const [col, g] = canvas(size);
  const [hgt, hg] = canvas(size);
  const r = rng(seed);
  g.fillStyle = 'rgb(108,102,93)';
  g.fillRect(0, 0, size, size);
  mottle(g, r, 0, 0, size, size, 60, 0.1);
  hg.fillStyle = '#bbb';
  hg.fillRect(0, 0, size, size);
  for (const [c, s, wd] of [
    [g, 'rgba(25,22,18,0.8)', 8],
    [hg, '#000', 10],
  ] as const) {
    c.strokeStyle = s;
    c.lineWidth = wd;
    c.strokeRect(14, 14, size - 28, size - 28);
  }
  const gl = runeWord(seed, 1)[0]!;
  g.strokeStyle = 'rgba(28,24,20,0.85)';
  g.lineWidth = 18;
  drawGlyph(g, gl, 50, 40, size - 100, size - 80);
  hg.strokeStyle = '#222';
  hg.lineWidth = 20;
  drawGlyph(hg, gl, 50, 40, size - 100, size - 80);
  return {
    map: toTexture(col, true, false),
    normalMap: toTexture(normalFromHeight(hgt, 2.5), false, false),
    roughnessMap: toTexture(solid('#d0d0d0'), false, false),
  };
}

function solid(color: string): HTMLCanvasElement {
  const [c, g] = canvas(4);
  g.fillStyle = color;
  g.fillRect(0, 0, 4, 4);
  return c;
}
