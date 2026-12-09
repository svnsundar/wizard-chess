import { describe, expect, it } from 'vitest';
import { RoomServer, type Session } from './RoomServer';
import type { ClientMessage, RoomState, ServerMessage } from './protocol';

class FakeDevice {
  inbox: ServerMessage[] = [];
  closed = false;
  session: Session;
  constructor(
    server: RoomServer,
    public clientId: string,
  ) {
    this.session = server.connect({ send: (m) => this.inbox.push(m), close: () => (this.closed = true) });
  }
  send(m: ClientMessage) {
    this.session.receive(JSON.stringify(m));
  }
  get state(): RoomState {
    const s = [...this.inbox].reverse().find((m) => m.t === 'state');
    if (!s || s.t !== 'state') throw new Error('no state yet');
    return s.state;
  }
  get lastError() {
    const e = [...this.inbox].reverse().find((m) => m.t === 'error');
    return e?.t === 'error' ? e.reason : null;
  }
  move(uci: string) {
    const st = this.state;
    this.send({ t: 'move', gameId: st.gameId, ply: st.moves.length + 1, uci });
  }
}

function pair(server = new RoomServer({ random: () => 0.1 })) {
  const host = new FakeDevice(server, 'host-device-1');
  host.send({ t: 'host', clientId: host.clientId, color: 'w' });
  const code = host.state.code;
  const guest = new FakeDevice(server, 'guest-device-1');
  guest.send({ t: 'join', clientId: guest.clientId, code });
  return { server, host, guest, code };
}

