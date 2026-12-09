import { describe, expect, it } from 'vitest';
import { bindDirector } from '../director/bind';
import { createSceneStore } from '../director/sceneStore';
import { createGameStore } from '../engine/gameStore';
import { PHASES } from '../director/phases';
import { choosePromotion, clickSquare, handleKey, resolveClickSquare, showLesson, type InputDeps } from './selection';

function setup(fen?: string) {
  const game = createGameStore();
  game.getState().newGame({ mode: 'local' });
  if (fen) game.getState().load(fen);
  const scene = createSceneStore();
  scene.getState().updateSettings({ instantMoves: true });
  const { director } = bindDirector(game, scene);
  const deps: InputDeps = { game, scene, director };
  return { game, scene, director, deps };
}

describe('click selection', () => {
  it('select, show legal targets, move', async () => {
    const { game, scene, director, deps } = setup();
    await director.whenIdle();
    expect(clickSquare(deps, 'g1')).toBe('selected');
    expect(scene.getState().legalTargets.sort()).toEqual(['f3', 'h3']);
    expect(clickSquare(deps, 'f3')).toBe('moved');
    expect(game.getState().history[0]!.san).toBe('Nf3');
    expect(scene.getState().selected).toBeNull();
  });

  it('cannot select opponent pieces or empty squares', async () => {
    const { director, deps } = setup();
    await director.whenIdle();
    expect(clickSquare(deps, 'e7')).toBe('ignored');
    expect(clickSquare(deps, 'e4')).toBe('ignored');
  });

  it('clicking another own piece switches selection; a non-target deselects', async () => {
    const { scene, director, deps } = setup();
    await director.whenIdle();
    clickSquare(deps, 'g1');
    expect(clickSquare(deps, 'b1')).toBe('selected');
    expect(scene.getState().selected).toBe('b1');
    expect(clickSquare(deps, 'e5')).toBe('deselected');
    expect(scene.getState().selected).toBeNull();
  });

  it('a click during an animation skips it instead of selecting', () => {
    const { director, scene, deps } = setup();
    scene.getState().updateSettings({ instantMoves: false });
    director.on('travel', (ctx) => ctx.wait(60_000));
    deps.game.getState().tryMove({ from: 'e2', to: 'e4' });
    expect(director.isBusy()).toBe(true);
    expect(clickSquare(deps, 'e7')).toBe('skipped');
  });

  it('Space skips, Escape deselects', async () => {
    const { director, scene, deps } = setup();
    scene.getState().updateSettings({ instantMoves: false });
    for (const p of PHASES) director.on(p, (ctx) => ctx.wait(60_000));
    deps.game.getState().tryMove({ from: 'e2', to: 'e4' });
    handleKey(deps, ' ');
    await director.whenIdle();
    clickSquare(deps, 'e7');
    expect(scene.getState().selected).toBe('e7');
    handleKey(deps, 'Escape');
    expect(scene.getState().selected).toBeNull();
  });

  it('promotion waits for the picker, then commits the chosen piece', async () => {
    const { game, scene, director, deps } = setup('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    await director.whenIdle();
    clickSquare(deps, 'a7');
    expect(clickSquare(deps, 'a8')).toBe('promotion-pending');
    expect(game.getState().history).toHaveLength(0);
    expect(clickSquare(deps, 'e1')).toBe('ignored'); // picker is modal
    expect(choosePromotion(deps, 'n')).toBe(true);
    expect(game.getState().board().a8).toEqual({ type: 'n', color: 'w' });
    expect(scene.getState().pendingPromotion).toBeNull();
  });

  it('cancelling the picker makes no move', async () => {
    const { game, director, deps } = setup('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    await director.whenIdle();
    clickSquare(deps, 'a7');
    clickSquare(deps, 'a8');
    expect(choosePromotion(deps, null)).toBe(false);
    expect(game.getState().history).toHaveLength(0);
  });
});

describe('click ray resolution', () => {
  it('a pawn hidden behind the king is still selectable via the board square', async () => {
    const { director, deps } = setup();
    await director.whenIdle();
    // The ray hits the e1 king first, then lands on e2.
    expect(resolveClickSquare(deps, ['e1'], 'e2')).toBe('e1'); // both own: first hit wins
    clickSquare(deps, 'e2');
    // With the pawn selected, aiming at e4 over the top of other pieces moves there.
    expect(resolveClickSquare(deps, ['d2'], 'e4')).toBe('e4');
  });
  it('an enemy piece that is a legal target wins over the square behind it', async () => {
    const { director, deps, game } = setup();
    await director.whenIdle();
    for (const [f, t] of [['e2', 'e4'], ['d7', 'd5']]) game.getState().tryMove({ from: f, to: t } as never);
    await director.whenIdle();
    clickSquare(deps, 'e4');
    expect(resolveClickSquare(deps, ['d5'], 'd6')).toBe('d5');
  });
  it('prefers your own piece over an enemy piece in front of it', async () => {
    const { director, deps } = setup();
    await director.whenIdle();
    expect(resolveClickSquare(deps, ['e7', 'e2'], 'e3')).toBe('e2');
    expect(resolveClickSquare(deps, [], 'e5')).toBe('e5');
    expect(resolveClickSquare(deps, [], null)).toBeNull();
  });
});

describe('title screen and move lessons', () => {
  it('ignores board clicks until the game screen is showing', async () => {
    const { scene, director, deps } = setup();
    await director.whenIdle();
    scene.getState().setScreen('title');
    expect(clickSquare(deps, 'g1')).toBe('ignored');
    scene.getState().setScreen('game');
    expect(clickSquare(deps, 'g1')).toBe('selected');
  });

  it('shows how a piece moves, for either side, and clears on click, Escape or a move', async () => {
    const { game, scene, director, deps } = setup();
    await director.whenIdle();
    expect(showLesson(deps, 'b8')).toBe(true);
    expect(scene.getState().lesson?.targets.sort()).toEqual(['a6', 'c6']);
    expect(scene.getState().lesson?.text).toMatch(/Black knight/);
    handleKey(deps, 'Escape');
    expect(scene.getState().lesson).toBeNull();
    showLesson(deps, 'e2');
    clickSquare(deps, 'e2');
    expect(scene.getState().lesson).toBeNull();
    showLesson(deps, 'd2');
    game.getState().tryMove({ from: 'e2', to: 'e4' });
    expect(scene.getState().lesson).toBeNull();
    expect(showLesson(deps, 'e5')).toBe(false);
    scene.getState().updateSettings({ showMoves: false });
    expect(showLesson(deps, 'g1')).toBe(false);
  });
});

describe('keyboard shortcuts', () => {
  it('M toggles mute and 1-4 pick camera views during a game', () => {
    const { scene, deps } = setup();
    expect(handleKey(deps, 'm')).toBe(true);
    expect(scene.getState().settings.muted).toBe(true);
    handleKey(deps, 'M');
    expect(scene.getState().settings.muted).toBe(false);
    expect(handleKey(deps, '3')).toBe(true);
    expect(scene.getState().cameraPreset).toBe('top-down');
    handleKey(deps, '1');
    expect(scene.getState().cameraPreset).toBe('player');
    // not on the title screen: the fly-through owns the camera there
    scene.getState().setScreen('title');
    expect(handleKey(deps, '2')).toBe(false);
    expect(scene.getState().cameraPreset).toBe('player');
  });
});
