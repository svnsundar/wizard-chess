import { describe, expect, it } from 'vitest';
import { defaultServerUrl } from '../src/net/netClient.ts';
import { joinTargetFromSupervisor, normalizeJoinUrl, resolveJoinTarget } from './joinBase.ts';
import { sortHomeFirst } from './lanHost.ts';
import { resolveStaticPath } from './static.ts';

const supervisor = (network: Record<string, number | null> | null, interfaces: unknown[]) => async (path: string) =>
  path === '/addons/self/info' ? { data: { network } } : { data: { interfaces } };

describe('where phones join the Home Assistant app', () => {
  it("uses Home Assistant's primary address and the app's host port", async () => {
    const get = supervisor({ '8099/tcp': 8123 + 1 }, [
      { primary: false, enabled: true, connected: true, ipv4: { address: ['10.0.0.5/24'] } },
      { primary: true, enabled: true, connected: true, ipv4: { address: ['192.168.1.20/24'] } },
    ]);
    expect(await joinTargetFromSupervisor(get)).toEqual({ joinBase: 'http://192.168.1.20:8124' });
  });

  it('explains when the port is turned off', async () => {
    const t = await joinTargetFromSupervisor(supervisor({ '8099/tcp': null }, []));
    expect(t.joinBase).toBeNull();
    expect(t.joinHint).toMatch(/port/);
  });

  it("prefers the user's own join_url, tidied", async () => {
    expect(normalizeJoinUrl(' chess.home:8099/ ')).toBe('http://chess.home:8099');
    expect(normalizeJoinUrl('https://x.example/play/')).toBe('https://x.example/play');
    expect(normalizeJoinUrl('')).toBeNull();
    expect(await resolveJoinTarget({ joinUrl: '192.168.1.9:8099', supervisor: () => Promise.reject(new Error()) })).toEqual({
      joinBase: 'http://192.168.1.9:8099',
    });
  });

  it('leaves it to the page outside Home Assistant, and survives a Supervisor error', async () => {
    expect(await resolveJoinTarget({})).toBeNull();
    const t = await resolveJoinTarget({ supervisor: () => Promise.reject(new Error('down')) });
    expect(t?.joinBase).toBeNull();
  });
});

describe('production server', () => {
  it('serves files inside the build folder only', () => {
    expect(resolveStaticPath('/app/dist', '/')).toBe('/app/dist/index.html');
    expect(resolveStaticPath('/app/dist', '/assets/a.js?v=1')).toBe('/app/dist/assets/a.js');
    expect(resolveStaticPath('/app/dist', '/../etc/passwd')).toBe('/app/dist/etc/passwd');
    expect(resolveStaticPath('/app/dist', '/%2e%2e/%2e%2e/etc/passwd')).toBe('/app/dist/etc/passwd');
    expect(resolveStaticPath('/app/dist', '/%E0%A4%A')).toBeNull();
  });

  it('puts home networks first', () => {
    expect(sortHomeFirst(['100.64.0.1', '172.17.0.2', '10.0.0.4', '192.168.1.2'])).toEqual([
      '192.168.1.2',
      '10.0.0.4',
      '172.17.0.2',
      '100.64.0.1',
    ]);
  });
});

describe('game socket address', () => {
  it('follows the page, including under a path prefix', () => {
    expect(defaultServerUrl('http://192.168.1.2:5173/?join=ABCD')).toBe('ws://192.168.1.2:5173/wizard-net');
    expect(defaultServerUrl('https://ha.example/api/hassio_ingress/tok/')).toBe('wss://ha.example/api/hassio_ingress/tok/wizard-net');
  });
});
