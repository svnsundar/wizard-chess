import { createStore, type StoreApi } from 'zustand/vanilla';
import { compareMoves, type GameStore } from '../engine/gameStore';
import type { KeyValueStorage } from '../engine/persistence';
import type { Color } from '../engine/types';
import { NET_PATH, pageRelative, type ClientMessage, type DrawAction, type RoomState, type ServerMessage } from './protocol';

/** The bits of the browser's WebSocket the client uses (so tests can pass a fake). */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

const OPEN = 1;

export type NetStatus =
  /** Not in a game on two devices. */
  | 'idle'
  /** Opening the connection to host or join. */
  | 'connecting'
  /** In a room and connected. */
  | 'connected'
  /** In a room, but the connection dropped: trying again. */
  | 'reconnecting';

export interface NetState {
  status: NetStatus;
  /** The room as the server last described it. */
  room: RoomState | null;
  /** Something to tell the person (couldn't connect, no such code, ...). */
  error: string | null;
  /** The last move this device sent was refused and the board was put back. */
  notice: string | null;
}

export interface NetActions {
  host(color: Color | 'random'): void;
  join(code: string): void;
  /**
   * Rejoin the room this device was last in (after a reload). `quiet`: if that game is
   * gone, just forget it without an error.
   */
  resume(opts?: { quiet?: boolean }): boolean;
  savedRoom(): string | null;
  resign(): void;
  draw(action: DrawAction): void;
  rematch(): void;
  leave(): void;
  clearError(): void;
}

export type NetStore = StoreApi<NetState & NetActions>;

export interface NetClientOptions {
  game: GameStore;
  storage: KeyValueStorage | null;
  /** Opens a socket to the game server. */
  connect?: (url: string) => SocketLike;
  /** Where the server is; defaults to this page's host. */
  url?: string;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

const ID_KEY = 'wizard-chess:net-id:v1';
const ROOM_KEY = 'wizard-chess:net-room:v1';

/** A random id for this device. (crypto.randomUUID needs https, which a home network page isn't.) */
function makeId(): string {
  const bytes = new Uint8Array(12);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function defaultServerUrl(base = globalThis.document?.baseURI ?? globalThis.location?.href): string {
  if (!base) return `ws://localhost:5173${NET_PATH}`;
  // Relative to the page, so it also works under a path prefix (Home Assistant ingress).
  const url = pageRelative(NET_PATH, base);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = '';
  url.hash = '';
  return url.href;
}

const MOVE_REFUSALS = new Set(['illegal', 'stale', 'not-your-turn']);

/**
 * The device's side of two-device play. Holds the connection to the server (reconnecting
 * on its own when Wi-Fi blips or a phone wakes up), sends this player's moves, and keeps
 * the game store in step with what the server says.
 *
 * Moves are shown straight away on the device that made them and confirmed by the
 * server a moment later; if the server refuses one, the board is put back to its record.
 */
export function createNetClient(opts: NetClientOptions): NetStore {
  const { game, storage } = opts;
  const connectSocket = opts.connect ?? ((url: string) => new WebSocket(url) as unknown as SocketLike);
  const url = opts.url ?? defaultServerUrl();
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));

  let clientId = storage?.getItem(ID_KEY) ?? '';
  if (!clientId) {
    clientId = makeId();
    storage?.setItem(ID_KEY, clientId);
  }

  let socket: SocketLike | null = null;
  /** What to say once the socket opens: host, or join (also used to come back). */
  let hello: ClientMessage | null = null;
  let retryTimer: unknown = null;
  let attempts = 0;
  /** The ply of a move sent and not yet confirmed. */
  let inFlight: number | null = null;
  /** The server just refused our move: put the board back on the next state. */
  let refused = false;
  let gameId = 0;
  /** Failing to get back into a remembered room isn't worth an error message. */
  let quiet = false;

