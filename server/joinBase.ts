/**
 * Where a phone should go to join, when the game runs as a Home Assistant app.
 *
 * The person hosting usually opens the game from the Home Assistant sidebar (ingress),
 * so the page's own address is Home Assistant's, behind its login. Phones instead join
 * on the app's own port, straight on the home network: http://<Home Assistant's IP>:<port>/.
 * The app asks the Supervisor for both: the host's primary IPv4 address and which host
 * port the app's port is mapped to (the user can change or turn it off in the app's
 * Network settings).
 */

export interface JoinTarget {
  joinBase: string | null;
  joinHint?: string;
}

export type FetchJson = (path: string) => Promise<unknown>;

/** The port the server listens on inside the container, as config.yaml declares it. */
export const CONTAINER_PORT = 8099;

const NO_PORT_HINT =
  "Phones can't join yet: in Home Assistant, open this app's Configuration tab and give it a port under Network, then start a new game.";
const NO_IP_HINT =
  'Could not find Home Assistant\'s address on the network. Set "join_url" in this app\'s Configuration tab, for example http://192.168.1.20:8099.';

/** A user-set address, tidied: no trailing slash, http:// assumed. */
export function normalizeJoinUrl(raw: string | undefined | null): string | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  const withScheme = /^https?:\/\//i.test(s) ? s : `http://${s}`;
  try {
    const u = new URL(withScheme);
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

interface AddonInfo {
  data?: { network?: Record<string, number | null> | null };
}
interface NetworkInfo {
  data?: {
    interfaces?: {
      primary?: boolean;
      enabled?: boolean;
      connected?: boolean;
      ipv4?: { address?: string[] } | null;
    }[];
  };
}

/** Asks the Supervisor for Home Assistant's address and this app's host port. */
export async function joinTargetFromSupervisor(get: FetchJson): Promise<JoinTarget> {
  const [self, net] = (await Promise.all([get('/addons/self/info'), get('/network/info')])) as [AddonInfo, NetworkInfo];
  const port = self.data?.network?.[`${CONTAINER_PORT}/tcp`] ?? null;
  if (!port) return { joinBase: null, joinHint: NO_PORT_HINT };

  const ifaces = (net.data?.interfaces ?? []).filter((i) => i.enabled !== false && i.connected !== false);
  ifaces.sort((a, b) => Number(!!b.primary) - Number(!!a.primary));
  for (const iface of ifaces) {
    const cidr = iface.ipv4?.address?.[0];
    if (cidr) return { joinBase: `http://${cidr.split('/')[0]}:${port}` };
  }
  return { joinBase: null, joinHint: NO_IP_HINT };
}

/**
 * The address to hand to phones: the user's own setting first, then what the
 * Supervisor says. Outside Home Assistant (no Supervisor token) this returns null and
 * the page falls back to working it out from the network addresses, as `bun run dev` does.
 */
export async function resolveJoinTarget(opts: {
  joinUrl?: string | null;
  supervisor?: FetchJson | null;
}): Promise<JoinTarget | null> {
  const own = normalizeJoinUrl(opts.joinUrl);
  if (own) return { joinBase: own };
  if (!opts.supervisor) return null;
  try {
    return await joinTargetFromSupervisor(opts.supervisor);
  } catch {
    return { joinBase: null, joinHint: NO_IP_HINT };
  }
}
