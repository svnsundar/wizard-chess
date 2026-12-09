import { describe, expect, it } from 'vitest';
import { squareToWorld } from '../../scene/coords';
import { angleDelta, gaitFor, knightCorner, planTravel, strideRock, yawToward } from './gait';

describe('gaits', () => {
  it('assigns the gait the spec describes to each piece', () => {
    expect(gaitFor('p')).toBe('stride');
    expect(gaitFor('k')).toBe('stride');
    expect(gaitFor('r')).toBe('stomp');
    expect(gaitFor('b')).toBe('glide');
    expect(gaitFor('q')).toBe('glide');
    expect(gaitFor('n')).toBe('leap');
  });

  it('every path starts on the from-square and ends on the to-square, on the ground', () => {
    for (const [piece, from, to] of [
      ['p', 'e2', 'e4'],
      ['r', 'a1', 'a8'],
      ['q', 'd1', 'h5'],
      ['n', 'g1', 'f3'],
      ['k', 'e1', 'f2'],
    ] as const) {
      const plan = planTravel(piece, from, to);
      const [fx, fz] = squareToWorld(from);
      const [tx, tz] = squareToWorld(to);
      const a = plan.at(0);
      const b = plan.at(1);
      expect([a.x, a.y, a.z].map((v) => +v.toFixed(6))).toEqual([fx, 0, fz]);
      expect([b.x, b.y, b.z].map((v) => +v.toFixed(6))).toEqual([tx, 0, tz]);
    }
  });

  it('strides take more steps over longer distances, ending on the last footfall', () => {
    const short = planTravel('p', 'e2', 'e3');
    const long = planTravel('p', 'e2', 'e4');
    expect(short.footfalls.length).toBeGreaterThanOrEqual(2);
    expect(long.footfalls.length).toBeGreaterThan(short.footfalls.length);
    expect(long.footfalls.at(-1)).toBe(1);
    expect(long.duration).toBeGreaterThan(short.duration);
  });

  it('rooks stomp: fewer, heavier, higher steps than a pawn over the same distance', () => {
    const rook = planTravel('r', 'a1', 'a5');
    const pawnish = planTravel('k', 'a1', 'a5');
    expect(rook.footfalls.length).toBeLessThan(pawnish.footfalls.length);
    expect(rook.lift).toBeGreaterThan(pawnish.lift);
  });

  it('a knight leaps high, bending toward the corner of its L, landing once', () => {
    expect(knightCorner('g1', 'f3')).toBe('g3');
    expect(knightCorner('b1', 'd2')).toBe('d1');
    const plan = planTravel('n', 'g1', 'f3');
    expect(plan.footfalls).toEqual([1]);
    const mid = plan.at(0.5);
    expect(mid.y).toBeGreaterThan(1);
    // the midpoint is pulled toward g3 (x of g-file) compared with the straight line
    const [gx] = squareToWorld('g3');
    const straightMidX = (squareToWorld('g1')[0] + squareToWorld('f3')[0]) / 2;
    expect(Math.abs(mid.x - gx)).toBeLessThan(Math.abs(straightMidX - gx));
  });

  it('robed pieces glide without footfalls', () => {
    expect(planTravel('b', 'c1', 'g5').footfalls).toEqual([]);
  });

  it('yaw points the statue (which faces -z) toward its target', () => {
    expect(yawToward(0, 0, 0, -1)).toBeCloseTo(0);
    expect(Math.abs(yawToward(0, 0, 0, 1))).toBeCloseTo(Math.PI);
    expect(yawToward(0, 0, -1, 0)).toBeCloseTo(Math.PI / 2);
    expect(angleDelta(3, -3)).toBeCloseTo(2 * Math.PI - 6);
  });

  it('a stride rocks to alternate sides and lands flat', () => {
    expect(strideRock(0.5, 1, 0.05, false).roll).toBeGreaterThan(0);
    expect(strideRock(0.5, -1, 0.05, false).roll).toBeLessThan(0);
    const end = strideRock(1, 1, 0.05, false);
    expect(Math.abs(end.y) + Math.abs(end.roll)).toBeLessThan(1e-9);
  });
});
