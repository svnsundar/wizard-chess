/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { modelManifest } from './scripts/modelManifestPlugin';

export default defineConfig({
  plugins: [react(), modelManifest()],
  server: { host: true, port: 5173 },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
