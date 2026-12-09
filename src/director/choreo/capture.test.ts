import gsap from 'gsap';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GameController, boardsEqual } from '../../engine/GameController';
import { fxBus, type FxEvent } from '../../fx/fxBus';
import type { Square } from '../../engine/types';
import { squareToWorld } from '../../scene/coords';
import { AnimationDirector } from '../AnimationDirector';
import { approachPoint, BOARD_EDGE, knockbackPath, STRIKE_GAP } from './capture';
import { hidden, poses } from './poses';
import { installSequences } from './sequences';

beforeAll(() => {
  gsap.globalTimeline.timeScale(20);
});
afterAll(() => {
  gsap.globalTimeline.timeScale(1);
});

/** rand < 0.5 → shatter for pawns/knights/kings; > 0.65 → knockback. */
function setup(fen: string, rand = 0.1) {
  const game = new GameController(fen);
  const director = new AnimationDirector({ rulesBoard: () => game.board(), rand: () => rand });
  const uninstall = installSequences(director);
  const events: FxEvent[] = [];
  const off = fxBus.subscribe((e) => events.push(e));
  const play = (san: string) => {
    const m = game.moveNotation(san)!;
    expect(m, san).toBeTruthy();
    director.enqueue({ kind: 'move', move: m });
    return m;
  };
  return {
    game,
    director,
    events,
    play,
    done() {
      off();
      uninstall();
    },
  };
}

const types = (events: FxEvent[]) => events.map((e) => e.type);

const ATTACKS: { name: string; fen: string; san: string; victim: Square }[] = [
  { name: 'white pawn (spear thrust)', fen: '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', san: 'exd5', victim: 'd5' },
  { name: 'black pawn (halberd chop)', fen: '4k3/8/8/3p4/4P3/8/8/4K3 b - - 0 1', san: 'dxe4', victim: 'e4' },
  { name: 'rook (tower crush)', fen: '4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1', san: 'Rxd5', victim: 'd5' },
  { name: 'knight (rear and slam)', fen: '4k3/8/8/3p4/8/4N3/8/4K3 w - - 0 1', san: 'Nxd5', victim: 'd5' },
  { name: 'bishop (crozier slam)', fen: '4k3/8/8/3p4/8/8/6B1/4K3 w - - 0 1', san: 'Bxd5', victim: 'd5' },
  { name: 'queen (spin and scepter)', fen: '4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1', san: 'Qxd5', victim: 'd5' },
  { name: 'king (greatsword cleave)', fen: '4k3/8/8/8/8/8/3p4/4K3 w - - 0 1', san: 'Kxd2', victim: 'd2' },
];

describe('capture geometry', () => {
  it('stops one step short of the victim, on the line from the start', () => {
    const ap = approachPoint({ x: 0, z: 3 }, { x: 0, z: -1 }, 0.7);
    expect(ap.x).toBeCloseTo(0);
    expect(ap.z).toBeCloseTo(-0.3);
    expect(ap.travel).toBeCloseTo(3.3);
    // already within reach: strike from where it stands
    expect(approachPoint({ x: 0, z: 0 }, { x: 0.7, z: 0.7 }, 0.9).travel).toBe(0);
  });

  it('knocks a statue straight back when that way is clear', () => {
    const p = knockbackPath({ x: 0.5, z: -0.5 }, { x: 0.5, z: 0.5 }, () => false);
    expect(p.dir.x).toBeCloseTo(0);
    expect(p.dir.z).toBeCloseTo(-1);
    expect(p.exit.z).toBeLessThan(-BOARD_EDGE);
    expect(p.blockers).toBe(0);
  });

  it('skids along a clearer path than straight through other statues', () => {
    // a wall of statues straight behind the victim, open to the side
    const wall = (x: number, z: number) => Math.abs(x - 0.5) < 0.5 && z < -1;
    const p = knockbackPath({ x: 0.5, z: -0.5 }, { x: 0.1, z: 0.5 }, wall);
    expect(p.blockers).toBe(0);
    expect(Math.abs(p.dir.x)).toBeGreaterThan(0.9);
    expect(Math.max(Math.abs(p.exit.x), Math.abs(p.exit.z))).toBeGreaterThan(BOARD_EDGE);
  });
});