  const store = createStore<NetState & NetActions>()((set, get) => {
    const send = (m: ClientMessage) => {
      if (socket?.readyState === OPEN) {
        socket.send(JSON.stringify(m));
        return true;
      }
      return false;
    };

    const stopRetry = () => {
      if (retryTimer !== null) clearTimer(retryTimer);
      retryTimer = null;
    };

    const drop = () => {
      stopRetry();
      const s = socket;
      socket = null;
      if (s) {
        s.onopen = s.onmessage = s.onclose = s.onerror = null;
        s.close();
      }
    };

    const forget = (error: string | null) => {
      if (quiet) error = null;
      quiet = false;
      drop();
      hello = null;
      inFlight = null;
      gameId = 0;
      storage?.removeItem(ROOM_KEY);
      set({ status: 'idle', room: null, error, notice: null });
    };

    const scheduleRetry = () => {
      stopRetry();
      const delay = Math.min(5000, 500 * 2 ** attempts++);
      retryTimer = setTimer(() => {
        retryTimer = null;
        open();
      }, delay);
    };

    const sendMyMove = (ply: number, uci: string) => {
      const room = get().room;
      if (!room) return;
      if (send({ t: 'move', gameId: room.gameId, ply, uci })) inFlight = ply;
    };

    const applyState = (state: RoomState) => {
      quiet = false;
      storage?.setItem(ROOM_KEY, state.code);
      hello = { t: 'join', clientId, code: state.code };
      const g = game.getState();
      if (state.gameId !== gameId || g.mode !== 'online' || g.humanColor !== state.you) {
        gameId = state.gameId;
        inFlight = null;
        refused = false;
        game.getState().newGame({ mode: 'online', humanColor: state.you });
      }
      const local = game.getState().history.map((h) => h.lan);
      const rel = compareMoves(local, state.moves);
      if (rel === 'ahead' && !refused && local.length === state.moves.length + 1) {
        // our move hasn't reached the server yet (or was lost in a reconnect): wait, or send it again
        const mine = game.getState().history.at(-1);
        if (inFlight === null && mine?.color === state.you) sendMyMove(mine.ply, mine.lan);
        set({ room: state, status: 'connected' });
        return;
      }
      if (rel !== 'ahead') inFlight = null;
      const notice = refused ? 'That move was not accepted; the board is back as it was.' : null;
      refused = false;
      // only a move or two is played out; a longer catch-up (coming back mid-game) snaps into place
      const animate = rel === 'behind' && state.moves.length - local.length <= 2;
      game.getState().syncOnline(state.moves, state.result, { animate, force: rel === 'ahead' });
      inFlight = null;
      set({ room: state, status: 'connected', error: null, ...(notice ? { notice } : {}) });
    };

    const onMessage = (msg: ServerMessage) => {
      if (msg.t === 'state') {
        attempts = 0;
        applyState(msg.state);
      } else if (msg.t === 'error') {
        if (MOVE_REFUSALS.has(msg.reason) && get().room) {
          refused = true;
          inFlight = null;
          return;
        }
        if (get().room && msg.reason !== 'no-room' && msg.reason !== 'room-full') {
          set({ notice: msg.message });
          return;
        }
        forget(msg.message);
      } else if (msg.t === 'closed') {
        forget(msg.reason === 'replaced' ? 'This game was opened on another tab or device.' : null);
      }
    };

    function open() {
      drop();
      let s: SocketLike;
      try {
        s = connectSocket(url);
      } catch {
        forget('Could not reach the game server on the computer hosting the game.');
        return;
      }
      socket = s;
      let opened = false;
      s.onopen = () => {
        opened = true;
        if (hello) send(hello);
      };
      s.onmessage = (ev) => {
        if (typeof ev.data !== 'string') return;
        try {
          onMessage(JSON.parse(ev.data) as ServerMessage);
        } catch {
          // ignore garbage
        }
      };
      s.onerror = () => {};
      s.onclose = () => {
        if (socket !== s) return;
        socket = null;
        inFlight = null;
        if (get().room) {
          set({ status: 'reconnecting' });
          scheduleRetry();
        } else if (!opened) {
          forget('Could not reach the game server. Is `bun run dev` still running on the computer hosting the game?');
        } else forget('Lost the connection to the game server.');
      };
    }

    // A phone that wakes up (or a laptop lid that opens) reconnects at once.
    globalThis.document?.addEventListener?.('visibilitychange', () => {
      if (globalThis.document.visibilityState !== 'visible') return;
      if (get().status === 'reconnecting' && !socket) {
        attempts = 0;
        open();
      }
    });

    const start = (m: ClientMessage, silent = false) => {
      hello = m;
      quiet = silent;
      attempts = 0;
      set({ status: 'connecting', error: null, notice: null });
      if (socket?.readyState === OPEN) send(m);
      else open();
    };

    return {
      status: 'idle',
      room: null,
      error: null,
      notice: null,

      host(color) {
        start({ t: 'host', clientId, color });
      },
      join(code) {
        start({ t: 'join', clientId, code });
      },
      savedRoom: () => storage?.getItem(ROOM_KEY) ?? null,
      resume(o = {}) {
        const code = get().savedRoom();
        if (!code) return false;
        start({ t: 'join', clientId, code }, !!o.quiet);
        return true;
      },
      resign() {
        const r = get().room;
        if (r) send({ t: 'resign', gameId: r.gameId });
      },
      draw(action) {
        const r = get().room;
        if (r) send({ t: 'draw', gameId: r.gameId, action });
      },
      rematch() {
        const r = get().room;
        if (r) send({ t: 'rematch', gameId: r.gameId });
      },
      leave() {
        send({ t: 'leave' });
        forget(null);
      },
      clearError() {
        set({ error: null, notice: null });
      },
    };
  });

  // This player's moves go to the server as they are made.
  game.getState().subscribeCommits((e) => {
    const room = store.getState().room;
    if (e.kind !== 'move' || !room || game.getState().mode !== 'online' || e.move.color !== room.you) return;
    if (inFlight !== null) return; // one at a time; the rest is sorted out by the next state
    if (socket?.readyState === OPEN) {
      socket.send(JSON.stringify({ t: 'move', gameId: room.gameId, ply: e.move.ply, uci: e.move.lan } satisfies ClientMessage));
      inFlight = e.move.ply;
    }
  });

  return store;
}
