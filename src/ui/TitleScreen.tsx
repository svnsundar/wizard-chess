import { useState } from 'react';
import { AI_LEVELS, AI_LEVEL_ORDER, type AiLevelId } from '../engine/ai';
import type { GameMode } from '../engine/gameStore';
import type { Color } from '../engine/types';
import { normalizeCode } from '../net/protocol';
import { gameStore, netStore, sceneStore, useGame, useNet, useScene } from '../runtime';
import { begin } from './flow';
import { TwoDeviceSetup, canJoin } from './TwoDevices';

/** A code from a scanned QR code or shared link (`?join=ABCD`). */
export const joinCodeFromUrl = (): string | null => {
  const raw = new URLSearchParams(location.search).get('join');
  return raw ? normalizeCode(raw) : null;
};
/** Read before main.tsx tidies `?join` out of the address bar. */
const URL_CODE = joinCodeFromUrl();

const LEVEL_BLURB: Record<AiLevelId, string> = {
  apprentice: 'Makes mistakes. Perfect for learning.',
  casual: 'A friendly game.',
  tactical: 'Spots your blunders.',
  master: 'Full strength. Good luck.',
};

/**
 * The title screen: the camera drifts through the hall over the sleeping army. Pick an
 * opponent and a side, then Begin wakes the statues; Continue picks up the autosave.
 */
export function TitleScreen() {
  const screen = useScene((s) => s.screen);
  const g = useGame((s) => s);
  const urlCode = URL_CODE;
  const [mode, setMode] = useState<GameMode>(urlCode ? 'online' : g.mode);
  const [level, setLevel] = useState<AiLevelId>(g.aiLevel);
  const [side, setSide] = useState<Color | 'random'>(g.humanColor);
  const [role, setRole] = useState<'host' | 'join'>(urlCode ? 'join' : 'host');
  const [code, setCode] = useState(urlCode ?? '');
  const room = useNet((s) => s.room);
  const netStatus = useNet((s) => s.status);
  // read once: whether there is an unfinished game to go back to
  const [saved] = useState(() => gameStore.getState().hasSaved());
  if (screen !== 'title') return null;

  const start = () => {
    if (mode === 'online') {
      if (role === 'host') netStore.getState().host(side);
      else netStore.getState().join(code);
      return;
    }
    const humanColor: Color = side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : side;
    void begin({ mode, aiLevel: level, humanColor });
  };

  return (
    <div className="title-screen" data-testid="title-screen">
      <div className="title-head">
        <div className="title-crest">♛</div>
        <h1>Wizard's Chess</h1>
        <div className="title-tag">The statues sleep beneath the hall. Wake them, and command your army.</div>
      </div>
      <div className="panel title-panel">
        <div className="title-row">
          <span className="title-label">Opponent</span>
          <div className="seg">
            <button className={mode === 'ai' ? 'on' : ''} onClick={() => setMode('ai')} data-testid="title-mode-ai">
              The computer
            </button>
            <button className={mode === 'local' ? 'on' : ''} onClick={() => setMode('local')} data-testid="title-mode-local">
              A friend, same screen
            </button>
            <button className={mode === 'online' ? 'on' : ''} onClick={() => setMode('online')} data-testid="title-mode-online">
              A friend, two devices
            </button>
          </div>
        </div>
        {mode === 'ai' && (
          <>
            <div className="title-row">
              <span className="title-label">Difficulty</span>
              <div className="seg levels">
                {AI_LEVEL_ORDER.map((id) => (
                  <button key={id} className={level === id ? 'on' : ''} onClick={() => setLevel(id)} data-level={id}>
                    {AI_LEVELS[id].label}
                  </button>
                ))}
              </div>
            </div>
            <div className="title-blurb">{LEVEL_BLURB[level]}</div>
            <div className="title-row">
              <span className="title-label">Play as</span>
              <div className="seg">
                {(['w', 'b', 'random'] as const).map((c) => (
                  <button key={c} className={side === c ? 'on' : ''} onClick={() => setSide(c)} data-side={c}>
                    {c === 'w' ? '♔ White' : c === 'b' ? '♚ Black' : '⚄ Random'}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        {mode === 'online' && (
          <TwoDeviceSetup role={role} setRole={setRole} code={code} setCode={setCode} side={side} setSide={setSide} />
        )}
        <div className="title-actions">
          {room ? (
            <button onClick={() => netStore.getState().leave()} data-testid="lobby-cancel">
              Cancel
            </button>
          ) : mode === 'online' ? (
            <button
              className="primary begin"
              onClick={start}
              disabled={netStatus === 'connecting' || (role === 'join' && !canJoin(code))}
              data-testid="begin"
            >
              {role === 'host' ? 'Start and get a code' : 'Join game'}
            </button>
          ) : (
            <>
              {saved && (
                <button onClick={() => void begin('continue')} data-testid="title-continue">
                  Continue saved game
                </button>
              )}
              <button className="primary begin" onClick={start} data-testid="begin">
                Begin
              </button>
            </>
          )}
        </div>
        <button className="link" onClick={() => sceneStore.getState().openSettings(true)}>
          ⚙ Settings
        </button>
      </div>
      <div className="title-foot">Tip: right-click or long-press any statue to see how it moves.</div>
    </div>
  );
}
