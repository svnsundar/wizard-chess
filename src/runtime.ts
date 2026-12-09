import { useStore } from 'zustand';
import { bindDirector } from './director/bind';
import { createSceneStore } from './director/sceneStore';
import { StockfishClient, createWorkerTransport } from './engine/ai';
import { attachAiDriver } from './engine/aiDriver';
import { createGameStore } from './engine/gameStore';
import { browserStorage } from './engine/persistence';

/** App-wide singletons: the rules store, the scene store, the director and the AI. */
const storage = browserStorage();
export const gameStore = createGameStore({ storage });
export const sceneStore = createSceneStore(storage);
export const { director } = bindDirector(gameStore, sceneStore);

let client: StockfishClient | null = null;
export function stockfish(): StockfishClient {
  client ??= new StockfishClient(createWorkerTransport());
  return client;
}

attachAiDriver(gameStore, {
  think: (fen, level) => stockfish().think(fen, level),
  cancel: () => client?.cancel(),
}, {
  // The AI never moves while the previous move is still being animated.
  gate: () => director.whenIdle(),
  onError: (e) => console.error('[ai]', e),
});

export const useGame = <T>(sel: (s: ReturnType<typeof gameStore.getState>) => T) => useStore(gameStore, sel);
export const useScene = <T>(sel: (s: ReturnType<typeof sceneStore.getState>) => T) => useStore(sceneStore, sel);
