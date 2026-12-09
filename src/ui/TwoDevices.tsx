import { useEffect, useState } from 'react';
import { renderSVG } from 'uqr';
import type { Color } from '../engine/types';
import { CODE_LENGTH, NET_INFO_PATH, isValidCode, normalizeCode, pageRelative, type NetInfo } from '../net/protocol';
import { netStore, useGame, useNet } from '../runtime';

const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black');
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * The address the other device should open. If this page was itself opened over the
 * network, that's simply this page's address; on the hosting computer (localhost) we
 * ask the server which network address it has. When the server names the address
 * itself (the Home Assistant app, whose page runs inside Home Assistant while phones
 * join on the app's own port), that wins.
 */
function useJoinBase(): { base: string | null; loading: boolean; hint: string | null } {
  const local = LOCAL_HOSTS.has(location.hostname);
  const [state, setState] = useState<{ base: string | null; loading: boolean; hint: string | null }>({
    base: null,
    loading: true,
    hint: null,
  });
  useEffect(() => {
    let live = true;
    const fallback = local ? null : location.origin;
    fetch(pageRelative(NET_INFO_PATH, document.baseURI))
      .then((r) => (r.ok ? (r.json() as Promise<NetInfo>) : null))
      .then((info) => {
        if (!live) return;
        if (info && info.joinBase !== undefined) {
          setState({ base: info.joinBase, loading: false, hint: info.joinHint ?? null });
          return;
        }
        const ip = info?.addresses[0];
        const base = local ? (ip ? `${location.protocol}//${ip}:${info!.port}` : null) : fallback;
        setState({ base, loading: false, hint: null });
      })
      .catch(() => live && setState({ base: fallback, loading: false, hint: null }));
    return () => {
      live = false;
    };
  }, [local]);
  return state;
}

/** Waiting for the friend: the room code, the address to open, and a QR code for phones. */
function Lobby() {
  const room = useNet((s) => s.room)!;
  const { base, loading, hint } = useJoinBase();
  const url = base ? `${base}/?join=${room.code}` : null;
  return (
    <div className="lobby" data-testid="lobby">
      <div className="lobby-code-label">Room code</div>
      <div className="lobby-code" data-testid="room-code">{room.code}</div>
      <div className="lobby-you">You play {sideName(room.you)}</div>
      {url ? (
        <div className="lobby-join">
          <div
            className="lobby-qr"
            aria-label={`QR code for ${url}`}
            role="img"
            dangerouslySetInnerHTML={{ __html: renderSVG(url, { border: 2, whiteColor: '#f3ead6', blackColor: '#0b0f1a' }) }}
          />
          <div className="lobby-steps">
            <p>On the other phone, tablet or computer, on the same Wi-Fi, scan the code or open:</p>
            <a className="lobby-url" href={url} target="_blank" rel="noreferrer" data-testid="join-url">
              {url.replace(/^https?:\/\//, '')}
            </a>
            <p className="lobby-small">or open {base!.replace(/^https?:\/\//, '')} and enter the code.</p>
          </div>
        </div>
      ) : (
        <p className="lobby-small">
          {loading
            ? 'Finding this computer on the network…'
            : hint ?? 'This computer has no network address. Check it is on Wi-Fi, then open its address on the other device and enter the code.'}
        </p>
      )}
      <div className="lobby-wait">
        <span className="dots" /> Waiting for your friend to join
      </div>
    </div>
  );
}

/** Title screen, "A friend on another device": host a room here or join one. */
export function TwoDeviceSetup({
  role,
  setRole,
  code,
  setCode,
  side,
  setSide,
}: {
  role: 'host' | 'join';
  setRole: (r: 'host' | 'join') => void;
  code: string;
  setCode: (c: string) => void;
  side: Color | 'random';
  setSide: (c: Color | 'random') => void;
}) {
  const status = useNet((s) => s.status);
  const room = useNet((s) => s.room);
  const error = useNet((s) => s.error);
  if (room) return <Lobby />;
  return (
    <>
      <div className="title-row">
        <span className="title-label">This device</span>
        <div className="seg">
          <button className={role === 'host' ? 'on' : ''} onClick={() => setRole('host')} data-testid="role-host">
            Starts the game
          </button>
          <button className={role === 'join' ? 'on' : ''} onClick={() => setRole('join')} data-testid="role-join">
            Joins with a code
          </button>
        </div>
      </div>
      {role === 'host' ? (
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
      ) : (
        <div className="title-row">
          <span className="title-label">Room code</span>
          <input
            className="code-input"
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            placeholder={'ABCD'.slice(0, CODE_LENGTH)}
            maxLength={CODE_LENGTH + 4}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
            data-testid="code-input"
          />
        </div>
      )}
      <div className="title-blurb">
        {role === 'host'
          ? 'Each player uses their own screen. Both devices need to be on the same Wi-Fi.'
          : 'Type the code shown on the screen of the device that started the game.'}
      </div>
      {status === 'connecting' && <div className="title-blurb">Connecting…</div>}
      {error && (
        <div className="net-error" data-testid="net-error">
          {error}
        </div>
      )}
    </>
  );
}

export const canJoin = (code: string) => isValidCode(code);

/** In-game strip for two-device play: connection trouble, draw offers, refused moves. */
export function NetBar() {
  const mode = useGame((s) => s.mode);
  const result = useGame((s) => s.result);
  const status = useNet((s) => s.status);
  const room = useNet((s) => s.room);
  const notice = useNet((s) => s.notice);
  if (mode !== 'online' || !room) return null;
  const them: Color = room.you === 'w' ? 'b' : 'w';
  const net = netStore.getState();
  let body: React.ReactNode = null;
  if (status === 'reconnecting') body = <span>Lost the connection to the game. Reconnecting…</span>;
  else if (!room.seats[them].taken) body = <span>Your friend left the game.</span>;
  else if (!room.seats[them].connected) body = <span>Your friend's device has dropped off. The game will wait for them to come back.</span>;
  else if (!result && room.drawOffer === them)
    body = (
      <>
        <span>Your friend offers a draw.</span>
        <button onClick={() => net.draw('accept')} data-testid="draw-accept">Accept</button>
        <button onClick={() => net.draw('decline')}>Decline</button>
      </>
    );
  else if (!result && room.drawOffer === room.you)
    body = (
      <>
        <span>You offered a draw.</span>
        <button onClick={() => net.draw('cancel')}>Take it back</button>
      </>
    );
  else if (notice)
    body = (
      <>
        <span>{notice}</span>
        <button onClick={() => net.clearError()} aria-label="Close">×</button>
      </>
    );
  if (!body) return null;
  return (
    <div className={`panel netbar ${status}`} data-testid="netbar">
      {body}
    </div>
  );
}
