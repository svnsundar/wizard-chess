import gsap from 'gsap';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GameController, boardsEqual } from '../../engine/GameController';
import { fxBus, type FxEvent } from '../../fx/fxBus';
import { squareToWorld } from '../../scene/coords';
import { AnimationDirector } from '../AnimationDirector';
import { poses } from './poses';
import { installSequences } from './sequences';

beforeAll(() => {
  gsap.globalTimeline.timeScale(20); // run the choreography fast in tests
});
afterAll(() => {
  gsap.globalTimeline.timeScale(1);
});

function setup(fen?: string) {
  const game = new GameController(fen);
  const director = new AnimationDirector({ rulesBoard: () => game.board() });
  installSequences(director);
  const events: FxEvent[] = [];
  const off = fxBus.subscribe((e) => events.push(e));
  const play = (san: string) => {
    const m = game.moveNotation(san)!;
    director.enqueue({ kind: 'move', move: m });
    return m;
  };
  return { game, director, events, play, off };
}

/** Record the mover's pose every few ms while a sequence runs. */
function sample(id: string, ms = 2) {
  const out: { x: number; y: number; z: number; yaw: number }[] = [];
  const h = setInterval(() => {
    const p = poses.get(id);
    if (p) out.push({ ...p });
  }, ms);
  return { out, stop: () => clearInterval(h) };
}

describe('movement choreography', () => {
  it('a pawn strides: lift, sift, footfalls, then rests on its new square', async () => {
    const { director, events, play, off, game } = setup();
    const id = director.model.at('e2')!.id;
    const s = sample(id);
    play('e4');
    await director.whenIdle();
    s.stop();
    off();
    const types = events.map((e) => e.type);
    expect(types[0]).toBe('lift');
    expect(types[1]).toBe('sift');
    const steps = types.filter((t) => t === 'footfall').length;
    expect(steps).toBeGreaterThanOrEqual(3);
    expect(types).not.toContain('turn'); // white pawns already face their direction of travel
    expect(poses.size).toBe(0);
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
    // it really travelled through the squares in between, rising and rocking
    const [, z3] = squareToWorld('e3');
    expect(s.out.some((p) => Math.abs(p.z - z3) < 0.3)).toBe(true);
    expect(Math.max(...s.out.map((p) => p.y))).toBeGreaterThan(0.05);
    // the last footfall lands on e4
    const last = events.filter((e) => e.type === 'footfall').at(-1) as Extract<FxEvent, { type: 'footfall' }>;
    const [x4, z4] = squareToWorld('e4');
    expect(Math.hypot(last.x - x4, last.z - z4)).toBeLessThan(0.01);
  });

  it('turns heavily toward a diagonal target and turns back to face the enemy at the end', async () => {
    const { director, events, play, off } = setup();
    play('e4');
    play('e5');
    await director.whenIdle();
    events.length = 0;
    const id = director.model.at('f1')!.id;
    const s = sample(id);
    // finer time steps, so the last sample lands near the end of the turn back even under load
    gsap.globalTimeline.timeScale(4);
    play('Bc4');
    await director.whenIdle();
    gsap.globalTimeline.timeScale(20);
    s.stop();
    off();
    expect(events.some((e) => e.type === 'turn')).toBe(true);
    expect(events.some((e) => e.type === 'glide')).toBe(true); // bishops grind along
    expect(events.filter((e) => e.type === 'trail').length).toBeGreaterThan(3);
    const yaws = s.out.map((p) => p.yaw);
    expect(Math.max(...yaws.map(Math.abs))).toBeGreaterThan(0.5); // faced up-left
    expect(Math.abs(yaws.at(-1)!)).toBeLessThan(0.2); // and back toward black
  });

  it('a knight rears, leaps high, and lands once', async () => {
    const { director, events, play, off } = setup();
    const id = director.model.at('g1')!.id;
    const s = sample(id);
    play('Nf3');
    await director.whenIdle();
    s.stop();
    off();
    expect(events.filter((e) => e.type === 'land')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'footfall')).toHaveLength(0);
    expect(Math.max(...s.out.map((p) => p.y))).toBeGreaterThan(0.9);
  });

  it('a rook stomps', async () => {
    const { director, events, play, off } = setup('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
    play('Ra5');
    await director.whenIdle();
    off();
    expect(events.filter((e) => e.type === 'stomp').length).toBeGreaterThanOrEqual(3);
  });

  it('castling moves king and rook together', async () => {
    const { director, events, play, off, game } = setup('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1');
    const rook = director.model.at('h1')!.id;
    const s = sample(rook);
    play('O-O');
    await director.whenIdle();
    s.stop();
    off();
    expect(s.out.length).toBeGreaterThan(3); // the rook was animated, not snapped
    expect(events.filter((e) => e.type === 'stomp').length).toBeGreaterThan(0);
    expect(director.model.at('f1')!.id).toBe(rook);
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
  });

  it('skipping mid-travel finishes instantly and leaves no pose behind', async () => {
    const { director, play, off, game } = setup();
    gsap.globalTimeline.timeScale(0.05); // crawl
    play('d4');
    await new Promise((r) => setTimeout(r, 40));
    expect(poses.size).toBe(1);
    director.skipCurrent();
    await director.whenIdle();
    gsap.globalTimeline.timeScale(20);
    off();
    expect(poses.size).toBe(0);
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
  });

  it('instant mode emits no effects and drives no poses', async () => {
    const { director, events, play, off } = setup();
    director.setInstant(true);
    play('e4');
    play('Nf6');
    await director.whenIdle();
    off();
    expect(events).toEqual([]);
    expect(poses.size).toBe(0);
  });
});
