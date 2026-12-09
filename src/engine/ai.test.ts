import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { AI_LEVELS, StockfishClient, parseInfo, parseUciMove, type UciTransport } from './ai';
import { GameController } from './GameController';

describe('UCI parsing', () => {
  it('parses UCI moves including promotion', () => {
    expect(parseUciMove('e2e4')).toEqual({ from: 'e2', to: 'e4' });
    expect(parseUciMove('a7a8n')).toEqual({ from: 'a7', to: 'a8', promotion: 'n' });
    expect(parseUciMove('(none)')).toBeNull();
  });

  it('parses info lines with cp and mate scores', () => {
    expect(parseInfo('info depth 10 seldepth 12 multipv 2 score cp -35 nodes 1 pv e7e5 g1f3')).toEqual({
      multipv: 2, depth: 10, move: 'e7e5', score: -35,
    });
    expect(parseInfo('info depth 5 score mate 2 pv d8h4')?.score).toBe(99998);
    expect(parseInfo('info depth 5 score mate -3 pv a2a3')?.score).toBe(-99997);
    expect(parseInfo('info string NNUE loaded')).toBeNull();
  });
});

/** A scripted fake engine: replies to UCI commands with canned output. */
function fakeEngine(script: (cmd: string, reply: (l: string) => void) => void): UciTransport & { sent: string[] } {
  let listener: (l: string) => void = () => {};
  const sent: string[] = [];
  return {
    sent,
    send: (cmd) => {
      sent.push(cmd);
      queueMicrotask(() => {
        if (cmd === 'uci') listener('uciok');
        else if (cmd === 'isready') listener('readyok');
        else script(cmd, listener);
      });
    },
    onLine: (fn) => void (listener = fn),
    terminate: () => {},
  };
}

const noDelay = { delay: async () => {} };

describe('StockfishClient (scripted engine)', () => {
  const engine = () =>
    fakeEngine((cmd, reply) => {
      if (cmd.startsWith('go')) {
        reply('info depth 4 multipv 1 score cp 30 pv e2e4 e7e5');
        reply('info depth 4 multipv 2 score cp 20 pv d2d4');
        reply('info depth 4 multipv 3 score mate -1 pv f2f3');
        reply('bestmove e2e4 ponder e7e5');
      }
    });

  it('returns the best move and configures skill / multipv', async () => {
    const t = engine();
    const c = new StockfishClient(t, noDelay);
    const r = await c.think(new GameController().fen(), AI_LEVELS.tactical);
    expect(r).toEqual({ best: { from: 'e2', to: 'e4' }, chosen: { from: 'e2', to: 'e4' }, deliberateMistake: false });
    expect(t.sent).toContain('setoption name Skill Level value 12');
    expect(t.sent.some((s) => s.startsWith('go depth 10'))).toBe(true);
  });

  it('apprentice makes deliberate mistakes but never walks into a forced mate', async () => {
    const c = new StockfishClient(engine(), { ...noDelay, rand: () => 0 });
    const r = await c.think(new GameController().fen(), AI_LEVELS.apprentice);
    expect(r.deliberateMistake).toBe(true);
    expect(r.chosen).toEqual({ from: 'd2', to: 'd4' }); // not f2f3 (mated)
    expect(r.best).toEqual({ from: 'e2', to: 'e4' });
  });

  it('a newer request cancels an older one', async () => {
    const c = new StockfishClient(engine(), noDelay);
    const fen = new GameController().fen();
    const first = c.think(fen, AI_LEVELS.master);
    const second = c.think(fen, AI_LEVELS.master);
    await expect(first).rejects.toThrow('cancelled');
    await expect(second).resolves.toMatchObject({ best: { from: 'e2', to: 'e4' } });
  });

  it('cancel() rejects the pending request', async () => {
    const c = new StockfishClient(engine(), noDelay);
    const p = c.think(new GameController().fen(), AI_LEVELS.master);
    c.cancel();
    await expect(p).rejects.toThrow('cancelled');
  });
});

describe('StockfishClient (real Stockfish WASM engine)', () => {
  const require = createRequire(import.meta.url);
  const nodeTransport = (): UciTransport => {
    const listeners: ((l: string) => void)[] = [];
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sf = require('stockfish')('lite-single', (line: string) => listeners.forEach((l) => l(line)));
    return {
      send: (c) => sf.processCommand(c),
      onLine: (fn) => void listeners.push(fn),
      terminate: () => sf.terminate(),
    };
  };

  it('finds mate in one and only returns legal moves at every level', async () => {
    const c = new StockfishClient(nodeTransport(), noDelay);
    try {
      // White to move: Qxf7# (scholar's mate pattern)
      const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
      const r = await c.think(fen, AI_LEVELS.master);
      expect(r.best).toEqual({ from: 'h5', to: 'f7' });

      for (const level of Object.values(AI_LEVELS)) {
        const g = new GameController();
        g.moveNotation('e4');
        const t = await c.think(g.fen(), { ...level, depth: Math.min(level.depth, 6), movetime: 200, minThinkMs: 0 });
        expect(g.move(t.chosen)).not.toBeNull();
      }
    } finally {
      c.terminate();
    }
  }, 60_000);
});
