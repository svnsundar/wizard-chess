import { describe, expect, it } from 'vitest';
import { createGameStore, type CommitEvent } from '../engine/gameStore';
import { memoryStorage, type KeyValueStorage } from '../engine/persistence';
import type { MoveInput } from '../engine/types';
import { createNetClient, type SocketLike } from './netClient';
import { RoomServer, type Session } from './RoomServer';

const mv = (from: string, to: string) => ({ from, to }) as MoveInput;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** A pretend network: sockets that talk to a real RoomServer, delivering asynchronously. */
class Wire {
  server = new RoomServer({ random: () => 0.3 });
  sockets: FakeSocket[] = [];
  reachable = true;
  connect = (_url: string) => {
    const s = new FakeSocket(this);
    this.sockets.push(s);
    return s;
  };
}

class FakeSocket implements SocketLike {
  readyState = 0;
  onopen: SocketLike['onopen'] = null;
  onmessage: SocketLike['onmessage'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;
  private session: Session | null = null;
  constructor(wire: Wire) {
    queueMicrotask(() => {
      if (this.readyState !== 0) return;
      if (!wire.reachable) return this.serverClose();
      this.readyState = 1;
      this.session = wire.server.connect({
        send: (m) => queueMicrotask(() => this.readyState === 1 && this.onmessage?.({ data: JSON.stringify(m) })),
        close: () => this.serverClose(),
      });
      this.onopen?.({});
    });
  }
  send(data: string) {
    if (this.readyState !== 1) throw new Error('not open');
    queueMicrotask(() => this.session?.receive(data));
  }
  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    // like a real socket, anything already sent arrives before the close
    queueMicrotask(() => this.session?.disconnect());
  }
  /** The connection drops from the network side (Wi-Fi blip, server restart...). */
  serverClose() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.session?.disconnect();
    queueMicrotask(() => this.onclose?.({}));
  }
}

function device(wire: Wire, storage: KeyValueStorage = memoryStorage()) {
  const game = createGameStore({ storage });
  const timers: (() => void)[] = [];
  const mine: FakeSocket[] = [];
  const net = createNetClient({
    game,
    storage,
    connect: (url) => {
      const s = wire.connect(url);
      mine.push(s);
      return s;
    },
    url: 'ws://test/wizard-net',
    setTimer: (fn) => timers.push(fn),
    clearTimer: () => timers.splice(0),
  });
  const events: CommitEvent[] = [];
  game.getState().subscribeCommits((e) => events.push(e));
  const runTimers = () => timers.splice(0).forEach((f) => f());
  return { game, net, storage, events, runTimers, socket: () => mine.at(-1)! };
}

async function settle() {
  for (let i = 0; i < 5; i++) await tick();
}

async function twoDevices() {
  const wire = new Wire();
  const mac = device(wire);
  mac.net.getState().host('w');
  await settle();
  const code = mac.net.getState().room!.code;
  const phone = device(wire);
  phone.net.getState().join(code);
  await settle();
  return { wire, mac, phone, code };
}

