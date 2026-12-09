import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http';
import type { Http2SecureServer } from 'node:http2';
import { networkInterfaces } from 'node:os';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { RoomServer } from '../src/net/RoomServer.ts';
import { NET_PATH, type NetInfo, type ServerMessage } from '../src/net/protocol.ts';

/** IPv4 addresses of this computer on the local network (Wi-Fi, Ethernet). */
export function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push(a.address);
    }
  }
  return sortHomeFirst(out);
}

/** Home networks first (192.168.x, 10.x, 172.16-31.x), VPNs and the like after. */
export function sortHomeFirst(ips: string[]): string[] {
  const rank = (ip: string) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  return [...ips].sort((a, b) => rank(a) - rank(b));
}

export type AnyHttpServer = HttpServer | Http2SecureServer;

/** Answers the HTTP request for {@link NetInfo}. */
export type InfoHandler = (req: IncomingMessage, res: ServerResponse) => void;

/**
 * Two-device play: hangs the room server's WebSocket endpoint off an HTTP server (the
 * Vite dev or preview server, or the standalone production server) and returns the
 * handler for the small info endpoint telling a device which address its friend opens.
 */
export function attachLanPlay(httpServer: AnyHttpServer, info: () => NetInfo | Promise<NetInfo>): InfoHandler {
  const rooms = new RoomServer();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if ((req.url ?? '').split('?')[0] !== NET_PATH) return; // Vite's own hot-reload socket
    wss.handleUpgrade(req, socket, head, (ws) => onSocket(ws));
  });

  // Sweep abandoned rooms, and ping sockets so a phone that went to sleep is noticed.
  const alive = new WeakSet<WebSocket>();
  const timer = setInterval(() => {
    rooms.sweep();
    for (const ws of wss.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, 15_000);
  timer.unref();
  httpServer.once('close', () => clearInterval(timer));

  function onSocket(ws: WebSocket) {
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    const session = rooms.connect({
      send: (msg: ServerMessage) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
      },
      close: () => ws.close(),
    });
    ws.on('message', (data, isBinary) => {
      if (!isBinary) session.receive(data.toString());
    });
    ws.on('close', () => session.disconnect());
    ws.on('error', () => ws.terminate());
  }

  return (_req, res) => {
    Promise.resolve()
      .then(info)
      .then(
        (body) => {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(body));
        },
        () => {
          res.statusCode = 500;
          res.end();
        },
      );
  };
}

export function portOf(httpServer: AnyHttpServer | null, fallback: number | undefined): number {
  const addr = httpServer?.address();
  return addr && typeof addr === 'object' ? addr.port : (fallback ?? 5173);
}
