import { createStore, type StoreApi } from 'zustand/vanilla';
import { AI_LEVELS, type AiLevelId } from './ai';
import { GameController } from './GameController';
import { clearSave, readSave, writeSave, type KeyValueStorage, type SavedSession } from './persistence';
import {
  opposite,
  type BoardMap,
  type Color,
  type GameResult,
  type GameStatus,
  type MoveInput,
  type MoveRecord,
  type PieceType,
  type PromotionPiece,
  type Square,
} from './types';

const uciToInput = (uci: string): MoveInput => ({
  from: uci.slice(0, 2) as Square,
  to: uci.slice(2, 4) as Square,
  ...(uci.length > 4 ? { promotion: uci[4] as PromotionPiece } : {}),
});

/** Against the computer, pass and play on one screen, or one side each on two devices. */
export type GameMode = 'ai' | 'local' | 'online';

/** What the rules layer tells the animation layer after committing a change. */
export type CommitEvent =
  | { kind: 'move'; move: MoveRecord }
  | { kind: 'sync'; board: BoardMap; reason: 'undo' | 'load' | 'new-game' };

export interface ClockState {
  /** Accumulated thinking time per side, ms (an untimed, elapsed clock). */
  w: number;
  b: number;
  /** When the side to move started thinking; null while paused / game over. */
  turnStartedAt: number | null;
}

export interface GameState {
  fen: string;
  history: readonly MoveRecord[];
  status: GameStatus;
  result: GameResult | null;
  mode: GameMode;
  /** Against the computer or on two devices, the side the person at this screen plays. */
  humanColor: Color;
  aiLevel: AiLevelId;
  aiThinking: boolean;
  captured: Record<Color, PieceType[]>;
  pieceCount: Record<Color, number>;
  clock: ClockState;
  /** Bumped on every commit so subscribers can cheaply detect change. */
  revision: number;
}

export interface GameActions {
  newGame(opts?: Partial<Pick<GameState, 'mode' | 'humanColor' | 'aiLevel'>>): void;
  /** Human move. Rejected when illegal, game over, or it's the AI's turn. */
  tryMove(input: MoveInput): MoveRecord | null;
  /**
   * Two devices: bring the board in line with the server's move list (UCI) and result.
   * New moves at the end play out as moves (with `animate`); anything else reloads the
   * position. Moves this device made that the server hasn't confirmed yet are kept,
   * unless `force` says the server refused them.
   */
  syncOnline(moves: readonly string[], result: GameResult | null, opts?: { animate?: boolean; force?: boolean }): SyncOutcome;
  /** Move from the AI driver. Only accepted on the AI's turn. */
  applyAiMove(input: MoveInput): MoveRecord | null;
  /** Vs AI: takes back to the person's previous turn. Local: one ply. */
  undo(): boolean;
  resign(color?: Color): void;
  agreeDraw(): void;
  setMode(mode: GameMode): void;
  setAiLevel(level: AiLevelId): void;
  setAiThinking(on: boolean): void;
  /** Restore the autosaved session, if any. */
  continueSaved(): boolean;
  hasSaved(): boolean;
  /** Load an arbitrary FEN or PGN (debug / tools). */
  load(text: string): boolean;
  legalTargets(square: MoveInput['from']): MoveInput['to'][];
  needsPromotion(from: MoveInput['from'], to: MoveInput['to']): boolean;
  isHumanTurn(): boolean;
  board(): BoardMap;
  pgn(): string;
  /** Live clock reading including the current turn's running time. */
  clockNow(now?: number): { w: number; b: number };
  subscribeCommits(fn: (e: CommitEvent) => void): () => void;
}

export type SyncOutcome = 'same' | 'appended' | 'ahead' | 'reloaded';

/**
 * How a local move list relates to the server's: identical, behind (the server has
 * further moves), ahead (this device has moves the server hasn't confirmed yet), or
 * different.
 */
export function compareMoves(local: readonly string[], server: readonly string[]): 'same' | 'behind' | 'ahead' | 'diverged' {
  const n = Math.min(local.length, server.length);
  for (let i = 0; i < n; i++) if (local[i] !== server[i]) return 'diverged';
  if (local.length === server.length) return 'same';
  return local.length < server.length ? 'behind' : 'ahead';
}

