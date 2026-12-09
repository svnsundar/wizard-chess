import { GameController } from '../engine/GameController.ts';
import { opposite, type Color, type GameResult } from '../engine/types.ts';
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  isValidCode,
  parseClientMessage,
  type ClientMessage,
  type ErrorReason,
  type RoomState,
  type ServerMessage,
} from './protocol.ts';

/** One open connection from a device (a WebSocket, or a fake in the tests). */
export interface Connection {
  send(msg: ServerMessage): void;
  close(): void;
}

interface Seat {
  clientId: string;
  conn: Connection | null;
}

interface Room {
  code: string;
  gameId: number;
  game: GameController;
  result: GameResult | null;
  seats: Record<Color, Seat | null>;
  drawOffer: Color | null;
  rematch: Set<Color>;
  /** When the last connected player dropped; the room is swept a while after. */
  emptySince: number | null;
}

export interface RoomServerOptions {
  now?: () => number;
  random?: () => number;
  /** How long a room with nobody connected is kept for them to come back. */
  emptyRoomTtlMs?: number;
  maxRooms?: number;
}

export interface Session {
  /** A raw text frame from the device. */
  receive(raw: string): void;
  /** The connection dropped (not a deliberate leave: the seat is kept). */
  disconnect(): void;
}

const resultFromBoard = (game: GameController): GameResult | null => {
  const s = game.status();
  if (s.checkmate && s.winner) return { kind: 'checkmate', winner: s.winner };
  if (s.draw && s.drawReason) return { kind: 'draw', reason: s.drawReason };
  return null;
};

/**
 * The referee for games played across two devices: it hands out rooms, seats players,
 * checks every move with the rules engine and tells both devices what the game looks
 * like after each change. It knows nothing about sockets, so it can be tested alone.
 *
 * Reconnects: a seat belongs to a client id (kept in the device's local storage), so a
 * device that drops off and comes back, or reloads the page, gets its seat back. If a
 * player's seat is empty because they are disconnected, another device may take it
 * (a phone whose storage was cleared can still get back into the game).
 */
export class RoomServer {
  private rooms = new Map<string, Room>();
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly ttl: number;
  private readonly maxRooms: number;

  constructor(opts: RoomServerOptions = {}) {
    this.now = opts.now ?? (() => Date.now());
    this.random = opts.random ?? Math.random;
    this.ttl = opts.emptyRoomTtlMs ?? 30 * 60_000;
    this.maxRooms = opts.maxRooms ?? 50;
  }

  roomCount(): number {
    return this.rooms.size;
  }

