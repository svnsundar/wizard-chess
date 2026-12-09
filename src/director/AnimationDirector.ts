import { boardFromFen } from '../engine/GameController';
import type { BoardMap, MoveRecord } from '../engine/types';
import type { Ending } from '../engine/ending';
import { captureOutcome, endingPhasesFor, phasesFor, type CaptureOutcome, type EndingPhase, type Phase } from './phases';
import { SceneModel, type Correction } from './SceneModel';

export type DirectorCommand =
  | { kind: 'move'; move: MoveRecord }
  /** Snap the scene to a known board (undo, load, new game). */
  | { kind: 'sync'; board: BoardMap; reason: 'undo' | 'load' | 'new-game' | 'other' }
  /** The game is over: play its ending. Purely visual; the board does not change. */
  | { kind: 'ending'; ending: Ending };

/** What every phase handler gets: timing, skipping and the scene model. */
export interface SequenceContext {
  readonly model: SceneModel;
  /** Actor id of the moving piece (stable across the whole sequence). */
  readonly moverId: string | null;
  /** Actor id of the captured piece, if any. */
  readonly victimId: string | null;
  /** Actor id of the castling rook, if any. */
  readonly rookId: string | null;
  /** When true the handler must apply its end state immediately and not wait. */
  readonly instant: boolean;
  /** Current animation speed multiplier (0.5–2). */
  readonly speed: number;
  /** Wait `ms` of animation time (scaled by speed). Resolves at once when skipped. */
  wait(ms: number): Promise<void>;
  /** True once this sequence has been told to finish instantly. */
  isSkipped(): boolean;
  /**
   * Run `fn` the moment this sequence is skipped (immediately if it already was), e.g. to
   * jump a GSAP timeline to its end. Returns an unregister function.
   */
  onSkip(fn: () => void): () => void;
}

export interface PhaseContext extends SequenceContext {
  readonly phase: Phase;
  readonly move: MoveRecord;
  readonly outcome: CaptureOutcome | null;
}

export interface EndingContext extends SequenceContext {
  readonly phase: EndingPhase;
  readonly ending: Ending;
}

export type EndingHandler = (ctx: EndingContext) => void | Promise<void>;

/** Visual work for a phase. Purely cosmetic: the director owns all logical state changes. */
export type PhaseHandler = (ctx: PhaseContext) => void | Promise<void>;

export type DirectorEvent =
  | { type: 'sequence-start'; command: DirectorCommand }
  | { type: 'phase'; phase: Phase; move: MoveRecord }
  | { type: 'ending-phase'; phase: EndingPhase; ending: Ending }
  | { type: 'sequence-end'; command: DirectorCommand; corrections: Correction[] }
  | { type: 'handler-error'; phase: Phase | EndingPhase; error: unknown }
  /** The scene model changed (a capture resolved, a piece claimed its square, a reconcile). */
  | { type: 'model' }
  | { type: 'idle' };

export interface DirectorOptions {
  /** Live board from the rules engine; reconciled against when the queue drains. */
  rulesBoard: () => BoardMap;
  initialBoard?: BoardMap;
  rand?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

interface Running {
  command: DirectorCommand;
  skipped: boolean;
  wakers: Set<() => void>;
  skipHandlers: Set<() => void>;
}

/**
 * Plays rules-engine moves as cinematic sequences, one at a time, through explicit
 * phases. The rules engine has already committed every move it receives, so nothing
 * that happens here (skips, errors, interruptions) can affect the game itself, and
 * the scene is always reconciled back to the rules board afterwards.
 */
export class AnimationDirector {
  readonly model: SceneModel;
  private queue: DirectorCommand[] = [];
  private running: Running | null = null;
  private handlers = new Map<Phase, PhaseHandler[]>();
  private endingHandlers = new Map<EndingPhase, EndingHandler[]>();
  private listeners = new Set<(e: DirectorEvent) => void>();
  private idleWaiters: (() => void)[] = [];
  private skipQueued = false;
  private _speed = 1;
  private _instant = false;
  private opts: Required<Omit<DirectorOptions, 'initialBoard'>>;