export type GameStore = StoreApi<GameState & GameActions>;

export interface GameStoreOptions {
  storage?: KeyValueStorage | null;
  now?: () => number;
  controller?: GameController;
}

export function createGameStore(opts: GameStoreOptions = {}): GameStore {
  const game = opts.controller ?? new GameController();
  const storage = opts.storage ?? null;
  const now = opts.now ?? (() => Date.now());
  const commitListeners = new Set<(e: CommitEvent) => void>();

  const snapshot = () => ({
    fen: game.fen(),
    history: [...game.history()],
    status: game.status(),
    captured: game.captured(),
    pieceCount: game.pieceCount(),
  });

  const resultFromStatus = (s: GameStatus): GameResult | null => {
    if (s.checkmate && s.winner) return { kind: 'checkmate', winner: s.winner };
    if (s.draw && s.drawReason) return { kind: 'draw', reason: s.drawReason };
    return null;
  };

  return createStore<GameState & GameActions>()((set, get) => {
    const emit = (e: CommitEvent) => {
      for (const fn of commitListeners) fn(e);
    };

    const persist = () => {
      const s = get();
      // a game on two devices lives on the server; leave any saved game here alone
      if (s.mode === 'online') return;
      if (s.result) {
        clearSave(storage); // finished games aren't offered for "Continue"
        return;
      }
      const clock = s.clockNow();
      const session: SavedSession = {
        game: game.save(),
        mode: s.mode as SavedSession['mode'],
        humanColor: s.humanColor,
        aiLevel: s.aiLevel,
        clock,
      };
      writeSave(storage, session);
    };

    /** Stop the running side's clock and bank its time. */
    const bankClock = (clock: ClockState, mover: Color, t: number): ClockState => {
      if (clock.turnStartedAt === null) return clock;
      return { ...clock, [mover]: clock[mover] + Math.max(0, t - clock.turnStartedAt), turnStartedAt: null };
    };

    const commitMove = (input: MoveInput): MoveRecord | null => {
      if (get().result) return null;
      const rec = game.move(input);
      if (!rec) return null;
      const t = now();
      const snap = snapshot();
      const result = resultFromStatus(snap.status);
      const clock = bankClock(get().clock, rec.color, t);
      set((s) => ({
        ...snap,
        result,
        clock: { ...clock, turnStartedAt: result ? null : t },
        revision: s.revision + 1,
      }));
      emit({ kind: 'move', move: rec });
      persist();
      return rec;
    };

    const resetTo = (reason: 'new-game' | 'load' | 'undo') => {
      const snap = snapshot();
      set((s) => ({ ...snap, result: resultFromStatus(snap.status), revision: s.revision + 1 }));
      emit({ kind: 'sync', board: game.board(), reason });
    };

    return {
      ...snapshot(),
      result: null,
      mode: 'ai',
      humanColor: 'w',
      aiLevel: 'apprentice',
      aiThinking: false,
      clock: { w: 0, b: 0, turnStartedAt: now() },
      revision: 0,

      newGame(o = {}) {
        game.reset();
        set((s) => ({
          mode: o.mode ?? s.mode,
          humanColor: o.humanColor ?? s.humanColor,
          aiLevel: o.aiLevel ?? s.aiLevel,
          aiThinking: false,
          clock: { w: 0, b: 0, turnStartedAt: now() },
        }));
        resetTo('new-game');
        persist();
      },

      tryMove(input) {
        if (!get().isHumanTurn()) return null;
        return commitMove(input);
      },

      syncOnline(moves, result, o = {}) {
        const local = game.history().map((h) => h.lan);
        let rel = compareMoves(local, moves);
        if ((rel === 'ahead' && o.force) || (rel === 'behind' && o.animate === false)) rel = 'diverged';
        let outcome: SyncOutcome = rel === 'same' ? 'same' : rel === 'ahead' ? 'ahead' : 'appended';
        if (rel === 'behind') {
          for (const uci of moves.slice(local.length)) {
            if (!commitMove(uciToInput(uci))) {
              outcome = 'reloaded';
              break;
            }
          }
        }
        if (rel === 'diverged' || outcome === 'reloaded') {
          game.reset();
          for (const uci of moves) if (!game.move(uciToInput(uci))) break;
          set({ clock: { ...get().clock, turnStartedAt: now() } });
          resetTo('load');
          outcome = 'reloaded';
        }
        if (rel !== 'ahead' && JSON.stringify(result) !== JSON.stringify(get().result)) {
          const s = get();
          set((st) => ({
            result,
            clock: result ? bankClock(s.clock, game.turn(), now()) : { ...s.clock, turnStartedAt: s.clock.turnStartedAt ?? now() },
            revision: st.revision + 1,
          }));
        }
        return outcome;
      },

      applyAiMove(input) {
        const s = get();
        if (s.mode !== 'ai' || game.turn() === s.humanColor) return null;
        return commitMove(input);
      },

      undo() {
        const s = get();
        if (game.history().length === 0 || s.mode === 'online') return false;
        if (s.mode === 'ai') {
          // Take back until it's the person's turn again, with at least one of their
          // moves undone (handles "AI hasn't replied yet" and "AI already replied").
          let undidHuman = false;
          while (game.history().length > 0) {
            const r = game.undo();
            if (r?.color === s.humanColor) undidHuman = true;
            if (undidHuman && game.turn() === s.humanColor) break;
          }
          // If the AI moved first (person plays black) we may land on the AI's turn
          // at the very start; that's fine, the driver will move again.
        } else {
          game.undo();
        }
        const t = now();
        set({ aiThinking: false, clock: { ...s.clock, turnStartedAt: t } });
        resetTo('undo');
        persist();
        return true;
      },

      resign(color) {
        const s = get();
        if (s.result) return;
        const loser = color ?? (s.mode === 'local' ? game.turn() : s.humanColor);
        const clock = bankClock(s.clock, game.turn(), now());
        set((st) => ({
          result: { kind: 'resignation', winner: opposite(loser) },
          clock,
          aiThinking: false,
          revision: st.revision + 1,
        }));
        clearSave(storage);
      },

      agreeDraw() {
        const s = get();
        if (s.result) return;
        set((st) => ({
          result: { kind: 'draw', reason: 'agreement' },
          clock: bankClock(s.clock, game.turn(), now()),
          aiThinking: false,
          revision: st.revision + 1,
        }));
        clearSave(storage);
      },

      setMode(mode) {
        set((s) => ({ mode, revision: s.revision + 1 }));
        persist();
      },

      setAiLevel(aiLevel) {
        if (!(aiLevel in AI_LEVELS)) return;
        set((s) => ({ aiLevel, revision: s.revision + 1 }));
        persist();
      },

      setAiThinking(aiThinking) {
        set({ aiThinking });
      },

      hasSaved() {
        // Only worth offering when the save differs from what is already on the board.
        const saved = readSave(storage);
        return saved !== null && saved.game.fen !== game.fen();
      },

      continueSaved() {
        const saved = readSave(storage);
        if (!saved || !game.restore(saved.game)) return false;
        set({
          mode: saved.mode,
          humanColor: saved.humanColor,
          aiLevel: saved.aiLevel,
          aiThinking: false,
          clock: { w: saved.clock.w, b: saved.clock.b, turnStartedAt: now() },
        });
        resetTo('load');
        return true;
      },

      load(text) {
        const ok = text.includes('[') || /\d+\.\s*\S/.test(text) ? game.loadPgn(text) : game.loadFen(text.trim());
        if (!ok) return false;
        set({ aiThinking: false, clock: { w: 0, b: 0, turnStartedAt: now() } });
        resetTo('load');
        persist();
        return true;
      },

      legalTargets: (sq) => game.legalTargets(sq),
      needsPromotion: (from, to) => game.needsPromotion(from, to),
      isHumanTurn() {
        const s = get();
        if (s.result) return false;
        return s.mode === 'local' || game.turn() === s.humanColor;

      },
      board: () => game.board(),
      pgn: () => game.pgn(),

      clockNow(t = now()) {
        const c = get().clock;
        const running = c.turnStartedAt === null ? 0 : Math.max(0, t - c.turnStartedAt);
        const side = game.turn();
        return { w: c.w + (side === 'w' ? running : 0), b: c.b + (side === 'b' ? running : 0) };
      },

      subscribeCommits(fn) {
        commitListeners.add(fn);
        return () => commitListeners.delete(fn);
      },
    };
  });
}