describe('capture choreography', () => {
  for (const a of ATTACKS) {
    it(`${a.name}: approach, brace, blow, hit-stop, shatter, claim`, async () => {
      const t = setup(a.fen, 0.1);
      const victimId = t.director.model.at(a.victim)!.id;
      const m = t.game.moveNotation(a.san)!;
      t.game.undo();
      const moverId = t.director.model.at(m.from)!.id;
      let gapAtImpact = -1;
      let victimHiddenAtShatter = false;
      const off = fxBus.subscribe((e) => {
        if (e.type === 'impact') {
          const p = poses.get(moverId)!;
          const [vx, vz] = squareToWorld(a.victim);
          gapAtImpact = Math.hypot(p.x - vx, p.z - vz);
        }
        if (e.type === 'shatter') queueMicrotask(() => (victimHiddenAtShatter = hidden.has(victimId)));
      });
      t.play(a.san);
      await t.director.whenIdle();
      off();
      t.done();
      const ty = types(t.events);
      const order = ['brace', 'impact', 'hitstop', 'shatter'].map((k) => ty.indexOf(k as FxEvent['type']));
      expect(order.every((i) => i >= 0), ty.join(',')).toBe(true);
      expect([...order].sort((x, y) => x - y)).toEqual(order);
      expect(ty.filter((x) => x === 'impact')).toHaveLength(1);
      expect(ty.filter((x) => x === 'shatter')).toHaveLength(1);
      expect(ty).toContain(a.san.startsWith('B') ? 'charge' : 'swing');
      if (a.san.startsWith('B')) expect(ty).toContain('shockwave');
      if (a.san.startsWith('Q')) expect(ty).toContain('graze'); // the spinning slash grazes first
      const hs = t.events.find((e) => e.type === 'hitstop') as Extract<FxEvent, { type: 'hitstop' }>;
      expect(hs.ms).toBeCloseTo(80);
      // the blow was struck from about one step away, not from inside the victim
      const gap = STRIKE_GAP[m.piece];
      expect(gapAtImpact).toBeGreaterThan(gap - 0.45);
      expect(gapAtImpact).toBeLessThan(Math.max(gap + 0.3, 1.5));
      expect(victimHiddenAtShatter).toBe(true);
      // the victim is gone, the attacker holds the square, nothing left driven or hidden
      expect(t.director.model.get(victimId)).toBeUndefined();
      expect(t.director.model.at(m.to)!.id).toBe(moverId);
      expect(boardsEqual(t.director.model.toBoard(), t.game.board())).toBe(true);
      expect(poses.size).toBe(0);
      expect(hidden.size).toBe(0);
    });
  }

  it('knockback: the defender topples, is dragged off the edge and breaks apart below', async () => {
    const t = setup('4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1'); // the queen always knocks back
    const victimId = t.director.model.at('d5')!.id;
    let maxReach = 0;
    let minY = 0;
    const h = setInterval(() => {
      const v = poses.get(victimId);
      if (v) {
        maxReach = Math.max(maxReach, Math.abs(v.x), Math.abs(v.z));
        minY = Math.min(minY, v.y);
      }
    }, 2);
    t.play('Qxd5');
    await t.director.whenIdle();
    clearInterval(h);
    t.done();
    const ty = types(t.events);
    for (const k of ['impact', 'topple', 'drag', 'fall', 'shatter'] as const) expect(ty, k).toContain(k);
    expect(ty.indexOf('topple')).toBeLessThan(ty.indexOf('drag'));
    expect(ty.indexOf('drag')).toBeLessThan(ty.indexOf('fall'));
    const sh = t.events.find((e) => e.type === 'shatter') as Extract<FxEvent, { type: 'shatter' }>;
    expect(sh.far).toBe(true);
    expect(Math.max(Math.abs(sh.x), Math.abs(sh.z))).toBeGreaterThan(BOARD_EDGE);
    expect(maxReach).toBeGreaterThan(BOARD_EDGE);
    expect(minY).toBeLessThan(-0.4);
    expect(boardsEqual(t.director.model.toBoard(), t.game.board())).toBe(true);
    expect(poses.size).toBe(0);
  });

  it('en passant: the pawn strikes the pawn beside it, then strides into the empty square', async () => {
    const t = setup('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
    const mover = t.director.model.at('e5')!.id;
    t.play('exd6');
    await t.director.whenIdle();
    t.done();
    expect(types(t.events)).toContain('impact');
    expect(t.director.model.at('d5')).toBeUndefined();
    expect(t.director.model.at('d6')!.id).toBe(mover);
    expect(boardsEqual(t.director.model.toBoard(), t.game.board())).toBe(true);
  });

  it('a capture that promotes still ends on the rules board', async () => {
    const t = setup('3rk3/4P3/8/8/8/8/8/4K3 w - - 0 1');
    t.play('exd8=Q+');
    await t.director.whenIdle();
    t.done();
    expect(boardsEqual(t.director.model.toBoard(), t.game.board())).toBe(true);
  });

  it('skipping mid-blow finishes at once with the board right and nothing left hidden', async () => {
    const t = setup('4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1');
    gsap.globalTimeline.timeScale(0.05);
    t.play('Rxd5');
    await new Promise((r) => setTimeout(r, 60));
    t.director.skipCurrent();
    await t.director.whenIdle();
    gsap.globalTimeline.timeScale(20);
    t.done();
    expect(boardsEqual(t.director.model.toBoard(), t.game.board())).toBe(true);
    expect(poses.size).toBe(0);
    expect(hidden.size).toBe(0);
  });

  it('instant mode: captures resolve silently', async () => {
    const t = setup('4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1');
    t.director.setInstant(true);
    t.play('Rxd5');
    await t.director.whenIdle();
    t.done();
    expect(t.events).toEqual([]);
    expect(boardsEqual(t.director.model.toBoard(), t.game.board())).toBe(true);
  });

  it('a long game of captures never leaves the scene out of step with the rules', async () => {
    const t = setup('r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 3', 0.8);
    for (const san of ['exd4', 'Nxd4', 'Nxd4', 'Qxd4', 'Qf6', 'Qxf6', 'Nxf6']) t.play(san);
    await t.director.whenIdle();
    t.done();
    expect(t.events.filter((e) => e.type === 'impact')).toHaveLength(6);
    expect(boardsEqual(t.director.model.toBoard(), t.game.board())).toBe(true);
    expect(poses.size).toBe(0);
    expect(hidden.size).toBe(0);
  });
});
