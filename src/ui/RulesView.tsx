/**
 * Phase 1 rules harness: a flat board wired to the real stores, director and AI so the
 * game logic can be exercised in a browser. Replaced by the 3D scene in Phase 2.
 */
import { useEffect, useState } from 'react';
import { AI_LEVELS, AI_LEVEL_ORDER, type AiLevelId } from '../engine/ai';
import { FILES, RANKS, type PromotionPiece, type Square } from '../engine/types';
import { director, gameStore, sceneStore, stockfish, useGame, useScene } from '../runtime';

const GLYPH: Record<string, string> = {
  wk: '♔', wq: '♕', wr: '♖', wb: '♗', wn: '♘', wp: '♙',
  bk: '♚', bq: '♛', br: '♜', bb: '♝', bn: '♞', bp: '♟',
};

const fmtClock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function useTicker(ms: number) {
  const [, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

export function RulesView() {
  useTicker(500);
  const g = useGame((s) => s);
  const scene = useScene((s) => s);
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null);
  const [io, setIo] = useState('');
  const board = g.board();
  const flipped = g.mode === 'ai' && g.humanColor === 'b';
  const last = g.history.at(-1);
  const clock = g.clockNow();

  const status = g.result
    ? g.result.kind === 'draw'
      ? `Draw (${g.result.reason.replace(/-/g, ' ')})`
      : `${g.result.winner === 'w' ? 'White' : 'Black'} wins by ${g.result.kind}`
    : g.status.inCheck
      ? 'Check!'
      : g.aiThinking
        ? 'The AI is thinking…'
        : g.history.length === 0
          ? 'New game: make your first move'
          : `${g.status.turn === 'w' ? 'White' : 'Black'} to move`;

  const onSquare = (sq: Square) => {
    const sel = scene.selected;
    if (sel && scene.legalTargets.includes(sq)) {
      if (g.needsPromotion(sel, sq)) setPromo({ from: sel, to: sq });
      else g.tryMove({ from: sel, to: sq });
      sceneStore.getState().select(null);
      return;
    }
    const p = board[sq];
    if (p && g.isHumanTurn() && p.color === g.status.turn) {
      sceneStore.getState().select(sel === sq ? null : sq, g.legalTargets(sq));
    } else sceneStore.getState().select(null);
  };

  const choosePromotion = (piece: PromotionPiece) => {
    if (promo) g.tryMove({ ...promo, promotion: piece });
    setPromo(null);
  };

  const hint = async () => {
    try {
      const m = await stockfish().hint(g.fen);
      sceneStore.getState().setHint({ from: m.from, to: m.to });
    } catch {
      /* cancelled */
    }
  };

  const ranks = flipped ? [...RANKS] : [...RANKS].reverse();
  const files = flipped ? [...FILES].reverse() : [...FILES];

  return (
    <div className="rv">
      <header className="rv-top">
        <div>
          <h1>Wizard Chess</h1>
          <div className="rv-sub">{status}</div>
        </div>
        <div className="rv-pills">
          <span className={`pill ${g.status.turn === 'w' ? 'on' : ''}`}>White {fmtClock(clock.w)}</span>
          <span className={`pill ${g.status.turn === 'b' ? 'on' : ''}`}>Black {fmtClock(clock.b)}</span>
          <span className="pill">{g.mode === 'ai' ? `AI: ${AI_LEVELS[g.aiLevel].label}` : 'Pass and play'}</span>
        </div>
        <div className="rv-note">Phase 1 rules harness (the 3D hall arrives in Phase 2)</div>
      </header>

      <main className="rv-main">
        <section className="panel">
          <h2>Move History</h2>
          <ol className="moves">
            {Array.from({ length: Math.ceil(g.history.length / 2) }, (_, i) => (
              <li key={i}>
                <span className="n">{i + 1}.</span>
                <span>{g.history[i * 2]?.san}</span>
                <span>{g.history[i * 2 + 1]?.san ?? ''}</span>
              </li>
            ))}
          </ol>
          <h2>Captured</h2>
          <div className="captured">
            <div>{g.captured.b.map((t, i) => <span key={i}>{GLYPH[`b${t}`]}</span>)}</div>
            <div>{g.captured.w.map((t, i) => <span key={i}>{GLYPH[`w${t}`]}</span>)}</div>
          </div>
        </section>

        <div className="board-wrap">
          <div className="board" data-testid="board">
            {ranks.map((r) =>
              files.map((f) => {
                const sq = `${f}${r}` as Square;
                const p = board[sq];
                const dark = (FILES.indexOf(f) + Number(r)) % 2 === 1;
                const target = scene.legalTargets.includes(sq);
                const cls = [
                  'sq',
                  dark ? 'dark' : 'light',
                  scene.selected === sq && 'sel',
                  target && (p ? 'cap' : 'tgt'),
                  last && (last.from === sq || last.to === sq) && 'last',
                  scene.hint && (scene.hint.from === sq || scene.hint.to === sq) && 'hint',
                  g.status.inCheck && p?.type === 'k' && p.color === g.status.turn && 'check',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <button key={sq} className={cls} data-square={sq} onClick={() => onSquare(sq)}>
                    {p && <span className={`pc ${p.color}`}>{GLYPH[p.color + p.type]}</span>}
                    {f === files[0] && <i className="rk">{r}</i>}
                    {r === ranks[7] && <i className="fl">{f}</i>}
                  </button>
                );
              }),
            )}
          </div>
          {promo && (
            <div className="promo">
              {(['q', 'r', 'b', 'n'] as PromotionPiece[]).map((p) => (
                <button key={p} onClick={() => choosePromotion(p)}>
                  {GLYPH[g.status.turn + p]}
                </button>
              ))}
            </div>
          )}
        </div>

        <section className="panel">
          <h2>Match Overview</h2>
          <dl>
            <dt>Status</dt>
            <dd data-testid="status">{status}</dd>
            <dt>Pieces</dt>
            <dd>{g.pieceCount.w + g.pieceCount.b} / 32</dd>
            <dt>Scene sync</dt>
            <dd data-testid="sync">{scene.animating ? 'animating…' : `${director.model.all().length} actors in sync`}</dd>
          </dl>
          <h2>FEN / PGN</h2>
          <textarea value={io} onChange={(e) => setIo(e.target.value)} placeholder="Paste FEN or PGN" rows={4} />
          <div className="row">
            <button onClick={() => setIo(g.fen)}>Show FEN</button>
            <button onClick={() => setIo(g.pgn())}>Show PGN</button>
            <button onClick={() => !g.load(io) && alert('Could not load that FEN / PGN')}>Load</button>
          </div>
        </section>
      </main>

      <footer className="dock">
        <select value={g.mode} onChange={(e) => g.newGame({ mode: e.target.value as 'ai' | 'local' })}>
          <option value="ai">vs AI</option>
          <option value="local">Pass and play</option>
        </select>
        <select value={g.aiLevel} onChange={(e) => g.setAiLevel(e.target.value as AiLevelId)}>
          {AI_LEVEL_ORDER.map((id) => (
            <option key={id} value={id}>{AI_LEVELS[id].label}</option>
          ))}
        </select>
        <label>
          Speed {scene.settings.animSpeed.toFixed(1)}x
          <input type="range" min={0.5} max={2} step={0.25} value={scene.settings.animSpeed}
            onChange={(e) => sceneStore.getState().updateSettings({ animSpeed: Number(e.target.value) })} />
        </label>
        <label>
          <input type="checkbox" checked={scene.settings.instantMoves}
            onChange={(e) => sceneStore.getState().updateSettings({ instantMoves: e.target.checked })} /> Instant
        </label>
        <button onClick={() => g.undo()} disabled={g.history.length === 0}>Undo</button>
        <button onClick={hint} disabled={!g.isHumanTurn()}>Hint</button>
        <button onClick={() => g.newGame()}>New Game</button>
        <button onClick={() => g.newGame({ humanColor: g.humanColor === 'w' ? 'b' : 'w' })}>Swap sides</button>
        <button onClick={() => g.resign()} disabled={!!g.result}>Surrender</button>
        {g.hasSaved() && g.history.length === 0 && <button onClick={() => g.continueSaved()}>Continue</button>}
      </footer>
    </div>
  );
}

// Expose for debugging in the browser console.
Object.assign(globalThis, { wizardChess: { gameStore, sceneStore, director } });
