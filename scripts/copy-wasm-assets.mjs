// Copies browser-side WASM payloads from node_modules into public/ so the game never
// needs a CDN: the single-threaded "lite" Stockfish engine, and the Draco and Basis
// (KTX2) decoders used when loading compressed .glb models. Runs after `bun install`.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jobs = [
  ['node_modules/stockfish/bin', 'public/stockfish', ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']],
  ['node_modules/three/examples/jsm/libs/draco', 'public/decoders/draco', ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js']],
  ['node_modules/three/examples/jsm/libs/basis', 'public/decoders/basis', ['basis_transcoder.js', 'basis_transcoder.wasm']],
];

for (const [from, to, files] of jobs) {
  const src = join(root, from);
  if (!existsSync(src)) {
    console.warn(`[copy-wasm-assets] ${from} missing; skipping`);
    continue;
  }
  mkdirSync(join(root, to), { recursive: true });
  for (const f of files) copyFileSync(join(src, f), join(root, to, f));
  console.log(`[copy-wasm-assets] ${files.length} files → ${to}`);
}