  constructor(options: DirectorOptions) {
    this.opts = {
      rulesBoard: options.rulesBoard,
      rand: options.rand ?? Math.random,
      setTimeout: options.setTimeout ?? ((fn, ms) => globalThis.setTimeout(fn, ms)),
      clearTimeout:
        options.clearTimeout ?? ((h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>)),
    };
    this.model = new SceneModel(options.initialBoard ?? options.rulesBoard());
  }

  // ------------------------------------------------------------- configuration

  get speed(): number {
    return this._speed;
  }
  setSpeed(speed: number): void {
    this._speed = Math.min(2, Math.max(0.5, speed));
  }

  get instant(): boolean {
    return this._instant;
  }
  setInstant(on: boolean): void {
    this._instant = on;
    if (on) this.skipCurrent();
  }

  /** Register visual work for a phase. Returns an unregister function. */
  on(phase: Phase, handler: PhaseHandler): () => void {
    const list = this.handlers.get(phase) ?? [];
    list.push(handler);
    this.handlers.set(phase, list);
    return () => {
      const l = this.handlers.get(phase);
      if (l) l.splice(l.indexOf(handler) >>> 0, 1);
    };
  }

  /** Register visual work for a phase of a game's ending. Returns an unregister function. */
  onEnding(phase: EndingPhase, handler: EndingHandler): () => void {
    const list = this.endingHandlers.get(phase) ?? [];
    list.push(handler);
    this.endingHandlers.set(phase, list);
    return () => {
      const l = this.endingHandlers.get(phase);
      if (l) l.splice(l.indexOf(handler) >>> 0, 1);
    };
  }

