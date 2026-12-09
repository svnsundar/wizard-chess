import { describe, expect, it } from 'vitest';
import { createGameStore } from '../engine/gameStore';
import type { MoveInput } from '../engine/types';
import { bindDirector } from './bind';
import { createSceneStore } from './sceneStore';
import { bindViewSide, nextViewSide, type ViewSideInput } from './viewSide';

const mv = (from: string, to: string) => ({ from, to }) as MoveInput;
const base: ViewSideInput = { mode: 'local', humanColor: 'w', turn: 'b', followTurn: true, animating: false, over: false, current: 'w' };

describe('which side the camera faces', () => {
  it('vs the computer it is always the player’s side', () => {
    expect(nextViewSide({ ...base, mode: 'ai', humanColor: 'b', turn: 'w' })).toBe('b');
    expect(nextViewSide({ ...base, mode: 'ai', humanColor: 'w', turn: 'b' })).toBe('w');
  });
  it('in pass and play it follows the turn, but only once the move has finished animating', () => {
    expect(nextViewSide(base)).toBe('b');
    expect(nextViewSide({ ...base, animating: true })).toBe('w');
  });
  it('stays put once the game is over', () => {
    expect(nextViewSide({ ...base, over: true })).toBe('w');
  });
  it('with the setting off, pass and play stays on white’s side', () => {
    expect(nextViewSide({ ...base, followTurn: false, current: 'b' })).toBe('w');
  });

  async function setup(mode: 'ai' | 'local') {
    const game = createGameStore();
    game.getState().newGame({ mode, humanColor: 'w' });
    const scene = createSceneStore();
    scene.getState().updateSettings({ instantMoves: true });
    const { director } = bindDirector(game, scene);
    bindViewSide(game, scene);
    await director.whenIdle();
    return { game, scene, director };
  }

  it('turns after each move has played out in a pass-and-play game', async () => {
    const { game, scene, director } = await setup('local');
    expect(scene.getState().viewSide).toBe('w');
    // every turn of the camera happens with the director idle, never mid-move
    const busyAtTurn: boolean[] = [];
    let last = scene.getState().viewSide;
    scene.subscribe(() => {
      const side = scene.getState().viewSide;
      if (side !== last) busyAtTurn.push(director.isBusy() || scene.getState().animating);
      last = side;
    });
    game.getState().tryMove(mv('e2', 'e4'));
    expect(scene.getState().viewSide).toBe('w');
    await director.whenIdle();
    expect(busyAtTurn).toEqual([false]);
    expect(scene.getState().viewSide).toBe('b');
    game.getState().tryMove(mv('e7', 'e5'));
    await director.whenIdle();
    expect(scene.getState().viewSide).toBe('w');

    // switching the setting off puts the camera back on white's side and keeps it there
    game.getState().tryMove(mv('g1', 'f3'));
    await director.whenIdle();
    expect(scene.getState().viewSide).toBe('b');
    scene.getState().updateSettings({ followTurn: false });
    expect(scene.getState().viewSide).toBe('w');
  });

  it('keeps the final position in view after checkmate', async () => {
    const { game, scene, director } = await setup('local');
    for (const [f, t] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) {
      game.getState().tryMove(mv(f!, t!));
      await director.whenIdle();
    }
    expect(game.getState().result).not.toBeNull();
    expect(scene.getState().viewSide).toBe('b'); // black delivered mate; no swing to the loser
  });

  it('never changes against the computer', async () => {
    const { game, scene, director } = await setup('ai');
    game.getState().tryMove(mv('e2', 'e4'));
    await director.whenIdle();
    expect(scene.getState().viewSide).toBe('w');
    game.getState().newGame({ humanColor: 'b' });
    await director.whenIdle();
    expect(scene.getState().viewSide).toBe('b');
  });
});
