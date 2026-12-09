import { useStore } from 'zustand';
import { bindDirector } from './director/bind';
import { createSceneStore } from './director/sceneStore';
import { bindViewSide } from './director/viewSide';
import { StockfishClient, createWorkerTransport } from './engine/ai';
import { attachAiDriver } from './engine/aiDriver';
import { createGameStore } from './engine/gameStore';
import { browserStorage } from './engine/persistence';
import { createNetClient } from './net/netClient';

/** App-wide singletons: the rules store, the scene store, the director and the AI. */
const storage = browserStorage();
export const gameStore = createGameStore({ storage });
export const sceneStore = createSceneStore(storage);
export const { director } = bindDirector(gameStore, sceneStore);
bindViewSide(gameStore, sceneStore);
/** Two-device play: the connection to the game server on the computer hosting the game. */
export const netStore = createNetClient({ game: gameStore, storage });

let client: StockfishClient | null = null;
export function stockfish(): StockfishClient {
  client ??= new StockfishClient(createWorkerTransport());
  return client;
}

/**
 * Held while the title screen is up and the statues are waking: the computer doesn't
 * start playing (as black's opponent) until the game screen is showing.
 */
let releaseGate: (() => void) | null = null;
let gate: Promise<void> = Promise.resolve();
export const awakeGate = {
  hold() {
    if (releaseGate) return;
    gate = new Promise<void>((r) => (releaseGate = r));
  },
  release() {
    releaseGate?.();
    releaseGate = null;
  },
  wait: () => gate,
};

attachAiDriver(gameStore, {
  think: (fen, level) => stockfish().think(fen, level),
  cancel: () => client?.cancel(),
}, {
  // The AI never moves while the previous move is still being animated.
  gate: async () => {
    await awakeGate.wait();
    await director.whenIdle();
  },
  onError: (e) => console.error('[ai]', e),
});

export const useGame = <T>(sel: (s: ReturnType<typeof gameStore.getState>) => T) => useStore(gameStore, sel);
export const useScene = <T>(sel: (s: ReturnType<typeof sceneStore.getState>) => T) => useStore(sceneStore, sel);
export const useNet = <T>(sel: (s: ReturnType<typeof netStore.getState>) => T) => useStore(netStore, sel);