  subscribe(listener: (e: DirectorEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ------------------------------------------------------------------ control

  enqueue(command: DirectorCommand): void {
    this.queue.push(command);
    if (!this.running) void this.pump();
  }

  /** Finish the current sequence instantly (click / Space). */
  skipCurrent(): void {
    const r = this.running;
    if (!r || r.skipped) return;
    r.skipped = true;
    for (const fn of [...r.skipHandlers]) {
      try {
        fn();
      } catch {
        // a broken skip handler must not stop the others
      }
    }
    r.skipHandlers.clear();
    for (const wake of r.wakers) wake();
    r.wakers.clear();
  }

  /** Finish everything queued instantly. */
  skipAll(): void {
    this.skipQueued = true;
    this.skipCurrent();
  }

  /** Abandon queued work and snap straight to `board` (used by undo / load / new game). */
  interrupt(board: BoardMap, reason: Extract<DirectorCommand, { kind: 'sync' }>['reason']): void {
    this.queue = [];
    this.skipCurrent();
    this.enqueue({ kind: 'sync', board, reason });
  }

  isBusy(): boolean {
    return this.running !== null || this.queue.length > 0;
  }

  pending(): number {
    return this.queue.length + (this.running ? 1 : 0);
  }

  /** Resolves when the queue is empty and the scene has been reconciled. */
  whenIdle(): Promise<void> {
    if (!this.isBusy()) return Promise.resolve();
    return new Promise((res) => this.idleWaiters.push(res));
  }

  // ---------------------------------------------------------------- internals

  private emit(e: DirectorEvent): void {
    for (const l of this.listeners) {
      try {
        l(e);
      } catch {
        // listeners are observers; they never break the director
      }
    }
  }

  private async pump(): Promise<void> {
    while (this.queue.length > 0) {
      const command = this.queue.shift()!;
      const running: Running = {
        command,
        skipped: this._instant || this.skipQueued,
        wakers: new Set(),
        skipHandlers: new Set(),
      };
      this.running = running;
      this.emit({ type: 'sequence-start', command });

      let target: BoardMap;
      if (command.kind === 'move') {
        await this.playMove(command.move, running);
        target = boardFromFen(command.move.fenAfter);
      } else if (command.kind === 'ending') {
        await this.playEnding(command.ending, running);
        target = this.opts.rulesBoard();
      } else {
        target = command.board;
      }

      const corrections = this.model.reconcile(target);
      this.running = null;
      if (corrections.length > 0 || command.kind === 'sync') this.emit({ type: 'model' });
      this.emit({ type: 'sequence-end', command, corrections });
    }
    this.skipQueued = false;
    // Final safety net: whatever happened, end on exactly the rules engine's board.
    if (this.model.reconcile(this.opts.rulesBoard()).length > 0) this.emit({ type: 'model' });
    this.emit({ type: 'idle' });
    const waiters = this.idleWaiters;
    this.idleWaiters = [];
    for (const w of waiters) w();
  }

  private async playMove(move: MoveRecord, running: Running): Promise<void> {
    const outcome = move.capturedSquare ? captureOutcome(move, this.opts.rand) : null;
    const phases = phasesFor(move, outcome ?? 'shatter');
    const moverId = this.model.at(move.from)?.id ?? null;
    const victimId = move.capturedSquare ? (this.model.at(move.capturedSquare)?.id ?? null) : null;
    const rookId = move.rookMove ? (this.model.at(move.rookMove.from)?.id ?? null) : null;

    for (const phase of phases) {
      const ctx: PhaseContext = { ...this.baseContext(running), phase, move, outcome, moverId, victimId, rookId };
      this.emit({ type: 'phase', phase, move });
      for (const h of this.handlers.get(phase) ?? []) {
        try {
          await h(ctx);
        } catch (error) {
          this.emit({ type: 'handler-error', phase, error });
          // A broken animation must never leave the board wrong: finish instantly.
          this.skipCurrent();
        }
      }
      if (this.applyLogical(phase, move, moverId, victimId, rookId)) this.emit({ type: 'model' });
    }
  }

  private async playEnding(ending: Ending, running: Running): Promise<void> {
    for (const phase of endingPhasesFor(ending.result.kind)) {
      const ctx: EndingContext = { ...this.baseContext(running), phase, ending, moverId: null, victimId: null, rookId: null };
      this.emit({ type: 'ending-phase', phase, ending });
      for (const h of this.endingHandlers.get(phase) ?? []) {
        try {
          await h(ctx);
        } catch (error) {
          this.emit({ type: 'handler-error', phase, error });
          this.skipCurrent();
        }
      }
    }
  }

  private baseContext(running: Running): Omit<SequenceContext, 'moverId' | 'victimId' | 'rookId'> {
    return {
      model: this.model,
      instant: running.skipped,
      speed: this._speed,
      wait: (ms) => this.wait(ms, running),
      isSkipped: () => running.skipped,
      onSkip: (fn) => {
        if (running.skipped) {
          fn();
          return () => {};
        }
        running.skipHandlers.add(fn);
        return () => running.skipHandlers.delete(fn);
      },
    };
  }

  /** The only place a move changes the scene model. */
  private applyLogical(
    phase: Phase,
    move: MoveRecord,
    moverId: string | null,
    victimId: string | null,
    rookId: string | null,
  ): boolean {
    if ((phase === 'shatter' || phase === 'knockback') && victimId) {
      this.model.remove(victimId);
      return true;
    }
    if (phase === 'claim') {
      if (moverId) this.model.place(moverId, move.to);
      if (rookId && move.rookMove) this.model.place(rookId, move.rookMove.to);
      return true;
    }
    if (phase === 'promote' && moverId && move.promotion) {
      // the pawn has cracked open: it re-forms as the chosen piece
      this.model.retype(moverId, move.promotion);
      return true;
    }
    return false;
  }

  private wait(ms: number, running: Running): Promise<void> {
    if (running.skipped || ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      let handle: unknown;
      const wake = () => {
        this.opts.clearTimeout(handle);
        running.wakers.delete(wake);
        resolve();
      };
      running.wakers.add(wake);
      handle = this.opts.setTimeout(wake, ms / this._speed);
    });
  }
}
