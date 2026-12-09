import { describe, expect, it } from 'vitest';
import type { ThinkResult } from './ai';
import { attachAiDriver, type Thinker } from './aiDriver';
import { GameController, START_FEN } from './GameController';
import { createGameStore, type CommitEvent } from './gameStore';
import { memoryStorage, readSave } from './persistence';
import type { MoveInput } from './types';

const mv = (from: string, to: string) => ({ from, to }) as MoveInput;

function local() {
  let t = 1_000;
  const storage = memoryStorage();
  const store = createGameStore({ storage, now: () => t });
  store.getState().newGame({ mode: 'local' });
  const events: CommitEvent[] = [];
  store.getState().subscribeCommits((e) => events.push(e));
  return { store, storage, events, tick: (ms: number) => (t += ms), now: () => t };
}

describe('gameStore: local pass-and-play', () => {
  it('commits legal moves and emits a commit event per move', () => {
    const { store, events } = local();
    const s = store.getState();
    expect(s.tryMove(mv('e2', 'e4'))?.san).toBe('e4');
    expect(s.tryMove(mv('e2', 'e4'))).toBeNull(); // illegal now
    expect(store.getState().tryMove(mv('e7', 'e5'))?.san).toBe('e5');
    expect(store.getState().history.map((h) => h.san)).toEqual(['e4', 'e5']);
    expect(events.map((e) => e.kind)).toEqual(['move', 'move']);
  });

  it('tracks captured pieces and pieces remaining', () => {
    const { store } = local();
    for (const [f, t] of [['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5']]) store.getState().tryMove(mv(f!, t!));
    expect(store.getState().captured.b).toEqual(['p']);
    expect(store.getState().pieceCount).toEqual({ w: 16, b: 15 });
  });

  it('sets the result on checkmate and refuses further moves', () => {
    const { store } = local();
    for (const [f, t] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) store.getState().tryMove(mv(f!, t!));
    expect(store.getState().result).toEqual({ kind: 'checkmate', winner: 'b' });
    expect(store.getState().isHumanTurn()).toBe(false);
    expect(store.getState().tryMove(mv('a2', 'a3'))).toBeNull();
  });

  it('undo in local mode takes back one ply and emits a sync', () => {
    const { store, events } = local();
    store.getState().tryMove(mv('e2', 'e4'));
    store.getState().tryMove(mv('e7', 'e5'));
    expect(store.getState().undo()).toBe(true);
    expect(store.getState().history).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ kind: 'sync', reason: 'undo' });
  });

  it('resignation and draw by agreement end the game', () => {
    const a = local();
    a.store.getState().resign('w');
    expect(a.store.getState().result).toEqual({ kind: 'resignation', winner: 'b' });
    const b = local();
    b.store.getState().agreeDraw();
    expect(b.store.getState().result).toEqual({ kind: 'draw', reason: 'agreement' });
  });

  it('stalemate is a draw result', () => {
    const { store } = local();
    expect(store.getState().load('7k/8/5Q2/6K1/8/8/8/8 w - - 0 1')).toBe(true);
    store.getState().tryMove(mv('f6', 'f7'));
    expect(store.getState().result).toEqual({ kind: 'draw', reason: 'stalemate' });
  });
});

describe('gameStore: untimed elapsed clock', () => {
  it('accumulates thinking time per side and pauses at game end', () => {
    const { store, tick } = local();
    tick(3_000);
    store.getState().tryMove(mv('f2', 'f3'));
    tick(5_000);
    expect(store.getState().clockNow()).toEqual({ w: 3_000, b: 5_000 });
    store.getState().tryMove(mv('e7', 'e5'));
    tick(1_000);
    store.getState().tryMove(mv('g2', 'g4'));
    tick(2_000);
    store.getState().tryMove(mv('d8', 'h4')); // mate
    tick(60_000);
    expect(store.getState().clockNow()).toEqual({ w: 4_000, b: 7_000 });
  });

  it('new game resets the clock', () => {
    const { store, tick } = local();
    tick(10_000);
    store.getState().newGame();
    expect(store.getState().clockNow()).toEqual({ w: 0, b: 0 });
  });
});

describe('gameStore: autosave', () => {
  it('saves after every move and continues a saved game', () => {
    const { store, storage } = local();
    store.getState().tryMove(mv('e2', 'e4'));
    store.getState().tryMove(mv('c7', 'c5'));
    const saved = readSave(storage)!;
    expect(saved.game.fen).toBe(store.getState().fen);
    expect(saved.mode).toBe('local');

    expect(store.getState().hasSaved()).toBe(false); // already on screen
    const restored = createGameStore({ storage });
    expect(restored.getState().hasSaved()).toBe(true);
    expect(restored.getState().continueSaved()).toBe(true);
    expect(restored.getState().fen).toBe(store.getState().fen);
    expect(restored.getState().history.map((h) => h.san)).toEqual(['e4', 'c5']);
    expect(restored.getState().mode).toBe('local');
    // Undo still works after continuing
    expect(restored.getState().undo()).toBe(true);
    expect(restored.getState().history).toHaveLength(1);
  });

  it('clears the save when the game ends', () => {
    const { store, storage } = local();
    store.getState().tryMove(mv('e2', 'e4'));
    expect(readSave(storage)).not.toBeNull();
    store.getState().resign();
    expect(readSave(storage)).toBeNull();
  });

  it('ignores corrupt saves', () => {
    const storage = memoryStorage();
    storage.setItem('wizard-chess:autosave:v1', '{nope');
    expect(createGameStore({ storage }).getState().continueSaved()).toBe(false);
  });
});

