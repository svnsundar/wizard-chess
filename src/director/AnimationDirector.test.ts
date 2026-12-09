import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameController, boardsEqual } from '../engine/GameController';
import { AnimationDirector, type DirectorEvent } from './AnimationDirector';
import { PHASES, phasesFor, type Phase } from './phases';
import { SceneModel } from './SceneModel';

/** Small deterministic PRNG so failures are reproducible. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setup(fen?: string) {
  const game = new GameController(fen);
  const director = new AnimationDirector({ rulesBoard: () => game.board(), rand: () => 0.1 });
  const events: DirectorEvent[] = [];
  director.subscribe((e) => events.push(e));
  const play = (san: string) => {
    const m = game.moveNotation(san);
    if (!m) throw new Error(`illegal ${san}`);
    director.enqueue({ kind: 'move', move: m });
    return m;
  };
  return { game, director, events, play };
}

/** Every phase waits a little, so sequences take real (fake) time. */
function addTimedHandlers(director: AnimationDirector, ms = 100) {
  for (const p of PHASES) director.on(p, (ctx) => ctx.wait(ms));
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('phases', () => {
  it('quiet moves skip the combat phases', () => {
    const g = new GameController();
    const m = g.moveNotation('e4')!;
    expect(phasesFor(m, 'shatter')).toEqual(['select', 'anticipate', 'turn', 'travel', 'claim', 'settle']);
  });

  it('captures run brace → strike → impact → one outcome', () => {
    const g = new GameController();
    g.moveNotation('e4');
    g.moveNotation('d5');
    const m = g.moveNotation('exd5')!;
    expect(phasesFor(m, 'knockback')).toEqual([
      'select', 'anticipate', 'turn', 'travel', 'brace', 'strike', 'impact', 'knockback', 'claim', 'settle',
    ]);
    expect(phasesFor(m, 'shatter')).toContain('shatter');
    expect(phasesFor(m, 'shatter')).not.toContain('knockback');
  });
});

describe('AnimationDirector', () => {
  it('plays a move through its phases in order and lands on the rules board', async () => {
    const { game, director, events, play } = setup();
    addTimedHandlers(director);
    play('e4');
    expect(director.isBusy()).toBe(true);
    await vi.runAllTimersAsync();
    await director.whenIdle();
    const phases = events.filter((e) => e.type === 'phase').map((e) => (e as { phase: Phase }).phase);
    expect(phases).toEqual(['select', 'anticipate', 'turn', 'travel', 'claim', 'settle']);
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
    const end = events.find((e) => e.type === 'sequence-end');
    expect(end && end.type === 'sequence-end' && end.corrections).toEqual([]);
  });

  it('keeps actor identity: the same actor that left e2 arrives on e4', async () => {
    const { director, play } = setup();
    const id = director.model.at('e2')!.id;
    play('e4');
    await vi.runAllTimersAsync();
    expect(director.model.at('e4')!.id).toBe(id);
    expect(director.model.at('e2')).toBeUndefined();
  });

  it('removes the victim during the outcome phase, before the attacker claims', async () => {
    const { director, play } = setup();
    play('e4');
    play('d5');
    await vi.runAllTimersAsync();
    const victim = director.model.at('d5')!.id;
    const seen: Partial<Record<Phase, boolean>> = {};
    for (const p of ['impact', 'shatter', 'knockback', 'claim'] as Phase[]) {
      director.on(p, (ctx) => {
        seen[p] = !!ctx.model.get(victim);
      });
    }
    play('exd5');
    await vi.runAllTimersAsync();
    expect(seen.impact).toBe(true);
    expect(seen.claim).toBe(false);
    expect(director.model.get(victim)).toBeUndefined();
  });

  it('applies speed to wait times', async () => {
    const { director, play } = setup();
    let elapsed = 0;
    director.on('travel', async (ctx) => {
      const t0 = Date.now();
      await ctx.wait(1000);
      elapsed = Date.now() - t0;
    });
    director.setSpeed(2);
    play('e4');
    await vi.runAllTimersAsync();
    expect(elapsed).toBe(500);
    director.setSpeed(10);
    expect(director.speed).toBe(2);
    director.setSpeed(0.1);
    expect(director.speed).toBe(0.5);
  });

  it('skipCurrent finishes the sequence instantly and correctly', async () => {
    const { game, director, play } = setup();
    addTimedHandlers(director, 10_000);
    const instants: boolean[] = [];
    director.on('claim', (ctx) => void instants.push(ctx.instant));
    play('Nf3');
    await vi.advanceTimersByTimeAsync(15_000); // mid-sequence
    expect(director.isBusy()).toBe(true);
    director.skipCurrent();
    await director.whenIdle();
    expect(instants).toEqual([true]);
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
  });

  it('onSkip fires when the sequence is skipped, or at once if it already was', async () => {
    const { director, play } = setup();
    const fired: string[] = [];
    director.on('travel', async (ctx) => {
      ctx.onSkip(() => fired.push('travel'));
      await ctx.wait(60_000);
    });
    director.on('settle', (ctx) => {
      ctx.onSkip(() => fired.push('settle-late'));
    });
    play('e4');
    await vi.advanceTimersByTimeAsync(10);
    expect(fired).toEqual([]);
    director.skipCurrent();
    await director.whenIdle();
    expect(fired).toEqual(['travel', 'settle-late']);
  });

  it('instant mode resolves every phase without waiting', async () => {
    const { game, director, play } = setup();
    addTimedHandlers(director, 60_000);
    director.setInstant(true);
    for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'O-O']) play(m);
    await director.whenIdle(); // no timers advanced at all
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
  });

  it('skipAll flushes a backlog', async () => {
    const { game, director, play } = setup();
    addTimedHandlers(director, 60_000);
    for (const m of ['d4', 'd5', 'c4', 'dxc4', 'e4']) play(m);
    expect(director.pending()).toBe(5);
    director.skipAll();
    await director.whenIdle();
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
  });

  it('survives a handler that throws, and still ends on the right board', async () => {
    const { game, director, events, play } = setup();
    addTimedHandlers(director);
    director.on('travel', () => {
      throw new Error('animation exploded');
    });
    play('e4');
    play('d5');
    play('exd5');
    await vi.runAllTimersAsync();
    await director.whenIdle();
    expect(events.some((e) => e.type === 'handler-error')).toBe(true);
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
  });

  it('handlers that corrupt the model are corrected by reconciliation', async () => {
    const { game, director, events, play } = setup();
    director.on('settle', (ctx) => {
      // A buggy visual layer teleports a random piece and deletes another.
      const a = ctx.model.at('a2');
      if (a) ctx.model.place(a.id, 'a5');
      const h = ctx.model.at('h7');
      if (h) ctx.model.remove(h.id);
    });
    play('e4');
    await vi.runAllTimersAsync();
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
    const end = events.find((e) => e.type === 'sequence-end');
    const kinds = end && end.type === 'sequence-end' ? end.corrections.map((c) => c.kind).sort() : [];
    expect(kinds).toEqual(['snap', 'spawn']);
  });

  it('stages castling with king and rook in one sequence', async () => {
    const { game, director, play } = setup('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1');
    let rookId: string | null = null;
    director.on('claim', (ctx) => void (rookId = ctx.rookId));
    const rook = director.model.at('h1')!.id;
    play('O-O');
    await vi.runAllTimersAsync();
    expect(rookId).toBe(rook);
    expect(director.model.at('f1')!.id).toBe(rook);
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
  });

  it('removes the right pawn for en passant', async () => {
    const { game, director, play } = setup();
    for (const m of ['e4', 'a6', 'e5', 'd5']) play(m);
    await vi.runAllTimersAsync();
    const victim = director.model.at('d5')!.id;
    let seenVictim: string | null = null;
    director.on('impact', (ctx) => void (seenVictim = ctx.victimId));
    play('exd6');
    await vi.runAllTimersAsync();
    expect(seenVictim).toBe(victim);
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
  });

  it('promotion retypes the same actor', async () => {
    const { director, play } = setup('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const id = director.model.at('a7')!.id;
    play('a8=N');
    await vi.runAllTimersAsync();
    expect(director.model.at('a8')).toMatchObject({ id, type: 'n', color: 'w' });
  });

  it('interrupt (undo mid-animation) abandons the backlog and snaps to the given board', async () => {
    const { game, director, play } = setup();
    addTimedHandlers(director, 5_000);
    play('e4');
    play('e5');
    play('Nf3');
    await vi.advanceTimersByTimeAsync(7_000);
    game.undo();
    game.undo();
    director.interrupt(game.board(), 'undo');
    await vi.runAllTimersAsync();
    await director.whenIdle();
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
  });

  it('a late-arriving reconcile uses the board after each move, not the live board', async () => {
    // The AI answers before the human's move finished animating: the first sequence
    // must not teleport the AI's piece early.
    const { director, play } = setup();
    addTimedHandlers(director, 1_000);
    const snapshots: string[] = [];
    director.subscribe((e) => {
      if (e.type === 'sequence-end') snapshots.push(JSON.stringify(e.corrections));
    });
    play('e4');
    play('e5'); // rules engine is now two plies ahead of the scene
    await vi.runAllTimersAsync();
    expect(snapshots).toEqual(['[]', '[]']);
  });
});