  connect(conn: Connection): Session {
    // What this connection is attached to, if anything.
    let at: { code: string; clientId: string } | null = null;

    const error = (reason: ErrorReason, message: string) => conn.send({ t: 'error', reason, message });

    const seatOf = (room: Room, clientId: string): Color | null =>
      room.seats.w?.clientId === clientId ? 'w' : room.seats.b?.clientId === clientId ? 'b' : null;

    const current = (): { room: Room; color: Color } | null => {
      if (!at) return null;
      const room = this.rooms.get(at.code);
      if (!room) return null;
      const color = seatOf(room, at.clientId);
      if (!color || room.seats[color]?.conn !== conn) return null;
      return { room, color };
    };

    /** Let go of the seat this connection holds (without leaving the room). */
    const detach = () => {
      const c = current();
      at = null;
      if (!c) return;
      const seat = c.room.seats[c.color];
      if (seat) seat.conn = null;
      this.touch(c.room);
      this.broadcast(c.room);
    };

    const sit = (room: Room, color: Color, clientId: string) => {
      const old = room.seats[color];
      if (old?.conn && old.conn !== conn) {
        old.conn.send({ t: 'closed', reason: 'replaced' });
        old.conn.close();
      }
      room.seats[color] = { clientId, conn };
      at = { code: room.code, clientId };
      this.touch(room);
      this.broadcast(room);
    };

    const handle = (m: ClientMessage) => {
      if (m.t === 'host') {
        detach();
        if (this.rooms.size >= this.maxRooms) this.sweep(true);
        if (this.rooms.size >= this.maxRooms) return error('too-many-rooms', 'Too many games are open on this computer.');
        const room = this.createRoom();
        const color: Color = m.color === 'random' ? (this.random() < 0.5 ? 'w' : 'b') : m.color;
        sit(room, color, m.clientId);
        return;
      }
      if (m.t === 'join') {
        const room = isValidCode(m.code) ? this.rooms.get(m.code) : undefined;
        if (!room) return error('no-room', `There is no game with the code ${m.code || '(blank)'}.`);
        if (at && (at.code !== room.code || at.clientId !== m.clientId)) detach();
        const mine = seatOf(room, m.clientId);
        const free = (['w', 'b'] as const).find((c) => !room.seats[c]);
        // Only a seat whose player has dropped off can be taken over by another device.
        const orphan = (['w', 'b'] as const).find((c) => room.seats[c] && !room.seats[c]!.conn);
        const color = mine ?? free ?? orphan;
        if (!color) return error('room-full', 'Both players are already in that game.');
        sit(room, color, m.clientId);
        return;
      }
      if (m.t === 'leave') {
        const c = current();
        at = null;
        if (!c) return;
        const { room, color } = c;
        if (!room.result && room.seats[opposite(color)] && room.game.history().length > 0) {
          room.result = { kind: 'resignation', winner: opposite(color) };
        }
        room.seats[color] = null;
        room.rematch.clear();
        room.drawOffer = null;
        conn.send({ t: 'closed', reason: 'left' });
        if (!room.seats.w && !room.seats.b) this.rooms.delete(room.code);
        else {
          this.touch(room);
          this.broadcast(room);
        }
        return;
      }

      const c = current();
      if (!c) return error('not-seated', 'This device is not in a game.');
      const { room, color } = c;
      if (m.gameId !== room.gameId) {
        error('stale', 'That was for an earlier game.');
        return this.sendState(room, color);
      }

      switch (m.t) {
        case 'move': {
          const reject = (reason: ErrorReason, message: string) => {
            error(reason, message);
            this.sendState(room, color);
          };
          if (room.result) return reject('illegal', 'The game is over.');
          if (!room.seats[opposite(color)]) return reject('not-your-turn', 'Waiting for your friend to join.');
          if (m.ply !== room.game.history().length + 1) return reject('stale', 'The board had moved on.');
          if (room.game.turn() !== color) return reject('not-your-turn', "It is not your move.");
          if (!room.game.moveNotation(m.uci)) return reject('illegal', `${m.uci} is not a legal move.`);
          room.drawOffer = null;
          room.result = resultFromBoard(room.game);
          this.broadcast(room);
          return;
        }
        case 'resign':
          if (room.result) return;
          room.result = { kind: 'resignation', winner: opposite(color) };
          room.drawOffer = null;
          this.broadcast(room);
          return;
        case 'draw': {
          if (room.result) return;
          const theirs = room.drawOffer === opposite(color);
          if ((m.action === 'offer' && theirs) || (m.action === 'accept' && theirs)) {
            room.result = { kind: 'draw', reason: 'agreement' };
            room.drawOffer = null;
          } else if (m.action === 'offer') room.drawOffer = color;
          else if (m.action === 'decline' && theirs) room.drawOffer = null;
          else if (m.action === 'cancel' && room.drawOffer === color) room.drawOffer = null;
          else return;
          this.broadcast(room);
          return;
        }
        case 'rematch': {
          if (!room.result) return;
          room.rematch.add(color);
          if (room.rematch.size === 2) {
            // a new game, sides swapped
            room.gameId++;
            room.game.reset();
            room.result = null;
            room.drawOffer = null;
            room.rematch.clear();
            room.seats = { w: room.seats.b, b: room.seats.w };
          }
          this.broadcast(room);
          return;
        }
      }
    };

    return {
      receive: (raw) => {
        const m = parseClientMessage(raw);
        if (!m) return error('bad-message', 'The game did not understand that.');
        handle(m);
      },
      disconnect: () => detach(),
    };
  }

  /** Drop rooms nobody has been connected to for a while (or, under pressure, at all). */
  sweep(force = false): void {
    const t = this.now();
    for (const [code, room] of this.rooms) {
      if (room.emptySince !== null && (force || t - room.emptySince >= this.ttl)) this.rooms.delete(code);
    }
  }

  /** The room as one seat sees it (debug / tests). */
  stateFor(code: string, color: Color): RoomState | null {
    const room = this.rooms.get(code);
    return room ? this.view(room, color) : null;
  }

  // ---------------------------------------------------------------- internals

  private createRoom(): Room {
    let code = '';
    do {
      code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[Math.floor(this.random() * CODE_ALPHABET.length)]).join('');
    } while (this.rooms.has(code));
    const room: Room = {
      code,
      gameId: 1,
      game: new GameController(),
      result: null,
      seats: { w: null, b: null },
      drawOffer: null,
      rematch: new Set(),
      emptySince: null,
    };
    this.rooms.set(code, room);
    return room;
  }

  private touch(room: Room) {
    const anyone = !!(room.seats.w?.conn || room.seats.b?.conn);
    room.emptySince = anyone ? null : (room.emptySince ?? this.now());
  }

  private view(room: Room, you: Color): RoomState {
    const seat = (c: Color) => ({ taken: !!room.seats[c], connected: !!room.seats[c]?.conn });
    return {
      code: room.code,
      you,
      gameId: room.gameId,
      moves: room.game.history().map((h) => h.lan),
      result: room.result,
      seats: { w: seat('w'), b: seat('b') },
      drawOffer: room.drawOffer,
      rematch: [...room.rematch],
    };
  }

  private sendState(room: Room, color: Color) {
    room.seats[color]?.conn?.send({ t: 'state', state: this.view(room, color) });
  }

  private broadcast(room: Room) {
    this.sendState(room, 'w');
    this.sendState(room, 'b');
  }
}
