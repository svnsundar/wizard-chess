/**
 * The production server: serves the built game (dist/) and runs the two-device room
 * server on the same port. This is what the Home Assistant app runs; `bun run start`
 * runs it locally after `bun run build` and `bun run build:server`.
 *
 * Settings come from the environment: PORT (default 8099), STATIC_DIR (default ./dist)
 * and, inside Home Assistant, the app options in /data/options.json plus the
 * Supervisor API (SUPERVISOR_TOKEN) to find the address phones should join on.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { NET_INFO_PATH, type NetInfo } from '../src/net/protocol.ts';
import { resolveJoinTarget, type FetchJson, type JoinTarget } from './joinBase.ts';
import { attachLanPlay, lanAddresses } from './lanHost.ts';
import { serveStatic } from './static.ts';

const port = Number(process.env.PORT ?? 8099);
const root = resolve(process.env.STATIC_DIR ?? 'dist');
const optionsFile = process.env.OPTIONS_FILE ?? '/data/options.json';
const token = process.env.SUPERVISOR_TOKEN;

function readOptions(): { join_url?: string } {
  try {
    return existsSync(optionsFile) ? (JSON.parse(readFileSync(optionsFile, 'utf8')) as { join_url?: string }) : {};
  } catch (err) {
    console.warn(`Could not read ${optionsFile}:`, err);
    return {};
  }
}

const supervisor: FetchJson | null = token
  ? async (path) => {
      const r = await fetch(`http://supervisor${path}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) throw new Error(`Supervisor ${path}: HTTP ${r.status}`);
      return r.json();
    }
  : null;

// The host's address or port mapping can change while the app runs; look again now and then.
let cached: { at: number; target: Promise<JoinTarget | null> } | null = null;
function joinTarget(): Promise<JoinTarget | null> {
  if (!cached || Date.now() - cached.at > 30_000) {
    cached = { at: Date.now(), target: resolveJoinTarget({ joinUrl: readOptions().join_url, supervisor }) };
  }
  return cached.target;
}

if (!existsSync(resolve(root, 'index.html'))) {
  console.error(`No built game in ${root}. Run \`bun run build\` first, or set STATIC_DIR.`);
  process.exit(1);
}

const files = serveStatic(root);
const server = createServer((req, res) => {
  if ((req.url ?? '').split('?')[0] === NET_INFO_PATH) return info(req, res);
  files(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});
const info = attachLanPlay(server, async (): Promise<NetInfo> => {
  const target = await joinTarget();
  return { addresses: lanAddresses(), port, ...(target ?? {}) };
});

server.listen(port, () => {
  console.log(`Wizard Chess is serving ${root} on port ${port}`);
  joinTarget().then((target) => {
    if (target?.joinBase) console.log(`Phones and other devices join at ${target.joinBase}/`);
    else if (target?.joinHint) console.log(target.joinHint);
    else for (const ip of lanAddresses()) console.log(`Other devices on the network: http://${ip}:${port}/`);
  });
});

const stop = () => {
  server.close(() => process.exit(0));
  server.closeAllConnections(); // open game sockets would otherwise hold the close up
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
