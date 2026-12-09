import { describe, expect, it } from 'vitest';
import { boardsEqual } from '../engine/GameController';
import { createGameStore } from '../engine/gameStore';
import type { MoveInput } from '../engine/types';
import { bindDirector } from './bind';
import { createSceneStore } from './sceneStore';

const mv = (from: string, to: string) => ({ from, to }) as MoveInput;

describe('store → director binding', () => {
  it('scene follows moves, undo and new game', async () => {
    const game = createGameStore();
    game.getState().newGame({ mode: 'local' });
    const scene = createSceneStore();
    scene.getState().updateSettings({ instantMoves: true });
    const { director } = bindDirector(game, scene);

    for (const [f, t] of [['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5'], ['d8', 'd5']]) game.getState().tryMove(mv(f!, t!));
    await director.whenIdle();
    expect(boardsEqual(director.model.toBoard(), game.getState().board())).toBe(true);

    game.getState().undo();
    await director.whenIdle();
    expect(boardsEqual(director.model.toBoard(), game.getState().board())).toBe(true);

    game.getState().newGame();
    await director.whenIdle();
    expect(director.model.all()).toHaveLength(32);
    expect(scene.getState().animating).toBe(false);
  });

  it('clamps animation speed and pushes it into the director', () => {
    const game = createGameStore();
    const scene = createSceneStore();
    const { director } = bindDirector(game, scene);
    scene.getState().updateSettings({ animSpeed: 1.5 });
    expect(director.speed).toBe(1.5);
    scene.getState().updateSettings({ animSpeed: 9 });
    expect(director.speed).toBe(2);
  });
});
