import type { GameState } from '../engine/gameStore';
import { cameraCue, type Shot } from '../fx/cameraCue';
import { dormancy } from '../pieces/dormancy';
import { awakeGate, director, gameStore, sceneStore } from '../runtime';

/**
 * The title screen and the walk from it into a game: the camera drifts slowly round the
 * hall over the sleeping, dust-covered army; "Begin" starts the game, hands the camera
 * back to the player's view and wakes the statues in a ripple.
 */
const FLY_THROUGH: Shot = { focus: [0, 0.6, -1.5], angle: Math.PI * 0.78, distance: 10.5, height: 2.6, fov: 40, orbit: 0.045 };

export function showTitle(): void {
  awakeGate.hold();
  director.skipAll();
  sceneStore.getState().select(null);
  sceneStore.getState().setLesson(null);
  sceneStore.getState().setHint(null);
  sceneStore.getState().setScreen('title');
  dormancy.sleep();
  cameraCue.setShot(FLY_THROUGH);
}

export type BeginOptions = Partial<Pick<GameState, 'mode' | 'humanColor' | 'aiLevel'>> | 'continue';

export async function begin(opts: BeginOptions): Promise<void> {
  const scene = sceneStore.getState();
  if (scene.screen !== 'title') return;
  if (opts === 'continue') {
    if (!gameStore.getState().continueSaved()) gameStore.getState().newGame();
  } else {
    gameStore.getState().newGame(opts);
  }
  scene.setCameraPreset('player');
  cameraCue.setShot(null);
  scene.setScreen('waking');
  await director.whenIdle();
  const { animSpeed, instantMoves } = sceneStore.getState().settings;
  const actors = director.model.all().map((a) => ({ id: a.id, square: a.square }));
  const waking = dormancy.awaken(actors, animSpeed);
  if (instantMoves) dormancy.skip();
  await waking;
  sceneStore.getState().setScreen('game');
  awakeGate.release();
}

/** A click or key press while the statues are waking finishes it at once. */
export function skipWaking(): boolean {
  if (sceneStore.getState().screen !== 'waking') return false;
  dormancy.skip();
  return true;
}