describe('two-device play', () => {
  it('seats each device on its own side', async () => {
    const { mac, phone } = await twoDevices();
    expect(mac.game.getState()).toMatchObject({ mode: 'online', humanColor: 'w' });
    expect(phone.game.getState()).toMatchObject({ mode: 'online', humanColor: 'b' });
    expect(mac.net.getState().room!.seats.b).toEqual({ taken: true, connected: true });
    expect(phone.game.getState().isHumanTurn()).toBe(false);
  });

  it("plays each move on the other device too, as an animated move", async () => {
    const { mac, phone } = await twoDevices();
    expect(mac.game.getState().tryMove(mv('e2', 'e4'))).not.toBeNull();
    await settle();
    expect(phone.game.getState().history.map((h) => h.san)).toEqual(['e4']);
    expect(phone.events.at(-1)).toMatchObject({ kind: 'move', move: { san: 'e4' } });
    expect(phone.game.getState().tryMove(mv('e7', 'e5'))).not.toBeNull();
    await settle();
    expect(mac.game.getState().history.map((h) => h.san)).toEqual(['e4', 'e5']);
    expect(mac.game.getState().isHumanTurn()).toBe(true);
  });

  it('a move made while the connection is down is sent once it is back', async () => {
    const { mac, phone, wire } = await twoDevices();
    wire.reachable = false;
    mac.socket().serverClose();
    await settle();
    expect(mac.net.getState().status).toBe('reconnecting');
    expect(phone.net.getState().room!.seats.w.connected).toBe(false);
    mac.game.getState().tryMove(mv('d2', 'd4'));
    await settle();
    expect(phone.game.getState().history).toHaveLength(0);
    wire.reachable = true;
    mac.runTimers();
    await settle();
    expect(mac.net.getState().status).toBe('connected');
    expect(phone.game.getState().history.map((h) => h.san)).toEqual(['d4']);
  });

  it('comes back to the game after the page is reloaded', async () => {
    const { mac, phone, wire } = await twoDevices();
    for (const [d, f, t] of [[mac, 'e2', 'e4'], [phone, 'e7', 'e5'], [mac, 'g1', 'f3']] as const) {
      d.game.getState().tryMove(mv(f, t));
      await settle();
    }
    phone.socket().close(); // the tab goes away
    const reloaded = device(wire, phone.storage);
    expect(reloaded.net.getState().savedRoom()).toBe(mac.net.getState().room!.code);
    reloaded.net.getState().resume();
    await settle();
    expect(reloaded.game.getState().humanColor).toBe('b');
    expect(reloaded.game.getState().history.map((h) => h.san)).toEqual(['e4', 'e5', 'Nf3']);
    // three moves at once snap into place rather than playing out
    expect(reloaded.events.filter((e) => e.kind === 'move')).toHaveLength(0);
  });

  it('puts the board back when the server refuses a move', async () => {
    const { mac, phone } = await twoDevices();
    // the phone sneaks a move onto its board out of turn (as if it had a stale view)
    phone.game.getState().syncOnline(['e2e4'], null);
    phone.game.getState().tryMove(mv('e7', 'e5'));
    await settle();
    expect(phone.game.getState().history).toHaveLength(0);
    expect(phone.net.getState().notice).toMatch(/not accepted/);
    expect(mac.game.getState().history).toHaveLength(0);
  });

  it('surrender, and a rematch with the sides swapped', async () => {
    const { mac, phone } = await twoDevices();
    phone.net.getState().resign();
    await settle();
    expect(mac.game.getState().result).toEqual({ kind: 'resignation', winner: 'w' });
    expect(phone.game.getState().result).toEqual({ kind: 'resignation', winner: 'w' });
    mac.net.getState().rematch();
    phone.net.getState().rematch();
    await settle();
    expect(mac.game.getState()).toMatchObject({ humanColor: 'b', result: null });
    expect(phone.game.getState()).toMatchObject({ humanColor: 'w', result: null });
    expect(phone.game.getState().isHumanTurn()).toBe(true);
  });

  it('draw offers go both ways', async () => {
    const { mac, phone } = await twoDevices();
    mac.net.getState().draw('offer');
    await settle();
    expect(phone.net.getState().room!.drawOffer).toBe('w');
    phone.net.getState().draw('accept');
    await settle();
    expect(mac.game.getState().result).toEqual({ kind: 'draw', reason: 'agreement' });
  });

  it('says so when the code is wrong or the server is not there', async () => {
    const wire = new Wire();
    const d = device(wire);
    d.net.getState().join('QQQQ');
    await settle();
    expect(d.net.getState()).toMatchObject({ status: 'idle', room: null });
    expect(d.net.getState().error).toMatch(/no game with the code QQQQ/);
    wire.reachable = false;
    d.net.getState().host('w');
    await settle();
    expect(d.net.getState().status).toBe('idle');
    expect(d.net.getState().error).toMatch(/Could not reach/);
  });

  it('leaving forgets the room on this device', async () => {
    const { phone, mac } = await twoDevices();
    phone.net.getState().leave();
    await settle();
    expect(phone.net.getState()).toMatchObject({ status: 'idle', room: null });
    expect(phone.net.getState().savedRoom()).toBeNull();
    expect(mac.net.getState().room!.seats.b.taken).toBe(false);
  });

  it('does not touch the saved single-device game', async () => {
    const wire = new Wire();
    const storage = memoryStorage();
    const g = createGameStore({ storage });
    g.getState().newGame({ mode: 'local' });
    g.getState().tryMove(mv('e2', 'e4'));
    const before = storage.getItem('wizard-chess:autosave:v1');
    const d = device(wire, storage);
    d.net.getState().host('b');
    await settle();
    expect(storage.getItem('wizard-chess:autosave:v1')).toBe(before);
  });
});
