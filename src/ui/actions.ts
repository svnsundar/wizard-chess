import { sceneStore, stockfish, gameStore } from '../runtime';

/** Ask the engine for the best move: the piece glows and its target square pulses. */
export async function requestHint(): Promise<boolean> {
  const g = gameStore.getState();
  if (!g.isHumanTurn() || g.result) return false;
  try {
    const m = await stockfish().hint(g.fen);
    if (gameStore.getState().fen !== g.fen) return false; // the position moved on meanwhile
    sceneStore.getState().select(null);
    sceneStore.getState().setHint({ from: m.from, to: m.to });
    return true;
  } catch {
    return false; // cancelled
  }
}
