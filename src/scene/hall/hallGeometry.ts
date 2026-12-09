import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyBoxUV } from '../textures/canvasMaps';

/**
 * Layout of the dungeon hall (world units, one chess square = 1).
 * The nave runs along z with the board in the middle; arcades of clustered pillars
 * line both sides; a vaulted corridor leaves through the far (black) end.
 */
export const HALL = {
  floorY: -0.75,
  arcadeX: 9.8,
  wallX: 14.6,
  pillarZ: [-16.5, -12, -7.5, -3, 1.5, 6, 10.5],
  farZ: -19,
  nearZ: 14,
  capitalY: 5.3,
  archWall: 8.4, // top of the arcade wall
  corridorHalf: 3.1,
  corridorEnd: -46,
  corridorSpring: 3.6,
} as const;

const Y0 = HALL.floorY;

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function cyl(r: number, h: number, x: number, y: number, z: number, seg = 14): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, seg);
  g.translate(x, y + h / 2, z);
  return g;
}

/** A clustered pillar: stepped square base, four engaged shafts around a core, capital. */
export function pillar(x: number, z: number): THREE.BufferGeometry[] {
  const shaftH = HALL.capitalY - (Y0 + 0.95) - 0.55;
  const y1 = Y0 + 0.95;
  const parts = [
    box(1.9, 0.45, 1.9, x, Y0 + 0.225, z),
    box(1.6, 0.5, 1.6, x, Y0 + 0.7, z),
    cyl(0.55, shaftH, x, y1, z, 16),
    ...[
      [0.42, 0],
      [-0.42, 0],
      [0, 0.42],
      [0, -0.42],
    ].map(([dx, dz]) => cyl(0.3, shaftH, x + dx!, y1, z + dz!, 12)),
    box(1.55, 0.25, 1.55, x, HALL.capitalY - 0.42, z),
    box(1.85, 0.32, 1.85, x, HALL.capitalY - 0.16, z),
  ];
  // ring mouldings near the base and top of the shafts
  for (const y of [y1 + 0.12, HALL.capitalY - 0.62]) {
    const t = new THREE.TorusGeometry(0.75, 0.07, 6, 18);
    t.rotateX(Math.PI / 2);
    t.translate(x, y, z);
    parts.push(t);
  }
  return parts;
}

/**
 * One arched bay: a wall slab from `a` to `b` along its length axis with a semicircular
 * opening springing from the capitals, extruded `thick` deep.
 */
function archBay(span: number, thick: number, spring: number, top: number, pierWidth: number): THREE.BufferGeometry {
  const half = span / 2;
  const radius = half - pierWidth / 2;
  const s = new THREE.Shape();
  s.moveTo(-half, spring);
  s.lineTo(-half, top);
  s.lineTo(half, top);
  s.lineTo(half, spring);
  s.lineTo(radius, spring);
  s.absarc(0, spring, radius, 0, Math.PI, false);
  s.lineTo(-half, spring);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 20 });
  g.translate(0, 0, -thick / 2);
  const out = g;
  // archivolt moulding on both faces
  const parts = [ni(out)];
  for (const zf of [-thick / 2 - 0.06, thick / 2 + 0.06]) {
    const t = new THREE.TorusGeometry(radius + 0.12, 0.1, 6, 24, Math.PI);
    t.translate(0, spring, zf);
    parts.push(ni(t));
  }
  return mergeGeometries(parts)!;
}