describe('director final state always matches the rules engine (randomized)', () => {
  it.each(Array.from({ length: 25 }, (_, i) => i + 1))('random game #%i', async (seed) => {
    const rand = mulberry32(seed);
    const game = new GameController();
    const director = new AnimationDirector({ rulesBoard: () => game.board(), rand });
    for (const p of PHASES) {
      director.on(p, async (ctx) => {
        await ctx.wait(Math.floor(rand() * 400));
        if (rand() < 0.02) throw new Error('flaky animation');
        if (rand() < 0.01 && ctx.moverId) ctx.model.remove(ctx.moverId); // corrupt
      });
    }
    director.setSpeed(0.5 + rand() * 1.5);

    for (let ply = 0; ply < 120 && !game.status().gameOver; ply++) {
      const moves = game.legalMoves();
      const pick = moves[Math.floor(rand() * moves.length)]!;
      const rec = game.move(pick)!;
      director.enqueue({ kind: 'move', move: rec });

      const r = rand();
      if (r < 0.05) director.skipCurrent();
      else if (r < 0.07) director.skipAll();
      else if (r < 0.09) director.setInstant(!director.instant);
      else if (r < 0.12 && game.history().length > 2) {
        game.undo();
        director.interrupt(game.board(), 'undo');
      }
      if (rand() < 0.5) await vi.advanceTimersByTimeAsync(Math.floor(rand() * 3000));
    }
    await vi.runAllTimersAsync();
    await director.whenIdle();
    expect(boardsEqual(director.model.toBoard(), game.board())).toBe(true);
    // No stray actors and no duplicates on a square.
    expect(director.model.all()).toHaveLength(Object.keys(game.board()).length);
  });
});

describe('SceneModel.reconcile', () => {
  it('is a no-op when already in sync', () => {
    const g = new GameController();
    const m = new SceneModel(g.board());
    expect(m.reconcile(g.board())).toEqual([]);
  });

  it('prefers snapping the nearest matching actor over spawning', () => {
    const g = new GameController();
    const m = new SceneModel(g.board());
    const knight = m.at('g1')!.id;
    g.moveNotation('Nf3');
    const c = m.reconcile(g.board());
    expect(c).toEqual([{ kind: 'snap', id: knight, from: 'g1', to: 'f3' }]);
  });

  it('retypes a pawn whose promotion was missed', () => {
    const g = new GameController('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const m = new SceneModel(g.board());
    const pawn = m.at('a7')!.id;
    g.move({ from: 'a7', to: 'a8', promotion: 'q' });
    m.reconcile(g.board());
    expect(m.at('a8')).toMatchObject({ id: pawn, type: 'q' });
  });

  it('rebuilds from an empty scene', () => {
    const g = new GameController();
    const m = new SceneModel();
    expect(m.reconcile(g.board()).every((c) => c.kind === 'spawn')).toBe(true);
    expect(boardsEqual(m.toBoard(), g.board())).toBe(true);
  });
});
