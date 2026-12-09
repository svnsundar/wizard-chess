/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { lanPlay } from './scripts/lanPlayPlugin.ts';
import { modelManifest } from './scripts/modelManifestPlugin.ts';

export default defineConfig({
  plugins: [react(), modelManifest(), lanPlay()],
  // Relative asset paths in the build, so it also runs under a path prefix (the Home
  // Assistant app's sidebar page is served from /api/hassio_ingress/<token>/). The dev
  // server treats this as '/'.
  base: './',
  // host: true so other devices on the home network can open the game (two-device play)
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: {
    // three.js (~900 kB) loads up front; Rapier (~2.2 MB, its wasm inlined) loads lazily
    chunkSizeWarningLimit: 2300,
    // three.js and friends change rarely: keep them in their own long-cached chunks
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/, priority: 30 },
            { name: 'r3f', test: /node_modules[\\/](@react-three|postprocessing|three-stdlib|three-mesh-bvh|n8ao|maath|troika|camera-controls|@monogrid|stats)/, priority: 20 },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|zustand|use-sync-external-store|its-fine|react-reconciler|suspend-react)[\\/]/, priority: 20 },
            { name: 'game-libs', test: /node_modules[\\/](gsap|chess\.js)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
