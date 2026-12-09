import { AI_LEVELS, type ThinkResult } from './ai';
import type { GameStore } from './gameStore';

export interface Thinker {
  think(fen: string, level: (typeof AI_LEVELS)[keyof typeof AI_LEVELS]): Promise<ThinkResult>;
  cancel(): void;
}

/**
 * Watches the game store and asks the engine for a move whenever it is the AI's turn.
 * `gate` lets the UI hold the AI back (e.g. until the previous move finished animating).
 */
export function attachAiDriver(
  store: GameStore,
  thinker: Thinker,
  opts: { gate?: () => Promise<void>; onError?: (e: unknown) => void } = {},
): () => void {
  let pendingFor = -1;

  const check = () => {
    const s = store.getState();
    const aiTurn = s.mode === 'ai' && !s.result && s.status.turn !== s.humanColor;
    if (!aiTurn) {
      if (pendingFor !== -1) {
        thinker.cancel();
        pendingFor = -1;
        if (s.aiThinking) s.setAiThinking(false);
      }
      return;
    }
    if (pendingFor === s.revision) return;
    pendingFor = s.revision;
    const rev = s.revision;
    const fen = s.fen;
    s.setAiThinking(true);
    void (async () => {
      try {
        const r = await thinker.think(fen, AI_LEVELS[s.aiLevel]);
        await opts.gate?.();
        const now = store.getState();
        if (now.revision !== rev || now.fen !== fen) return; // position changed meanwhile
        now.setAiThinking(false);
        if (!now.applyAiMove(r.chosen)) now.applyAiMove(r.best);
      } catch (e) {
        if (!(e instanceof Error && e.message === 'cancelled')) opts.onError?.(e);
        const now = store.getState();
        if (now.revision === rev) now.setAiThinking(false);
      } finally {
        if (pendingFor === rev) pendingFor = -1;
      }
    })();
  };

  const unsub = store.subscribe((s, prev) => {
    if (s.revision !== prev.revision || s.mode !== prev.mode) check();
  });
  check();
  return () => {
    unsub();
    thinker.cancel();
  };
}
