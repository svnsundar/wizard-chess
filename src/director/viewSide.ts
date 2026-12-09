import type { GameStore } from '../engine/gameStore';
import type { Color } from '../engine/types';
import type { SceneStore } from './sceneStore';

export interface ViewSideInput {
  mode: 'ai' | 'local' | 'online';
  humanColor: Color;
  turn: Color;
  /** Setting: in pass and play, turn the camera to whoever's move it is. */
  followTurn: boolean;
  /** The director is still playing a move (or capture, or ending). */
  animating: boolean;
  /** The game is over. */
  over: boolean;
  /** The side the camera faces now. */
  current: Color;
}

/**
 * Which side of the board the camera sits behind. Against the computer, or playing on two
 * devices, it is always the player's side. In pass and play it is white's, or (with "follow the turn" on) the side
 * to move, switching only once the last move has finished animating and never after
 * the game ends, so the camera stays on the final position.
 */
export function nextViewSide(s: ViewSideInput): Color {
  // against the computer or on two devices, each screen keeps its player's side
  if (s.mode !== 'local') return s.humanColor;
  if (!s.followTurn) return 'w';
  if (s.animating || s.over) return s.current;
  return s.turn;
}

/** Keep the scene store's `viewSide` in step with the game. Returns an unbind function. */
export function bindViewSide(game: GameStore, scene: SceneStore) {
  const update = () => {
    const g = game.getState();
    const sc = scene.getState();
    const side = nextViewSide({
      mode: g.mode,
      humanColor: g.humanColor,
      turn: g.status.turn,
      followTurn: sc.settings.followTurn,
      animating: sc.animating,
      over: g.result !== null,
      current: sc.viewSide,
    });
    if (side !== sc.viewSide) sc.setViewSide(side);
  };
  // A freshly loaded game shows the side to move straight away.
  {
    const g = game.getState();
    const sc = scene.getState();
    sc.setViewSide(nextViewSide({ mode: g.mode, humanColor: g.humanColor, turn: g.status.turn, followTurn: sc.settings.followTurn, animating: false, over: false, current: 'w' }));
  }
  // The rules store changes before the director hears about the move, so wait a
  // microtask: by then the move's animation has started and `animating` is set.
  const unsubGame = game.subscribe(() => queueMicrotask(update));
  const unsubScene = scene.subscribe((s, prev) => {
    if (s.animating !== prev.animating || s.settings !== prev.settings) update();
  });
  return () => {
    unsubGame();
    unsubScene();
  };
}
