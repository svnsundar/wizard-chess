import type { GameStore } from '../engine/gameStore';
import { AnimationDirector } from './AnimationDirector';
import type { SceneStore } from './sceneStore';

/**
 * Wire the rules layer to the animation layer: every committed change becomes a
 * director command; settings flow into the director. Returns the director and an
 * unbind function.
 */
export function bindDirector(game: GameStore, scene: SceneStore) {
  const director = new AnimationDirector({ rulesBoard: () => game.getState().board() });

  const unsubCommits = game.getState().subscribeCommits((e) => {
    scene.getState().setHint(null);
    if (e.kind === 'move') director.enqueue({ kind: 'move', move: e.move });
    else director.interrupt(e.board, e.reason);
  });

  const applySettings = () => {
    const { animSpeed, instantMoves } = scene.getState().settings;
    director.setSpeed(animSpeed);
    director.setInstant(instantMoves);
  };
  applySettings();
  const unsubScene = scene.subscribe((s, prev) => {
    if (s.settings !== prev.settings) applySettings();
  });

  const unsubDirector = director.subscribe((e) => {
    if (e.type === 'sequence-start') scene.getState().setAnimating(true);
    if (e.type === 'idle') scene.getState().setAnimating(false);
    if (e.type === 'handler-error') console.warn('[director] animation error in', e.phase, e.error);
  });

  return {
    director,
    unbind() {
      unsubCommits();
      unsubScene();
      unsubDirector();
    },
  };
}