describe('RoomServer', () => {
  it('hosts a room with a four-letter code and seats the guest on the other side', () => {
    const { host, guest, code } = pair();
    expect(code).toMatch(/^[A-Z]{4}$/);
    expect(host.state.you).toBe('w');
    expect(guest.state.you).toBe('b');
    expect(host.state.seats).toEqual({ w: { taken: true, connected: true }, b: { taken: true, connected: true } });
  });

  it('accepts codes typed in lower case or with spaces', () => {
    const server = new RoomServer({ random: () => 0.1 });
    const host = new FakeDevice(server, 'host-device-1');
    host.send({ t: 'host', clientId: host.clientId, color: 'b' });
    const guest = new FakeDevice(server, 'guest-device-1');
    guest.send({ t: 'join', clientId: guest.clientId, code: ` ${host.state.code.toLowerCase().split('').join(' ')} ` });
    expect(guest.state.you).toBe('w');
  });

  it('checks every move and tells both devices', () => {
    const { host, guest } = pair();
    host.move('e2e4');
    expect(guest.state.moves).toEqual(['e2e4']);
    // black can't move white's pieces, white can't move twice
    host.move('d2d4');
    expect(host.lastError).toBe('not-your-turn');
    guest.move('e2e3');
    expect(guest.lastError).toBe('illegal');
    guest.move('e7e5');
    expect(host.state.moves).toEqual(['e2e4', 'e7e5']);
  });

  it('rejects a move made against an old position and resends the real one', () => {
    const { host, guest } = pair();
    host.move('e2e4');
    guest.send({ t: 'move', gameId: 1, ply: 1, uci: 'e7e5' });
    expect(guest.lastError).toBe('stale');
    expect(guest.state.moves).toEqual(['e2e4']);
  });

  it('refuses moves until the second player has joined', () => {
    const server = new RoomServer();
    const host = new FakeDevice(server, 'host-device-1');
    host.send({ t: 'host', clientId: host.clientId, color: 'w' });
    host.move('e2e4');
    expect(host.lastError).toBe('not-your-turn');
    expect(host.state.moves).toEqual([]);
  });

  it('declares checkmate', () => {
    const { host, guest } = pair();
    for (const [d, m] of [[host, 'f2f3'], [guest, 'e7e5'], [host, 'g2g4'], [guest, 'd8h4']] as const) d.move(m);
    expect(host.state.result).toEqual({ kind: 'checkmate', winner: 'b' });
    host.move('a2a3');
    expect(host.lastError).toBe('illegal');
  });

  it('handles promotion moves', () => {
    const { host, guest } = pair();
    const line = ['h2h4', 'g7g5', 'h4g5', 'h7h6', 'g5h6', 'f8g7', 'h6g7', 'g8f6', 'g7h8n'];
    line.forEach((m, i) => (i % 2 === 0 ? host : guest).move(m));
    expect(guest.state.moves.at(-1)).toBe('g7h8n');
  });

  it('gives a device its seat back after it reconnects', () => {
    const { server, host, guest, code } = pair();
    host.move('e2e4');
    guest.session.disconnect();
    expect(host.state.seats.b).toEqual({ taken: true, connected: false });
    const back = new FakeDevice(server, guest.clientId);
    back.send({ t: 'join', clientId: back.clientId, code });
    expect(back.state.you).toBe('b');
    expect(back.state.moves).toEqual(['e2e4']);
    expect(host.state.seats.b.connected).toBe(true);
  });

  it('a second tab with the same id replaces the first', () => {
    const { server, guest, code } = pair();
    const tab2 = new FakeDevice(server, guest.clientId);
    tab2.send({ t: 'join', clientId: guest.clientId, code });
    expect(guest.closed).toBe(true);
    expect(guest.inbox.at(-1)).toEqual({ t: 'closed', reason: 'replaced' });
    expect(tab2.state.you).toBe('b');
  });

  it('turns a third device away, unless a player has dropped off', () => {
    const { server, guest, code } = pair();
    const third = new FakeDevice(server, 'third-device-1');
    third.send({ t: 'join', clientId: third.clientId, code });
    expect(third.lastError).toBe('room-full');
    guest.session.disconnect();
    third.send({ t: 'join', clientId: third.clientId, code });
    expect(third.state.you).toBe('b');
  });

  it('reports an unknown code', () => {
    const server = new RoomServer();
    const d = new FakeDevice(server, 'some-device-1');
    d.send({ t: 'join', clientId: d.clientId, code: 'ZZZZ' });
    expect(d.lastError).toBe('no-room');
  });

  it('resignation and draws by agreement', () => {
    const { host, guest } = pair();
    host.move('e2e4');
    guest.send({ t: 'draw', gameId: 1, action: 'offer' });
    expect(host.state.drawOffer).toBe('b');
    host.send({ t: 'draw', gameId: 1, action: 'decline' });
    expect(host.state.drawOffer).toBeNull();
    guest.send({ t: 'draw', gameId: 1, action: 'offer' });
    host.send({ t: 'draw', gameId: 1, action: 'accept' });
    expect(guest.state.result).toEqual({ kind: 'draw', reason: 'agreement' });

    const p = pair();
    p.guest.send({ t: 'resign', gameId: 1 });
    expect(p.host.state.result).toEqual({ kind: 'resignation', winner: 'w' });
  });

  it('a move withdraws a pending draw offer', () => {
    const { host, guest } = pair();
    host.send({ t: 'draw', gameId: 1, action: 'offer' });
    host.move('e2e4');
    expect(guest.state.drawOffer).toBeNull();
  });

  it('starts a rematch with sides swapped once both ask', () => {
    const { host, guest } = pair();
    host.send({ t: 'resign', gameId: 1 });
    host.send({ t: 'rematch', gameId: 1 });
    expect(guest.state.rematch).toEqual(['w']);
    guest.send({ t: 'rematch', gameId: 1 });
    expect(host.state).toMatchObject({ gameId: 2, you: 'b', moves: [], result: null, rematch: [] });
    expect(guest.state.you).toBe('w');
    // a message for the old game is stale
    host.send({ t: 'resign', gameId: 1 });
    expect(host.lastError).toBe('stale');
  });

  it('leaving an unfinished game surrenders it and frees the seat', () => {
    const { server, host, guest, code } = pair();
    host.move('e2e4');
    guest.send({ t: 'leave' });
    expect(guest.inbox.at(-1)).toEqual({ t: 'closed', reason: 'left' });
    expect(host.state.result).toEqual({ kind: 'resignation', winner: 'w' });
    expect(host.state.seats.b.taken).toBe(false);
    host.send({ t: 'leave' });
    expect(server.roomCount()).toBe(0);
    const late = new FakeDevice(server, 'late-device-1');
    late.send({ t: 'join', clientId: late.clientId, code });
    expect(late.lastError).toBe('no-room');
  });

  it('sweeps rooms nobody has been connected to for a while', () => {
    let t = 0;
    const server = new RoomServer({ now: () => t, emptyRoomTtlMs: 1000 });
    const { host, guest } = pair(server);
    host.session.disconnect();
    guest.session.disconnect();
    t = 999;
    server.sweep();
    expect(server.roomCount()).toBe(1);
    t = 1000;
    server.sweep();
    expect(server.roomCount()).toBe(0);
  });

  it('ignores malformed messages', () => {
    const server = new RoomServer();
    const d = new FakeDevice(server, 'some-device-1');
    d.session.receive('not json');
    d.session.receive(JSON.stringify({ t: 'move', gameId: 1, ply: 1, uci: 'e2e4; drop' }));
    expect(d.inbox.every((m) => m.t === 'error' && m.reason === 'bad-message')).toBe(true);
  });
});
