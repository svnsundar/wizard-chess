import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const ID = 'virtual:model-manifest';
const RESOLVED = '\0' + ID;

/**
 * Exposes the list of .glb files in public/models as `virtual:model-manifest`, so the
 * AssetRegistry knows which real models exist without probing (no 404s in the console)
 * and dropping a model into the folder needs no code change. The dev server reloads the
 * page when the folder changes.
 */
export function modelManifest(root = process.cwd()): Plugin {
  const dir = join(root, 'public', 'models');
  const list = () => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.glb')).sort() : []);
  return {
    name: 'wizard-chess:model-manifest',
    resolveId: (id) => (id === ID ? RESOLVED : null),
    load: (id) => (id === RESOLVED ? `export default ${JSON.stringify(list())};` : null),
    configureServer(server) {
      server.watcher.add(dir);
      const refresh = (file: string) => {
        if (!file.startsWith(dir) || !file.endsWith('.glb')) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', refresh);
      server.watcher.on('unlink', refresh);
    },
  };
}
