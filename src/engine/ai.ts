import type { MoveInput, PromotionPiece, Square } from './types';

export type AiLevelId = 'apprentice' | 'casual' | 'tactical' | 'master';

export interface AiLevel {
  id: AiLevelId;
  label: string;
  /** Stockfish "Skill Level" 0–20. */
  skill: number;
  /** Search depth limit. */
  depth: number;
  /** Search time limit in ms. */
  movetime: number;
  /** Chance to deliberately pick a weaker candidate (MultiPV) so a child can win. */
  mistakeChance: number;
  /** How many candidate lines to consider when making a mistake. */
  multiPv: number;
  /** Minimum "thinking" time so the AI never answers unnaturally fast. */
  minThinkMs: number;
}

export const AI_LEVELS: Record<AiLevelId, AiLevel> = {
  apprentice: { id: 'apprentice', label: 'Apprentice', skill: 0, depth: 2, movetime: 150, mistakeChance: 0.3, multiPv: 5, minThinkMs: 700 },
  casual: { id: 'casual', label: 'Casual', skill: 5, depth: 5, movetime: 300, mistakeChance: 0.12, multiPv: 3, minThinkMs: 600 },
  tactical: { id: 'tactical', label: 'Tactical', skill: 12, depth: 10, movetime: 700, mistakeChance: 0, multiPv: 1, minThinkMs: 500 },
  master: { id: 'master', label: 'Master', skill: 20, depth: 18, movetime: 1500, mistakeChance: 0, multiPv: 1, minThinkMs: 400 },
};

export const AI_LEVEL_ORDER: AiLevelId[] = ['apprentice', 'casual', 'tactical', 'master'];

/** Anything that speaks UCI line by line: a Web Worker in the browser, the npm engine in Node. */
export interface UciTransport {
  send(command: string): void;
  onLine(listener: (line: string) => void): void;
  terminate(): void;
}

export function parseUciMove(uci: string): MoveInput | null {
  const m = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
  if (!m) return null;
  return {
    from: m[1] as Square,
    to: m[2] as Square,
    ...(m[3] ? { promotion: m[3] as PromotionPiece } : {}),
  };
}

export interface InfoLine {
  multipv: number;
  depth: number;
  move: string;
  /** Centipawns from the side to move, or ±(100000 - plies) for mate scores. */
  score: number;
}

export function parseInfo(line: string): InfoLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const num = (key: string) => {
    const m = new RegExp(`\\b${key} (-?\\d+)`).exec(line);
    return m ? Number(m[1]) : null;
  };
  const pv = / pv (\S+)/.exec(line)?.[1];
  const depth = num('depth');
  if (!pv || depth === null) return null;
  const cp = num('score cp');
  const mate = num('score mate');
  const score = mate !== null ? Math.sign(mate) * (100000 - Math.abs(mate)) : (cp ?? 0);
  return { multipv: num('multipv') ?? 1, depth, move: pv, score };
}

export interface ThinkResult {
  best: MoveInput;
  /** The move actually chosen (differs from `best` when the AI blundered on purpose). */
  chosen: MoveInput;
  deliberateMistake: boolean;
}

/**
 * Talks UCI to Stockfish. Requests are serialized; a new request cancels the previous
 * one. Never blocks the UI: Stockfish lives in a Web Worker.
 */
export class StockfishClient {
  private ready: Promise<void>;
  private listener: ((line: string) => void) | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private generation = 0;
  private rand: () => number;
  private delay: (ms: number) => Promise<void>;

  constructor(
    private transport: UciTransport,
    opts: { rand?: () => number; delay?: (ms: number) => Promise<void> } = {},
  ) {
    this.rand = opts.rand ?? Math.random;
    this.delay = opts.delay ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    transport.onLine((line) => this.listener?.(line));
    this.ready = this.handshake();
  }

  private waitFor(predicate: (line: string) => boolean, onOther?: (line: string) => void): Promise<string> {
    return new Promise((resolve) => {
      this.listener = (line) => {
        if (predicate(line)) {
          this.listener = null;
          resolve(line);
        } else onOther?.(line);
      };
    });
  }

  private async handshake(): Promise<void> {
    const uciok = this.waitFor((l) => l === 'uciok');
    this.transport.send('uci');
    await uciok;
    await this.isReady();
  }

  private async isReady(): Promise<void> {
    const ok = this.waitFor((l) => l === 'readyok');
    this.transport.send('isready');
    await ok;
  }

  /** Ask for a move in `fen` at `level`. Rejects with 'cancelled' if superseded. */
  think(fen: string, level: AiLevel): Promise<ThinkResult> {
    const gen = ++this.generation;
    const job = this.chain.then(async () => {
      await this.ready;
      if (gen !== this.generation) throw new Error('cancelled');
      const started = Date.now();
      const multiPv = Math.max(1, level.multiPv);
      this.transport.send(`setoption name Skill Level value ${level.skill}`);
      this.transport.send(`setoption name MultiPV value ${multiPv}`);
      this.transport.send('ucinewgame');
      await this.isReady();
      if (gen !== this.generation) throw new Error('cancelled');

      const lines = new Map<number, InfoLine>();
      const done = this.waitFor(
        (l) => l.startsWith('bestmove'),
        (l) => {
          const info = parseInfo(l);
          if (info) lines.set(info.multipv, info);
        },
      );
      this.transport.send(`position fen ${fen}`);
      this.transport.send(`go depth ${level.depth} movetime ${level.movetime}`);
      const bestLine = await done;
      const bestUci = bestLine.split(' ')[1] ?? '';
      const best = parseUciMove(bestUci);
      if (!best) throw new Error(`no legal move (${bestLine})`);

      let chosen = best;
      let deliberateMistake = false;
      if (level.mistakeChance > 0 && this.rand() < level.mistakeChance) {
        const alts = [...lines.values()]
          .filter((l) => l.move !== bestUci && l.score > -50000) // never walk into a forced mate
          .map((l) => parseUciMove(l.move))
          .filter((m): m is MoveInput => m !== null);
        if (alts.length > 0) {
          chosen = alts[Math.floor(this.rand() * alts.length)]!;
          deliberateMistake = true;
        }
      }

      const elapsed = Date.now() - started;
      if (elapsed < level.minThinkMs) await this.delay(level.minThinkMs - elapsed);
      if (gen !== this.generation) throw new Error('cancelled');
      return { best, chosen, deliberateMistake };
    });
    this.chain = job.catch(() => undefined);
    return job;
  }

  /** Best move only, at full strength (used for hints). */
  async hint(fen: string, depth = 12): Promise<MoveInput> {
    const r = await this.think(fen, { ...AI_LEVELS.master, depth, movetime: 800, minThinkMs: 0 });
    return r.best;
  }

  /** Cancel whatever is pending (e.g. on undo or new game). */
  cancel(): void {
    this.generation++;
    this.transport.send('stop');
  }

  terminate(): void {
    this.cancel();
    this.transport.terminate();
  }
}

/** Browser transport: the Stockfish build in /public/stockfish runs as a Web Worker. */
export function createWorkerTransport(url = `${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`): UciTransport {
  const worker = new Worker(url);
  return {
    send: (c) => worker.postMessage(c),
    onLine: (fn) => {
      worker.onmessage = (e: MessageEvent) => {
        const data = typeof e.data === 'string' ? e.data : String(e.data ?? '');
        for (const line of data.split('\n')) if (line) fn(line.trim());
      };
    },
    terminate: () => worker.terminate(),
  };
}
