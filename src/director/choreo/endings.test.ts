import gsap from 'gsap';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { boardsEqual, GameController } from '../../engine/GameController';
import { describeEnding } from '../../engine/ending';
import { createGameStore } from '../../engine/gameStore';
import type { GameResult, MoveInput, MoveRecord } from '../../engine/types';
import { cameraCue, createCameraCue, shotPose } from '../../fx/cameraCue';
import { fxBus, type FxEvent } from '../../fx/fxBus';
import { createMood } from '../../fx/mood';
import { moodHoldFor } from '../../fx/moodHold';
import { squareToWorld } from '../../scene/coords';
import { AnimationDirector } from '../AnimationDirector';
import { bindDirector } from '../bind';
import { endingPhasesFor, phasesFor } from '../phases';
import { createSceneStore } from '../sceneStore';
import { installEndings, KNEEL, YIELD } from './endings';
import { clearEnding, endPoses, fallen, poses } from './poses';
import { installSequences } from './sequences';

beforeAll(() => {
  gsap.globalTimeline.timeScale(20);
});
afterAll(() => {
  gsap.globalTimeline.timeScale(1);
});
beforeEach(() => {
  clearEnding();
  cameraCue.clear();
});

function setup(fen?: string) {
  const game = new GameController(fen);
  const director = new AnimationDirector({ rulesBoard: () => game.board() });
  const offs = [installSequences(director), installEndings(director)];
  const events: FxEvent[] = [];
  const off = fxBus.subscribe((e) => events.push(e));
  let last: MoveRecord | null = null;
  const play = (san: string) => {
    last = game.moveNotation(san)!;
    director.enqueue({ kind: 'move', move: last });
    return last;
  };
  const end = (result: GameResult) => director.enqueue({ kind: 'ending', ending: describeEnding(result, game.fen(), last) });
  const done = () => {
    off();
    offs.forEach((o) => o());
  };
  return { game, director, events, play, end, done };
}

const SCHOLAR = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6'];

