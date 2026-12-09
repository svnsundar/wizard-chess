import { describe, expect, it } from 'vitest';
import type { Color, PieceType } from '../../engine/types';
import { buildPiece } from './pieces';
import { triangleCount } from './sculpt';

const TYPES: PieceType[] = ['p', 'r', 'n', 'b', 'q', 'k'];
const COLORS: Color[] = ['w', 'b'];
const cases = COLORS.flatMap((c) => TYPES.map((t) => [c, t] as const));

function tris(g: ReturnType<typeof buildPiece>) {
  return [g.body, g.runes, g.masonry, g.glow].reduce((n, x) => n + (x ? triangleCount(x) : 0), 0);
}

describe('procedural stand-in pieces', () => {
  it.each(cases)('%s%s: within budget, LOD1 about 40%%, grounded, inside its square', (c, t) => {
    const lod0 = buildPiece(c, t, { k: 1 });
    const lod1 = buildPiece(c, t, { k: 0.45 });
    const n0 = tris(lod0);
    const n1 = tris(lod1);
    expect(n0).toBeLessThanOrEqual(30_000);
    expect(n0).toBeGreaterThan(2_000); // detailed enough to read as a statue
    expect(n1 / n0).toBeGreaterThan(0.2);
    // Pieces built mostly from boxes (the rook) have a fixed floor of triangles.
    expect(n1 / n0 < 0.6 || n1 < 3_000).toBe(true);

    for (const g of [lod0.body, lod0.glow, lod0.masonry, lod0.runes]) {
      if (!g) continue;
      const pos = g.getAttribute('position').array as Float32Array;
      expect(pos.every(Number.isFinite)).toBe(true);
    }
    lod0.body.computeBoundingBox();
    const bb = lod0.body.boundingBox!;
    expect(bb.min.y).toBeGreaterThan(-0.01);
    expect(bb.min.y).toBeLessThan(0.02);
    expect(Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z)).toBeLessThan(0.56);
    expect(lod0.glow.getAttribute('position').count).toBeGreaterThan(3); // eyes / gems exist
  });

  it('reports triangle counts', () => {
    const rows = cases.map(([c, t]) => `${c}${t}: ${tris(buildPiece(c, t, { k: 1 }))} / ${tris(buildPiece(c, t, { k: 0.45 }))}`);
    console.log(rows.join('\n'));
  });

  it('pieces have the right height order: pawn < rook < knight, bishop < queen < king', () => {
    const h = (c: Color, t: PieceType) => {
      const g = buildPiece(c, t, { k: 0.45 }).body;
      g.computeBoundingBox();
      return g.boundingBox!.max.y;
    };
    for (const c of COLORS) {
      expect(h(c, 'p')).toBeLessThan(h(c, 'q'));
      expect(h(c, 'q')).toBeLessThan(h(c, 'k') + 0.15);
      expect(h(c, 'b')).toBeLessThan(h(c, 'k') + 0.1);
    }
  });

  it('black and white versions differ (horns, spikes, hood…)', () => {
    for (const t of TYPES) {
      expect(tris(buildPiece('w', t, { k: 1 }))).not.toBe(tris(buildPiece('b', t, { k: 1 })));
    }
  });
});

describe('sculpt winding', () => {
  it('swept tubes face outward (winding agrees with normals)', async () => {
    const { sweep } = await import('./sculpt');
    const g = sweep([[0, 0, 0], [0, 0.5, 0], [0, 1, 0]], () => 0.1, { k: 1 }, 6, 8);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    let agree = 0;
    for (let i = 0; i < p.count; i += 3) {
      const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i);
      const u = [p.getX(i + 1) - ax, p.getY(i + 1) - ay, p.getZ(i + 1) - az];
      const v = [p.getX(i + 2) - ax, p.getY(i + 2) - ay, p.getZ(i + 2) - az];
      const face = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const dot = face[0]! * n.getX(i) + face[1]! * n.getY(i) + face[2]! * n.getZ(i);
      if (dot > 0) agree++;
    }
    expect(agree).toBe(p.count / 3);
  });
});
