import type { GameState } from '../engine/gameStore';
import { cameraCue, type Shot } from '../fx/cameraCue';
import { dormancy } from '../pieces/dormancy';
import { awakeGate, director, gameStore, netStore, sceneStore } from '../runtime';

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

/** New game settings, the autosaved game, or (two devices) the game the server has set up. */
export type BeginOptions = Partial<Pick<GameState, 'mode' | 'humanColor' | 'aiLevel'>> | 'continue' | 'online';

export async function begin(opts: BeginOptions): Promise<void> {
  const scene = sceneStore.getState();
  if (scene.screen !== 'title') return;
  // starting anything else leaves a game on two devices
  if (opts !== 'online' && netStore.getState().room) netStore.getState().leave();
  if (opts === 'continue') {
    if (!gameStore.getState().continueSaved()) gameStore.getState().newGame();
  } else if (opts === 'online') {
    // the network client has already put the board in step with the server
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

/**
 * Two devices: once both players are in the room the statues wake on both screens; if
 * this device is dropped from the room (left, or the game was opened elsewhere) it goes
 * back to the title screen.
 */
export function bindTwoDeviceFlow(): () => void {
  const ready = (n: ReturnType<typeof netStore.getState>) =>
    !!n.room && n.room.seats.w.taken && n.room.seats.b.taken && n.status === 'connected';
  return netStore.subscribe((n, prev) => {
    const screen = sceneStore.getState().screen;
    if (ready(n) && !ready(prev) && screen === 'title') void begin('online');
    if (prev.room && !n.room && screen !== 'title' && gameStore.getState().mode === 'online') showTitle();
  });
}

/** A click or key press while the statues are waking finishes it at once. */
export function skipWaking(): boolean {
  if (sceneStore.getState().screen !== 'waking') return false;
  dormancy.skip();
  return true;
}