export function buildHallStone(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const zs = HALL.pillarZ;

  for (const sx of [-1, 1]) {
    const x = sx * HALL.arcadeX;
    for (const z of zs) parts.push(...pillar(x, z));
    // arches along the arcade (between neighbouring pillars)
    for (let i = 0; i < zs.length - 1; i++) {
      const span = zs[i + 1]! - zs[i]!;
      const g = archBay(span, 1.1, HALL.capitalY, HALL.archWall, 1.85);
      g.rotateY(Math.PI / 2);
      g.translate(x, 0, (zs[i]! + zs[i + 1]!) / 2);
      parts.push(g);
    }
    // transverse arches from each pillar to the side wall (aisle vaulting)
    for (const z of zs) {
      const span = HALL.wallX - HALL.arcadeX;
      const g = archBay(span, 0.7, HALL.capitalY, HALL.archWall, 1.2);
      g.translate(sx * (HALL.arcadeX + span / 2), 0, z);
      parts.push(g);
      // wall pilaster where the arch lands
      parts.push(box(0.9, HALL.archWall - Y0, 1.2, sx * (HALL.wallX - 0.25), (HALL.archWall + Y0) / 2, z));
    }
    // side wall
    parts.push(box(1, 12, HALL.nearZ - HALL.farZ, sx * (HALL.wallX + 0.5), Y0 + 6, (HALL.nearZ + HALL.farZ) / 2));
    // aisle ceiling
    parts.push(box(HALL.wallX - HALL.arcadeX + 1, 0.6, HALL.nearZ - HALL.farZ, sx * (HALL.arcadeX + HALL.wallX) / 2, HALL.archWall + 0.3, (HALL.nearZ + HALL.farZ) / 2));
  }

  // far wall with the great arch into the corridor
  parts.push(...farWall());
  // near wall behind the camera
  parts.push(box(HALL.wallX * 2 + 2, 16, 1, 0, Y0 + 8, HALL.nearZ + 0.5));

  // corridor: walls, ribs and a barrel vault receding into the fog
  const cz0 = HALL.farZ - 1.4;
  const cz1 = HALL.corridorEnd;
  for (const sx of [-1, 1]) {
    parts.push(box(0.8, HALL.corridorSpring - Y0, cz0 - cz1, sx * (HALL.corridorHalf + 0.4), (HALL.corridorSpring + Y0) / 2, (cz0 + cz1) / 2));
  }
  for (let z = cz0 - 3; z > cz1; z -= 4.2) {
    for (const sx of [-1, 1]) parts.push(box(0.5, HALL.corridorSpring - Y0, 0.7, sx * (HALL.corridorHalf - 0.1), (HALL.corridorSpring + Y0) / 2, z));
    const rib = new THREE.TorusGeometry(HALL.corridorHalf - 0.1, 0.22, 6, 20, Math.PI);
    rib.translate(0, HALL.corridorSpring, z);
    parts.push(rib);
  }
  {
    const v = new THREE.CylinderGeometry(HALL.corridorHalf + 0.4, HALL.corridorHalf + 0.4, cz0 - cz1, 20, 1, true, Math.PI / 2, Math.PI);
    v.rotateX(Math.PI / 2);
    v.translate(0, HALL.corridorSpring, (cz0 + cz1) / 2);
    parts.push(flipFaces(ni(v)));
  }
  parts.push(box(HALL.corridorHalf * 2 + 2, 10, 1, 0, Y0 + 5, cz1 - 0.5));

  // nave barrel vault with transverse ribs over each pillar pair
  {
    const r = HALL.arcadeX + 0.55;
    const v = new THREE.CylinderGeometry(r, r, HALL.nearZ - HALL.farZ, 32, 1, true, Math.PI / 2, Math.PI);
    v.rotateX(Math.PI / 2);
    v.translate(0, HALL.archWall, (HALL.nearZ + HALL.farZ) / 2);
    parts.push(flipFaces(ni(v)));
    for (const z of zs) {
      const rib = new THREE.TorusGeometry(r - 0.25, 0.3, 6, 32, Math.PI);
      rib.translate(0, HALL.archWall, z);
      parts.push(rib);
    }
  }

  const merged = mergeGeometries(parts.map(ni))!;
  const out = applyBoxUV(merged, 0.42);
  out.computeVertexNormals();
  return out;
}

/** The far wall: solid either side of the corridor opening, arched over it. */
function farWall(): THREE.BufferGeometry[] {
  const z = HALL.farZ - 0.7;
  const half = HALL.corridorHalf + 0.2;
  const sideW = HALL.wallX + 1 - half;
  const parts = [
    box(sideW, 16, 1.4, -(half + sideW / 2), Y0 + 8, z),
    box(sideW, 16, 1.4, half + sideW / 2, Y0 + 8, z),
  ];
  const g = archBay(half * 2 + 2, 1.4, HALL.corridorSpring, Y0 + 16, 2);
  g.translate(0, 0, z);
  parts.push(g);
  // jambs
  for (const sx of [-1, 1]) parts.push(box(0.9, HALL.corridorSpring - Y0, 1.8, sx * (half + 0.2), (HALL.corridorSpring + Y0) / 2, z));
  return parts;
}

/** Non-indexed, without UVs: the common format for merging (UVs are re-projected). */
function ni(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (out.getAttribute('uv')) out.deleteAttribute('uv');
  return out;
}

/** Reverse triangle winding so the inside of a vault faces the camera. */
function flipFaces(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const a = pos.array as Float32Array;
  for (let i = 0; i < pos.count; i += 3) {
    for (let k = 0; k < 3; k++) {
      const t = a[(i + 1) * 3 + k]!;
      a[(i + 1) * 3 + k] = a[(i + 2) * 3 + k]!;
      a[(i + 2) * 3 + k] = t;
    }
  }
  return g;
}

/** Floor: one big plane (flagstones), extending into the corridor. */
export function buildFloor(): THREE.BufferGeometry {
  const w = HALL.wallX * 2 + 2;
  const g = new THREE.PlaneGeometry(w, HALL.nearZ - HALL.corridorEnd, 1, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, Y0, (HALL.nearZ + HALL.corridorEnd) / 2);
  return applyBoxUV(ni(g), 0.3);
}

/** Positions of the four braziers flanking the board, and wall torches on the pillars. */
export const BRAZIERS: [number, number][] = [
  [-7.4, -4.2],
  [7.4, -4.2],
  [-7.6, 4.4],
  [7.6, 4.4],
];

export const TORCHES: [number, number, number][] = HALL.pillarZ.filter((z) => z > -14 && z < 9).flatMap((z) => [
  [-(HALL.arcadeX - 0.95), 3.2, z] as [number, number, number],
  [HALL.arcadeX - 0.95, 3.2, z] as [number, number, number],
]);
