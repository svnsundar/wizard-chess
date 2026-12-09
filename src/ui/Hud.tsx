import { useEffect, useRef, useState } from 'react';
import { AI_LEVELS, AI_LEVEL_ORDER, type AiLevelId } from '../engine/ai';
import type { GameResult, PieceType, PromotionPiece } from '../engine/types';
import { choosePromotion } from '../input/selection';
import { director, gameStore, netStore, sceneStore, useGame, useNet, useScene } from '../runtime';
import { requestHint } from './actions';
import { NetBar } from './TwoDevices';
import { CAMERA_PRESETS } from '../scene/cameraPresets';

const deps = { game: gameStore, scene: sceneStore, director };

const GLYPH: Record<PieceType, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const NAMES: Record<PromotionPiece, string> = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };

const fmtClock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const side = (c: 'w' | 'b') => (c === 'w' ? 'White' : 'Black');

function resultText(r: GameResult): [string, string] {
  if (r.kind === 'checkmate') return ['Checkmate', `${side(r.winner)} wins`];
  if (r.kind === 'resignation') return [`${side(r.winner)} wins`, `${side(r.winner === 'w' ? 'b' : 'w')} surrendered`];
  return ['Draw', r.reason.replace(/-/g, ' ')];
}

function useTicker(ms: number) {
  const [, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

/** Announcement banner: shows on new game, check and game end. */
function Banner() {
  const historyLength = useGame((s) => s.history.length);
  const inCheck = useGame((s) => s.status.inCheck);
  const turn = useGame((s) => s.status.turn);
  const result = useGame((s) => s.result);
  const animating = useScene((s) => s.animating);
  const ending = useScene((s) => s.ending);
  const mode = useGame((s) => s.mode);
  const humanColor = useGame((s) => s.humanColor);
  const firstMove = mode === 'online' ? (humanColor === 'w' ? 'You play White: make the first move' : 'You play Black: White moves first') : 'Make your first move';
  const [msg, setMsg] = useState<[string, string] | null>(['New Game: White vs. Black', firstMove]);

  useEffect(() => {
    if (result) {
      // announced while the ending plays out; the summary takes over once it has
      if (ending === 'playing') setMsg(resultText(result));
      else if (ending === 'done') setMsg(null);
      return;
    }
    if (animating) {
      // announce once the move has landed; clear any stale message meanwhile
      if (historyLength > 0) setMsg(null);
      return;
    }
    if (historyLength === 0) setMsg(['New Game: White vs. Black', firstMove]);
    else if (inCheck) setMsg(['Check', `${side(turn)} king is threatened`]);
    else {
      setMsg(null);
      return;
    }
    const id = setTimeout(() => setMsg(null), historyLength === 0 ? 6000 : 2200);
    return () => clearTimeout(id);
  }, [historyLength, inCheck, turn, result, animating, ending, firstMove]);

  if (!msg) return null;
  return (
    <div className={`banner ${result ? 'final' : ''}`} data-testid="banner">
      <div className="banner-title">{msg[0]}</div>
      <div className="banner-sub">{msg[1]}</div>
    </div>
  );
}

/** Shown once a game's ending has played out: result, numbers, PGN, and what next. */
function GameSummary() {
  const ending = useScene((s) => s.ending);
  const dismissed = useScene((s) => s.summaryDismissed);
  const g = useGame((s) => s);
  const room = useNet((s) => s.room);
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [g.result]);
  if (!g.result || ending !== 'done') return null;
  if (dismissed) {
    return (
      <button className="summary-reopen" onClick={() => sceneStore.getState().dismissSummary(false)} data-testid="summary-reopen">
        Game summary
      </button>
    );
  }
  const [title, sub] = resultText(g.result);
  const r = g.result;
  const winner = r.kind === 'draw' ? null : r.winner;
  const verdict =
    g.mode !== 'local' && winner
      ? winner === g.humanColor
        ? 'You won!'
        : g.mode === 'ai'
          ? 'The computer won this time'
          : 'Your friend won this time'
      : winner
        ? `${side(winner)} is victorious`
        : 'Honours even';
  const clock = g.clockNow();
  const copyPgn = async () => {
    try {
      await navigator.clipboard.writeText(g.pgn());
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const online = g.mode === 'online';
  const askedRematch = !!room && room.rematch.includes(room.you);
  const theyAskedRematch = !!room && room.rematch.some((c) => c !== room.you);
  const rematch = () =>
    online
      ? netStore.getState().rematch()
      : g.mode === 'ai'
        ? g.newGame({ humanColor: g.humanColor === 'w' ? 'b' : 'w' })
        : g.newGame();
  const rematchLabel = online
    ? askedRematch
      ? 'Waiting for your friend…'
      : theyAskedRematch
        ? 'Rematch: your friend is ready'
        : 'Rematch (swap sides)'
    : g.mode === 'ai'
      ? 'Rematch (swap sides)'
      : 'Rematch';
  const newGame = () => {
    if (!online) return g.newGame();
    netStore.getState().leave(); // back to the title screen (see bindTwoDeviceFlow)
  };
  return (
    <div className="summary-backdrop">
      <div className="panel summary" data-testid="summary">
        <div className="summary-title">{title}</div>
        <div className="summary-verdict">{verdict}</div>
        <div className="summary-sub">{sub}</div>
        <div className="summary-stats">
          <div>
            <b data-testid="summary-moves">{Math.ceil(g.history.length / 2)}</b>
            <span>Moves</span>
          </div>
          <div>
            <b>{g.captured.w.length + g.captured.b.length}</b>
            <span>Captures</span>
          </div>
          <div>
            <b>{fmtClock(clock.w)}</b>
            <span>White's time</span>
          </div>
          <div>
            <b>{fmtClock(clock.b)}</b>
            <span>Black's time</span>
          </div>
        </div>
        {(['w', 'b'] as const).map((c) => (
          <div key={c} className={`summary-captures tray ${c}`}>
            <span className="who">{side(c)} lost</span>
            {g.captured[c].length === 0 ? (
              <span className="none">nothing</span>
            ) : (
              g.captured[c].map((t, i) => (
                <span key={i} className="slot full">
                  {GLYPH[t]}
                </span>
              ))
            )}
          </div>
        ))}
        <div className="summary-actions">
          <button onClick={copyPgn} data-testid="copy-pgn">{copied ? 'PGN copied' : 'Copy PGN'}</button>
          <button className="primary" onClick={rematch} disabled={askedRematch || (online && !room)} data-testid="rematch">
            {rematchLabel}
          </button>
          <button onClick={newGame} data-testid="new-game">{online ? 'Leave' : 'New Game'}</button>
        </div>
        <button className="link" onClick={() => sceneStore.getState().dismissSummary(true)}>
          Look at the board
        </button>
      </div>
    </div>
  );
}

/** "Show me how it moves": one line about the piece whose moves are traced on the board. */
function LessonCard() {
  const lesson = useScene((s) => s.lesson);
  if (!lesson) return null;
  return (
    <div className="lesson panel" data-testid="lesson">
      <span className={`lesson-glyph ${lesson.color}`}>{GLYPH[lesson.piece]}</span>
      <span>{lesson.text}</span>
      <button className="lesson-close" onClick={() => sceneStore.getState().setLesson(null)} aria-label="Close">
        ×
      </button>
    </div>
  );
}

function PromotionPicker() {
  const pending = useScene((s) => s.pendingPromotion);
  const turn = useGame((s) => s.status.turn);
  if (!pending) return null;
  return (
    <div className="promo-backdrop" onClick={() => choosePromotion(deps, null)}>
      <div className="panel promo" onClick={(e) => e.stopPropagation()}>
        <h2>Promote your pawn</h2>
        <div className="promo-row">
          {(['q', 'r', 'b', 'n'] as PromotionPiece[]).map((p) => (
            <button key={p} className={`promo-btn ${turn}`} onClick={() => choosePromotion(deps, p)} data-promo={p}>
              <span>{GLYPH[p]}</span>
              {NAMES[p]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Hud() {
  useTicker(500);
  const g = useGame((s) => s);
  const preset = useScene((s) => s.cameraPreset);
  const settings = useScene((s) => s.settings);
  const screen = useScene((s) => s.screen);
  const [tools, setTools] = useState(false);
  const [io, setIo] = useState('');
  const [hinting, setHinting] = useState(false);
  const movesRef = useRef<HTMLOListElement>(null);
  const clock = g.clockNow();
  const room = useNet((s) => s.room);
  const online = g.mode === 'online';
  const humanTurn = g.mode !== 'local' && g.status.turn === g.humanColor;
  const opponentHere = !!room && room.seats[g.humanColor === 'w' ? 'b' : 'w'].connected;

  useEffect(() => {
    const el = movesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [g.history.length]);

  const subtitle = g.result
    ? resultText(g.result).join(' · ')
    : online && !humanTurn
      ? 'Your friend is thinking…'
      : g.aiThinking
      ? 'The opponent is plotting…'
      : g.history.length === 0
        ? 'Match start · prepare your pieces'
        : `Move ${Math.floor(g.history.length / 2) + 1}`;

  const hint = async () => {
    setHinting(true);
    await requestHint();
    setHinting(false);
  };

  const boardStatus = g.result
    ? resultText(g.result)[0]
    : g.status.inCheck
      ? 'Check'
      : g.history.length === 0
        ? 'Initial setup'
        : 'In play';

  if (screen !== 'game') return null;
  return (
    <div className="hud">
      <header className="topbar">
        <div className="brand">
          <span className="crest">♛</span>
          <div>
            <div className="title">Wizard's Chess</div>
            <div className="subtitle" data-testid="subtitle">{subtitle}</div>
          </div>
        </div>
        <div className="center-pills">
          <span className={`pill turn ${g.status.turn}`} data-testid="turn">
            {side(g.status.turn)}'s turn{humanTurn ? ' (you)' : ''}
          </span>
          <span className="clock" title="Thinking time for the side to move">
            {fmtClock(clock[g.status.turn])}
          </span>
          <span className={`pill opp ${g.mode}`} data-testid="opponent">
            {g.mode === 'ai' ? (
              `AI: ${AI_LEVELS[g.aiLevel].label}`
            ) : online ? (
              <>
                <i className={`net-dot ${opponentHere ? 'on' : 'off'}`} title={opponentHere ? 'Your friend is connected' : 'Your friend is not connected'} />
                Two devices{room ? ` · ${room.code}` : ''}
              </>
            ) : (
              'Pass and play'
            )}
          </span>
        </div>
        <div className="cams">
          {CAMERA_PRESETS.map((c) => (
            <button
              key={c.id}
              className={preset === c.id ? 'on' : ''}
              onClick={() => sceneStore.getState().setCameraPreset(c.id)}
              data-camera={c.id}
            >
              {c.label}
            </button>
          ))}
        </div>
      </header>

      <Banner />
      <NetBar />

      <aside className="left">
        <section className="panel history">
          <h2>Move History</h2>
          <ol ref={movesRef} data-testid="moves">
            {g.history.length === 0 && <li className="empty">Waiting for the first move…</li>}
            {Array.from({ length: Math.ceil(g.history.length / 2) }, (_, i) => (
              <li key={i}>
                <span className="n">{i + 1}.</span>
                <span>{g.history[i * 2]?.san}</span>
                <span>{g.history[i * 2 + 1]?.san ?? ''}</span>
              </li>
            ))}
          </ol>
        </section>
        <section className="panel captured">
          <h2>Captured Pieces</h2>
          {(['b', 'w'] as const).map((c) => (
            <div key={c} className={`tray ${c}`}>
              {g.captured[c].length === 0
                ? Array.from({ length: 5 }, (_, i) => <span key={i} className="slot" />)
                : g.captured[c].map((t, i) => (
                    <span key={i} className="slot full" title={`${side(c)} ${t}`}>
                      {GLYPH[t]}
                    </span>
                  ))}
            </div>
          ))}
        </section>
      </aside>

      <aside className="right">
        <section className="panel overview">
          <h2>Match Overview</h2>
          <div className="label">Board status</div>
          <div className="big" data-testid="status">{boardStatus}</div>
          <div className="count" data-testid="count">{g.pieceCount.w + g.pieceCount.b} / 32</div>
          <div className="times">
            <span>White {fmtClock(clock.w)}</span>
            <span>Black {fmtClock(clock.b)}</span>
          </div>
          <div className="foot">Classic chess · Wizard's rules</div>
          <button className="link" onClick={() => setTools(!tools)}>{tools ? 'Hide tools' : 'FEN / PGN'}</button>
          {tools && (
            <div className="tools">
              <textarea value={io} onChange={(e) => setIo(e.target.value)} placeholder="Paste FEN or PGN" rows={4} />
              <div className="row">
                <button onClick={() => setIo(g.fen)}>FEN</button>
                <button onClick={() => setIo(g.pgn())}>PGN</button>
                <button onClick={() => !g.load(io) && alert('Could not load that FEN / PGN')}>Load</button>
              </div>
            </div>
          )}
        </section>
      </aside>

      <footer className="dock">
        {!online && (
          <>
            <label>
              <span>Game mode</span>
              <select value={g.mode} onChange={(e) => g.newGame({ mode: e.target.value as 'ai' | 'local' })}>
                <option value="ai">vs AI</option>
                <option value="local">Pass and play</option>
              </select>
            </label>
            <label>
              <span>Difficulty</span>
              <select
                value={g.aiLevel}
                onChange={(e) => g.setAiLevel(e.target.value as AiLevelId)}
                disabled={g.mode !== 'ai'}
              >
                {AI_LEVEL_ORDER.map((id) => (
                  <option key={id} value={id}>
                    {AI_LEVELS[id].label}
                  </option>
                ))}
              </select>
            </label>
            <div className="sep" />
          </>
        )}
        <label>
          <span>Animation speed</span>
          <div className="stepper">
            <button onClick={() => sceneStore.getState().updateSettings({ animSpeed: settings.animSpeed - 0.25 })}>
              −
            </button>
            <b>{settings.animSpeed.toFixed(2).replace(/0$/, '')}x</b>
            <button onClick={() => sceneStore.getState().updateSettings({ animSpeed: settings.animSpeed + 0.25 })}>
              +
            </button>
          </div>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.instantMoves}
            onChange={(e) => sceneStore.getState().updateSettings({ instantMoves: e.target.checked })}
          />
          Instant
        </label>
        <div className="sep" />
        {!online && (
          <>
            <button onClick={() => g.undo()} disabled={g.history.length === 0}>
              Undo
            </button>
            <button onClick={hint} disabled={!g.isHumanTurn() || hinting} data-testid="hint">
              {hinting ? 'Thinking…' : '✦ Hint'}
            </button>
            <button onClick={() => g.newGame()}>New Game</button>
          </>
        )}
        {g.mode === 'ai' && (
          <button onClick={() => g.newGame({ humanColor: g.humanColor === 'w' ? 'b' : 'w' })}>Swap sides</button>
        )}
        {!online && g.hasSaved() && g.history.length === 0 && <button onClick={() => g.continueSaved()}>Continue</button>}
        {g.mode === 'local' && (
          <button onClick={() => g.agreeDraw()} disabled={!!g.result} title="Both players agree to a draw">
            ½ Draw
          </button>
        )}
        {online && (
          <button
            onClick={() => netStore.getState().draw('offer')}
            disabled={!!g.result || !room || room.drawOffer === room.you}
            title="Offer your friend a draw"
            data-testid="offer-draw"
          >
            ½ Offer draw
          </button>
        )}
        <button
          className="danger"
          onClick={() => (online ? netStore.getState().resign() : g.resign())}
          disabled={!!g.result}
          data-testid="surrender"
        >
          ⚑ Surrender
        </button>
        {online && (
          <button
            onClick={() => netStore.getState().leave()}
            title={g.result ? 'Leave the game' : 'Leave the game (counts as surrendering)'}
            data-testid="leave"
          >
            Leave
          </button>
        )}
        <button onClick={() => sceneStore.getState().openSettings(true)} data-testid="open-settings">
          ⚙ Settings
        </button>
      </footer>

      <LessonCard />
      <PromotionPicker />
      <GameSummary />
    </div>
  );
}
