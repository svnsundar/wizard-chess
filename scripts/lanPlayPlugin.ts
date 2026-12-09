import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Http2SecureServer } from 'node:http2';
import { networkInterfaces } from 'node:os';
import type { Duplex } from 'node:stream';
import type { Connect, Logger, Plugin } from 'vite';
import { WebSocketServer, type WebSocket } from 'ws';
import { RoomServer } from '../src/net/RoomServer.ts';
import { NET_INFO_PATH, NET_PATH, type NetInfo, type ServerMessage } from '../src/net/protocol.ts';

/** IPv4 addresses of this computer on the local network (Wi-Fi, Ethernet). */
export function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push(a.address);
    }
  }
  // home networks first (192.168.x, 10.x, 172.16-31.x), VPNs and the like after
  const rank = (ip: string) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b));
}

type AnyHttpServer = HttpServer | Http2SecureServer;

/**
 * Two-device play: hangs a small WebSocket server off the Vite dev (and preview) server,
 * so `bun run dev` on one computer is all it takes. The other device opens this
 * computer's network address in its browser and joins with the room code.
 */
export function lanPlay(): Plugin {
  const rooms = new RoomServer();
  let wss: WebSocketServer | null = null;

  const attach = (httpServer: AnyHttpServer | null, middlewares: Connect.Server, port: () => number) => {
    if (!httpServer) return;
    wss ??= new WebSocketServer({ noServer: true, maxPayload: 4096 });
    const server = wss;

    httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      if ((req.url ?? '').split('?')[0] !== NET_PATH) return; // Vite's own hot-reload socket
      server.handleUpgrade(req, socket, head, (ws) => onSocket(ws));
    });

    middlewares.use(NET_INFO_PATH, (_req, res) => {
      const info: NetInfo = { addresses: lanAddresses(), port: port() };
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(info));
    });


    // Sweep abandoned rooms, and ping sockets so a phone that went to sleep is noticed.
    const alive = new WeakSet<WebSocket>();
    const timer = setInterval(() => {
      rooms.sweep();
      for (const ws of server.clients) {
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
  };

  /** After Vite's own list of addresses, say which one the second device should open. */
  const announce = (server: { printUrls(): void; httpServer: AnyHttpServer | null; config: { logger: Logger } }, fallback: number | undefined) => {
    const print = server.printUrls.bind(server);
    server.printUrls = () => {
      print();
      const ip = lanAddresses()[0];
      const log = server.config.logger;
      if (ip) log.info(`  ➜  Two devices: on the other phone, tablet or computer (same Wi-Fi) open http://${ip}:${portOf(server.httpServer, fallback)}/`);
      else log.info('  ➜  Two devices: this computer has no network address, so only this browser can play');
    };
  };

  return {
    name: 'wizard-chess-lan-play',
    configureServer(server) {
      attach(server.httpServer, server.middlewares, () => portOf(server.httpServer, server.config.server.port));
      announce(server, server.config.server.port);
    },
    configurePreviewServer(server) {
      attach(server.httpServer, server.middlewares, () => portOf(server.httpServer, server.config.preview.port));
      announce(server, server.config.preview.port);
    },
  };
}

function portOf(httpServer: AnyHttpServer | null, fallback: number | undefined): number {
  const addr = httpServer?.address();
  return addr && typeof addr === 'object' ? addr.port : (fallback ?? 5173);
}
