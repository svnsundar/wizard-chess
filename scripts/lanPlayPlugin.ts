import type { Logger, Plugin } from 'vite';
import { attachLanPlay, lanAddresses, portOf, type AnyHttpServer } from '../server/lanHost.ts';
import { NET_INFO_PATH } from '../src/net/protocol.ts';

/**
 * Two-device play: hangs a small WebSocket server off the Vite dev (and preview) server,
 * so `bun run dev` on one computer is all it takes. The other device opens this
 * computer's network address in its browser and joins with the room code.
 */
export function lanPlay(): Plugin {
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
      if (server.httpServer) {
        const port = () => portOf(server.httpServer, server.config.server.port);
        server.middlewares.use(NET_INFO_PATH, attachLanPlay(server.httpServer, () => ({ addresses: lanAddresses(), port: port() })));
      }
      announce(server, server.config.server.port);
    },
    configurePreviewServer(server) {
      if (server.httpServer) {
        const port = () => portOf(server.httpServer, server.config.preview.port);
        server.middlewares.use(NET_INFO_PATH, attachLanPlay(server.httpServer, () => ({ addresses: lanAddresses(), port: port() })));
      }
      announce(server, server.config.preview.port);
    },
  };
}
