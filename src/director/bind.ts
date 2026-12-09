import type { GameStore } from '../engine/gameStore';
import { describeEnding } from '../engine/ending';
import type { GameResult } from '../engine/types';
import { AnimationDirector } from './AnimationDirector';
import type { SceneStore } from './sceneStore';

/**
 * Wire the rules layer to the animation layer: every committed change becomes a
 * director command; settings flow into the director. Returns the director and an
 * unbind function.
 */
export function bindDirector(game: GameStore, scene: SceneStore) {
  const director = new AnimationDirector({ rulesBoard: () => game.getState().board() });

  const enqueueEnding = (result: GameResult) => {
    const g = game.getState();
    director.enqueue({ kind: 'ending', ending: describeEnding(result, g.fen, g.history.at(-1) ?? null) });
  };

  const unsubCommits = game.getState().subscribeCommits((e) => {
    scene.getState().setHint(null);
    scene.getState().setLesson(null);
    if (e.kind === 'move') {
      director.enqueue({ kind: 'move', move: e.move });
      // checkmate or a draw on the board: play the ending once the move has landed
      const result = game.getState().result;
      if (result) enqueueEnding(result);
    } else {
      scene.getState().setEnding('none');
      director.interrupt(e.board, e.reason);
    }
  });

  // Resignation and agreed draws end the game without a move.
  const unsubResult = game.subscribe((s, prev) => {
    if (s.result && !prev.result && s.history === prev.history) enqueueEnding(s.result);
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
    if (e.type === 'sequence-start') {
      scene.getState().setAnimating(true);
      if (e.command.kind === 'ending') scene.getState().setEnding('playing');
    }
    if (e.type === 'sequence-end' && e.command.kind === 'ending' && game.getState().result) scene.getState().setEnding('done');
    if (e.type === 'idle') scene.getState().setAnimating(false);
    if (e.type === 'handler-error') console.warn('[director] animation error in', e.phase, e.error);
  });

  return {
    director,
    unbind() {
      unsubCommits();
      unsubResult();
      unsubScene();
      unsubDirector();
    },
  };
}