describe('gameStore: vs AI', () => {
  it('blocks human moves on the AI turn and accepts AI moves only then', () => {
    const store = createGameStore();
    store.getState().newGame({ mode: 'ai', humanColor: 'w' });
    expect(store.getState().applyAiMove(mv('e2', 'e4'))).toBeNull();
    expect(store.getState().tryMove(mv('e2', 'e4'))).not.toBeNull();
    expect(store.getState().tryMove(mv('e7', 'e5'))).toBeNull();
    expect(store.getState().applyAiMove(mv('e7', 'e5'))).not.toBeNull();
  });

  it('undo takes back both the AI reply and the human move', () => {
    const store = createGameStore();
    store.getState().newGame({ mode: 'ai', humanColor: 'w' });
    store.getState().tryMove(mv('e2', 'e4'));
    store.getState().applyAiMove(mv('e7', 'e5'));
    store.getState().undo();
    expect(store.getState().fen).toBe(START_FEN);
  });

  it('undo before the AI replied takes back just the human move', () => {
    const store = createGameStore();
    store.getState().newGame({ mode: 'ai', humanColor: 'w' });
    store.getState().tryMove(mv('e2', 'e4'));
    store.getState().tryMove(mv('d2', 'd4')); // rejected: AI's turn
    store.getState().undo();
    expect(store.getState().fen).toBe(START_FEN);
  });

  it('undo after being checkmated reopens the game', () => {
    const store = createGameStore();
    store.getState().newGame({ mode: 'ai', humanColor: 'w' });
    store.getState().tryMove(mv('f2', 'f3'));
    store.getState().applyAiMove(mv('e7', 'e5'));
    store.getState().tryMove(mv('g2', 'g4'));
    store.getState().applyAiMove(mv('d8', 'h4'));
    expect(store.getState().result?.kind).toBe('checkmate');
    store.getState().undo();
    expect(store.getState().result).toBeNull();
    expect(store.getState().isHumanTurn()).toBe(true);
    expect(store.getState().history).toHaveLength(2);
  });
});

describe('AI driver', () => {
  /** A fake engine that plays the first legal move after a microtask. */
  function firstLegal(): Thinker & { calls: number; cancels: number } {
    const t = {
      calls: 0,
      cancels: 0,
      async think(fen: string): Promise<ThinkResult> {
        t.calls++;
        await Promise.resolve();
        const m = new GameController(fen).legalMoves()[0]!;
        return { best: m, chosen: m, deliberateMistake: false };
      },
      cancel() {
        t.cancels++;
      },
    };
    return t;
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('replies automatically after the human moves', async () => {
    const store = createGameStore();
    store.getState().newGame({ mode: 'ai', humanColor: 'w' });
    const thinker = firstLegal();
    attachAiDriver(store, thinker);
    store.getState().tryMove(mv('e2', 'e4'));
    expect(store.getState().aiThinking).toBe(true);
    await flush();
    expect(store.getState().history).toHaveLength(2);
    expect(store.getState().aiThinking).toBe(false);
    expect(store.getState().isHumanTurn()).toBe(true);
  });

  it('moves first when the person plays black', async () => {
    const store = createGameStore();
    const thinker = firstLegal();
    attachAiDriver(store, thinker);
    store.getState().newGame({ mode: 'ai', humanColor: 'b' });
    await flush();
    expect(store.getState().history).toHaveLength(1);
    expect(store.getState().history[0]!.color).toBe('w');
  });

  it('waits for the gate (animation) before committing', async () => {
    const store = createGameStore();
    store.getState().newGame({ mode: 'ai', humanColor: 'w' });
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    attachAiDriver(store, firstLegal(), { gate: () => gate });
    store.getState().tryMove(mv('e2', 'e4'));
    await flush();
    expect(store.getState().history).toHaveLength(1);
    open();
    await flush();
    expect(store.getState().history).toHaveLength(2);
  });

  it('a stale answer is discarded when the human undoes meanwhile', async () => {
    const store = createGameStore();
    store.getState().newGame({ mode: 'ai', humanColor: 'w' });
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const thinker = firstLegal();
    attachAiDriver(store, thinker, { gate: () => gate });
    store.getState().tryMove(mv('e2', 'e4'));
    await flush();
    store.getState().undo();
    open();
    await flush();
    expect(store.getState().fen).toBe(START_FEN);
    expect(thinker.cancels).toBeGreaterThan(0);
    expect(store.getState().aiThinking).toBe(false);
  });

  it('stops after the game ends and in local mode', async () => {
    const store = createGameStore();
    store.getState().newGame({ mode: 'local' });
    const thinker = firstLegal();
    attachAiDriver(store, thinker);
    store.getState().tryMove(mv('e2', 'e4'));
    await flush();
    expect(thinker.calls).toBe(0);
  });

  it('plays a whole game against itself to completion without errors', async () => {
    const store = createGameStore();
    store.getState().newGame({ mode: 'ai', humanColor: 'w' });
    const errors: unknown[] = [];
    attachAiDriver(store, firstLegal(), { onError: (e) => errors.push(e) });
    // Human side also plays first legal move until the game ends.
    for (let i = 0; i < 400 && !store.getState().result; i++) {
      const s = store.getState();
      if (s.isHumanTurn()) {
        const m = new GameController(s.fen).legalMoves()[0]!;
        s.tryMove(m);
      }
      await flush();
    }
    expect(errors).toEqual([]);
    expect(store.getState().result).not.toBeNull();
  });
});