describe('phase lists', () => {
  it('promotion and check add their own phases; mate does not get a check beat', () => {
    const g = new GameController('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const promo = g.move({ from: 'a7', to: 'a8', promotion: 'q' })!;
    const ph = phasesFor(promo, 'shatter');
    expect(ph.slice(-4)).toEqual(['claim', 'promote', 'settle', 'check']);
    const g2 = new GameController();
    for (const s of SCHOLAR) g2.moveNotation(s);
    const mate = g2.moveNotation('Qxf7#')!;
    expect(phasesFor(mate, 'shatter')).not.toContain('check');
    expect(endingPhasesFor('checkmate')).toEqual(['finisher', 'downfall', 'aftermath']);
    expect(endingPhasesFor('draw')).toEqual(['yield']);
  });
});

describe('promotion', () => {
  it('the pawn cracks and bursts with light, then re-forms as the chosen piece', async () => {
    const { director, events, play, game, done } = setup('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const id = director.model.at('a7')!.id;
    const typeAt: string[] = [];
    director.subscribe((e) => {
      if (e.type === 'phase') typeAt.push(`${e.phase}:${director.model.get(id)?.type}`);
    });
    let scaleSeen = 1;
    const h = setInterval(() => {
      const p = poses.get(id);
      if (p?.scale !== undefined) scaleSeen = Math.min(scaleSeen, p.scale);
    }, 2);
    play('a8=N');
    await director.whenIdle();
    clearInterval(h);
    done();
    const types = events.map((e) => e.type);
    expect(types.filter((t) => t === 'crack').length).toBeGreaterThanOrEqual(2);
    expect(types).toContain('promote');
    expect(types.indexOf('promote')).toBeGreaterThan(types.indexOf('crack'));
    // still a pawn while it cracks; a knight once it has burst
    expect(typeAt).toContain('promote:p');
    expect(typeAt).toContain('settle:n');
    expect(scaleSeen).toBeLessThan(0.9);
    expect(poses.size).toBe(0);
    expect(director.model.at('a8')).toMatchObject({ id, type: 'n' });
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
  });

  it('instant mode still promotes', async () => {
    const { director, events, play, done } = setup('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    director.setInstant(true);
    play('a8=Q');
    await director.whenIdle();
    done();
    expect(director.model.at('a8')?.type).toBe('q');
    expect(events.map((e) => e.type)).not.toContain('promote');
  });
});

describe('check', () => {
  it('flares the threatened king with a rumble and a push-in', async () => {
    const { director, events, play, done } = setup('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
    play('Ra8+');
    await director.whenIdle();
    done();
    const check = events.find((e) => e.type === 'check') as Extract<FxEvent, { type: 'check' }>;
    expect(check).toBeDefined();
    expect(check.color).toBe('b');
    const [x, z] = squareToWorld('e8');
    expect([check.x, check.z]).toEqual([x, z]);
  });
});

describe('checkmate', () => {
  it('the queen strikes, the king cracks, kneels and breaks apart; the queen goes home', async () => {
    const { director, events, play, end, game, done } = setup();
    for (const s of SCHOLAR) play(s);
    await director.whenIdle();
    const kingId = director.model.at('e8')!.id;
    const queenId = director.model.at('h5')!.id;
    play('Qxf7#');
    end({ kind: 'checkmate', winner: 'w' });
    events.length = 0;
    const kingY: number[] = [];
    const queenAt: { x: number; z: number }[] = [];
    const h = setInterval(() => {
      const k = poses.get(kingId);
      if (k) kingY.push(k.y);
      const q = poses.get(queenId);
      if (q) queenAt.push({ x: q.x, z: q.z });
    }, 2);
    await director.whenIdle();
    clearInterval(h);
    done();
    const types = events.map((e) => e.type);
    for (const t of ['impact', 'doom', 'crack', 'crumble', 'shatter'] as const) expect(types).toContain(t);
    // crown cracks after the blow, the king kneels, then breaks apart
    const after = types.slice(types.lastIndexOf('doom'));
    expect(after.indexOf('crack')).toBeLessThan(after.indexOf('crumble'));
    expect(after.indexOf('crumble')).toBeLessThan(after.lastIndexOf('shatter'));
    expect(Math.min(...kingY)).toBeLessThan(KNEEL.y * 0.8);
    expect(fallen.has(kingId)).toBe(true);
    // the queen came close to the king to strike, then walked back to f7
    const [kx, kz] = squareToWorld('e8');
    expect(Math.min(...queenAt.map((q) => Math.hypot(q.x - kx, q.z - kz)))).toBeLessThan(1.0);
    const [fx, fz] = squareToWorld('f7');
    const lastQ = queenAt.at(-1)!;
    expect(Math.hypot(lastQ.x - fx, lastQ.z - fz)).toBeLessThan(0.05);
    // the camera orbits the fallen king
    expect(cameraCue.shot?.orbit).toBeGreaterThan(0);
    expect(cameraCue.shot?.focus[0]).toBeCloseTo(kx);
    // the rules board is untouched: the king is still "there", just fallen
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
    expect(poses.size).toBe(0);
  });

  it('a new game raises the fallen king and releases the camera', async () => {
    const { director, play, end, done } = setup();
    for (const s of [...SCHOLAR, 'Qxf7#']) play(s);
    director.setInstant(true);
    end({ kind: 'checkmate', winner: 'w' });
    await director.whenIdle();
    expect(fallen.size).toBe(1);
    expect(cameraCue.shot).not.toBeNull();
    director.interrupt(new GameController().board(), 'new-game');
    await director.whenIdle();
    done();
    expect(fallen.size).toBe(0);
    expect(cameraCue.shot).toBeNull();
  });

  it('skipping mid-ending still leaves the king fallen and the board right', async () => {
    const { director, play, end, game, done } = setup();
    for (const s of [...SCHOLAR, 'Qxf7#']) play(s);
    await director.whenIdle();
    end({ kind: 'checkmate', winner: 'w' });
    await new Promise((r) => setTimeout(r, 15));
    director.skipCurrent();
    await director.whenIdle();
    done();
    expect(fallen.size).toBe(1);
    expect(poses.size).toBe(0);
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
  });
});

describe('resignation and draws', () => {
  it('the loser king lays down its sword and stays down', async () => {
    const { director, events, end, done } = setup();
    const kingId = director.model.at('e1')!.id;
    end({ kind: 'resignation', winner: 'b' });
    await director.whenIdle();
    done();
    expect(events.filter((e) => e.type === 'yield')).toHaveLength(1);
    const p = endPoses.get(kingId)!;
    expect(p.y).toBeCloseTo(YIELD.y);
    expect(p.glow).toBeCloseTo(YIELD.glow);
    expect(endPoses.size).toBe(1);
    expect(fallen.size).toBe(0);
    expect(cameraCue.shot).not.toBeNull();
  });

  it('a draw: both kings yield, no camera cut', async () => {
    const { director, events, end, done } = setup();
    end({ kind: 'draw', reason: 'agreement' });
    await director.whenIdle();
    done();
    expect(events.filter((e) => e.type === 'yield')).toHaveLength(2);
    expect(endPoses.size).toBe(2);
    expect(cameraCue.shot).toBeNull();
  });
});

describe('store binding', () => {
  const mv = (from: string, to: string) => ({ from, to }) as MoveInput;

  it('checkmate on the board plays the ending, then the summary is due; undo clears it', async () => {
    const game = createGameStore();
    game.getState().newGame({ mode: 'local' });
    const scene = createSceneStore();
    scene.getState().updateSettings({ instantMoves: true });
    const { director, unbind } = bindDirector(game, scene);
    const offs = [installSequences(director), installEndings(director)];
    const seen: string[] = [];
    director.subscribe((e) => {
      if (e.type === 'sequence-start') seen.push(e.command.kind);
    });
    for (const [f, t] of [['e2', 'e4'], ['e7', 'e5'], ['f1', 'c4'], ['b8', 'c6'], ['d1', 'h5'], ['g8', 'f6'], ['h5', 'f7']]) game.getState().tryMove(mv(f!, t!));
    await director.whenIdle();
    expect(seen.at(-1)).toBe('ending');
    expect(scene.getState().ending).toBe('done');
    expect(fallen.size).toBe(1);
    game.getState().undo();
    await director.whenIdle();
    expect(scene.getState().ending).toBe('none');
    expect(fallen.size).toBe(0);
    unbind();
    offs.forEach((o) => o());
  });

  it('resigning plays the quiet ending', async () => {
    const game = createGameStore();
    const scene = createSceneStore();
    scene.getState().updateSettings({ instantMoves: true });
    const { director, unbind } = bindDirector(game, scene);
    const offs = [installSequences(director), installEndings(director)];
    game.getState().resign('w');
    await director.whenIdle();
    expect(scene.getState().ending).toBe('done');
    expect(endPoses.size).toBe(1);
    game.getState().newGame();
    await director.whenIdle();
    expect(endPoses.size).toBe(0);
    expect(scene.getState().ending).toBe('none');
    unbind();
    offs.forEach((o) => o());
  });
});

describe('mood and camera cues', () => {
  it('mood darkens fast, holds while in check, and recovers slowly', () => {
    const m = createMood();
    let l = 0;
    for (let i = 0; i < 30; i++) l = m.step(1 / 30, 0.45);
    expect(l).toBeGreaterThan(0.4);
    for (let i = 0; i < 30; i++) l = m.step(1 / 30, 0);
    expect(l).toBeGreaterThan(0.1);
    for (let i = 0; i < 300; i++) l = m.step(1 / 30, 0);
    expect(l).toBeLessThan(0.01);
    m.flare(1);
    for (let i = 0; i < 15; i++) l = m.step(1 / 30, 0);
    expect(l).toBeGreaterThan(0.5);
  });

  it('mood hold: check, checkmate and quieter endings', () => {
    expect(moodHoldFor({ inCheck: false, result: null, ending: 'none' })).toBe(0);
    expect(moodHoldFor({ inCheck: true, result: null, ending: 'none' })).toBeGreaterThan(0.3);
    expect(moodHoldFor({ inCheck: true, result: { kind: 'checkmate' }, ending: 'playing' })).toBeGreaterThan(0.6);
    expect(moodHoldFor({ inCheck: false, result: { kind: 'draw' }, ending: 'done' })).toBeLessThan(0.3);
  });

  it('push-in eases in and back out; shots orbit their focus', () => {
    const c = createCameraCue();
    c.pushIn(1);
    let peak = 0;
    let p = 0;
    for (let i = 0; i < 300; i++) {
      p = c.stepPush(1 / 60);
      peak = Math.max(peak, p);
    }
    expect(peak).toBeGreaterThan(0.4);
    expect(p).toBeLessThan(peak * 0.2);
    const shot = { focus: [1, 0.8, -2] as [number, number, number], angle: 0, distance: 4, height: 1, fov: 34, orbit: 0.5, startedAt: 0 };
    const a = shotPose(shot, 0);
    const b = shotPose(shot, 2);
    expect(a.position).toEqual([1, 1.8, 2]);
    expect(Math.hypot(b.position[0] - 1, b.position[2] + 2)).toBeCloseTo(4);
    expect(b.position[0]).not.toBeCloseTo(a.position[0]);
  });
});
