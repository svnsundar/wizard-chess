import * as THREE from 'three';

/** Deterministic PRNG so the board looks the same every visit. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/**
 * One canvas for the whole playing surface: cream and charcoal marble tiles with
 * veins, worn edges, cracks and grout. Phase 3 layers normal/roughness detail on top.
 */
export function createBoardTexture(size = 1024): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const r = rng(7);
  const t = size / 8;

  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const dark = (file + rank) % 2 === 0; // a1 dark
      const x = file * t;
      const y = (7 - rank) * t;
      const base: [number, number, number] = dark ? [58, 56, 54] : [206, 196, 176];
      const j = (r() - 0.5) * 18;
      g.fillStyle = `rgb(${base[0] + j},${base[1] + j},${base[2] + j * 0.8})`;
      g.fillRect(x, y, t, t);

      // mottling
      for (let i = 0; i < 140; i++) {
        const a = dark ? r() * 0.07 : r() * 0.06;
        g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,250,235,${a})`;
        const s = 4 + r() * t * 0.18;
        g.beginPath();
        g.ellipse(x + r() * t, y + r() * t, s, s * (0.4 + r()), r() * Math.PI, 0, Math.PI * 2);
        g.fill();
      }
      // marble veins
      g.lineCap = 'round';
      for (let v = 0; v < 3; v++) {
        g.strokeStyle = dark ? `rgba(150,145,140,${0.1 + r() * 0.12})` : `rgba(90,80,70,${0.08 + r() * 0.12})`;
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
      // cracks
      if (r() < 0.45) {
        g.strokeStyle = 'rgba(15,12,10,0.55)';
        g.lineWidth = 1 + r();
        g.beginPath();
        let px = x + (r() < 0.5 ? 0 : t);
        let py = y + r() * t;
        g.moveTo(px, py);
        for (let k = 0; k < 6; k++) {
          px += (px < x + t / 2 ? 1 : -1) * r() * t * 0.18;
          py += (r() - 0.5) * t * 0.22;
          g.lineTo(px, py);
        }
        g.stroke();
      }
      // worn, darker edges
      const edge = g.createLinearGradient(x, y, x + t, y + t);
      edge.addColorStop(0, 'rgba(0,0,0,0.12)');
      edge.addColorStop(0.15, 'rgba(0,0,0,0)');
      edge.addColorStop(0.85, 'rgba(0,0,0,0)');
      edge.addColorStop(1, 'rgba(0,0,0,0.18)');
      g.fillStyle = edge;
      g.fillRect(x, y, t, t);
    }
  }
  // grout
  g.strokeStyle = 'rgba(20,17,14,0.85)';
  g.lineWidth = size / 400;
  for (let i = 0; i <= 8; i++) {
    g.beginPath();
    g.moveTo(i * t, 0);
    g.lineTo(i * t, size);
    g.moveTo(0, i * t);
    g.lineTo(size, i * t);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** A glowing amber label strip (files or ranks) on a transparent canvas. */
export function createLabelTexture(labels: string[], vertical = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  const n = labels.length;
  c.width = vertical ? 64 : 64 * n;
  c.height = vertical ? 64 * n : 64;
  const g = c.getContext('2d')!;
  g.font = 'bold 40px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(255,170,60,1)';
  g.shadowBlur = 14;
  g.fillStyle = '#ffc870';
  labels.forEach((l, i) => {
    const x = vertical ? 32 : 32 + i * 64;
    const y = vertical ? 32 + i * 64 : 32;
    g.fillText(l, x, y);
    g.fillText(l, x, y);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
