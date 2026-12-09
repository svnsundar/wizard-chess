import type { Color, GameResult } from '../engine/types.ts';

/**
 * The wire format for two-device play over the local network. One small WebSocket
 * server (run by the Vite dev or preview server on the hosting computer) keeps each
 * game's moves and checks every one with the rules engine; both devices only ever
 * show what it says.
 */

/** Path the WebSocket server listens on, and the prefix of its HTTP endpoint. */
export const NET_PATH = '/wizard-net';
/** HTTP endpoint answering which addresses the other device can reach this computer at. */
export const NET_INFO_PATH = `${NET_PATH}/info`;

/**
 * The same two endpoints relative to the page, for the browser. The production build
 * can be served under a path prefix (Home Assistant ingress), so the page never asks
 * for an absolute path.
 */
export const pageRelative = (path: string, base: string): URL => new URL(path.replace(/^\//, ''), base);

/** Room codes: four letters, leaving out ones easily misread (I, L, O, U, V). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTWXYZ';
export const CODE_LENGTH = 4;

export const normalizeCode = (s: string): string => s.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LENGTH);
export const isValidCode = (s: string): boolean =>
  s.length === CODE_LENGTH && [...s].every((ch) => CODE_ALPHABET.includes(ch));

export type DrawAction = 'offer' | 'accept' | 'decline' | 'cancel';

export type ClientMessage =
  /** Open a new room and take a seat. */
  | { t: 'host'; clientId: string; color: Color | 'random' }
  /** Take the free seat in a room, or come back to your own after a reconnect. */
  | { t: 'join'; clientId: string; code: string }
  /** `ply` is the 1-based index this move will have; `uci` like "e2e4" or "e7e8q". */
  | { t: 'move'; gameId: number; ply: number; uci: string }
  | { t: 'resign'; gameId: number }
  | { t: 'draw'; gameId: number; action: DrawAction }
  /** Ask for another game (colours swap). It starts once both players have asked. */
  | { t: 'rematch'; gameId: number }
  /** Leave the room for good. Leaving an unfinished game surrenders it. */
  | { t: 'leave' };

export interface RoomState {
  code: string;
  /** The seat this device plays. */
  you: Color;
  /** Bumped for each new game in the room (rematches). */
  gameId: number;
  /** Every move so far, in UCI ("e2e4", "e7e8q"). */
  moves: string[];
  result: GameResult | null;
  /** Per seat: is someone sitting there, and are they connected right now. */
  seats: Record<Color, { taken: boolean; connected: boolean }>;
  /** The side that has offered a draw, if any. */
  drawOffer: Color | null;
  /** Sides that have asked for a rematch. */
  rematch: Color[];
}

export type ErrorReason =
  | 'no-room'
  | 'room-full'
  | 'illegal'
  | 'not-your-turn'
  | 'stale'
  | 'not-seated'
  | 'bad-message'
  | 'too-many-rooms';

export type ServerMessage =
  | { t: 'state'; state: RoomState }
  | { t: 'error'; reason: ErrorReason; message: string }
  /** The room is gone for this device (it left, or was replaced by another tab). */
  | { t: 'closed'; reason: 'left' | 'replaced' };

export interface NetInfo {
  /** IPv4 addresses of this computer on the local network. */
  addresses: string[];
  port: number;
  /**
   * Set by the server when it knows better than this page where the other device should
   * go (the Home Assistant app: the page runs inside Home Assistant, but phones join on
   * the app's own port). `null` means there is no such address; `joinHint` says why.
   */
  joinBase?: string | null;
  joinHint?: string;
}

const COLORS = new Set(['w', 'b', 'random']);
const DRAW_ACTIONS = new Set(['offer', 'accept', 'decline', 'cancel']);
const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);
const isId = (s: unknown): s is string => typeof s === 'string' && s.length >= 8 && s.length <= 64;

/** Parse and check a message from a client. Anything malformed comes back as null. */
export function parseClientMessage(raw: string): ClientMessage | null {
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case 'host':
      return isId(o.clientId) && COLORS.has(o.color as string)
        ? { t: 'host', clientId: o.clientId, color: o.color as Color | 'random' }
        : null;
    case 'join':
      return isId(o.clientId) && typeof o.code === 'string' ? { t: 'join', clientId: o.clientId, code: normalizeCode(o.code) } : null;
    case 'move':
      return isInt(o.gameId) && isInt(o.ply) && typeof o.uci === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(o.uci)
        ? { t: 'move', gameId: o.gameId, ply: o.ply, uci: o.uci }
        : null;
    case 'resign':
    case 'rematch':
      return isInt(o.gameId) ? { t: o.t, gameId: o.gameId } : null;
    case 'draw':
      return isInt(o.gameId) && DRAW_ACTIONS.has(o.action as string)
        ? { t: 'draw', gameId: o.gameId, action: o.action as DrawAction }
        : null;
    case 'leave':
      return { t: 'leave' };
    default:
      return null;
  }
}
