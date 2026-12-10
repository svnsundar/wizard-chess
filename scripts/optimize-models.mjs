#!/usr/bin/env node
// Optimizes every .glb in public/models (or the folder given as the first argument):
//   dedupe → weld → simplify to the 30K-triangle LOD0 budget → meshopt compression,
// and writes a ~40% LOD1 next to each model as <name>_lod1.glb. <name>_ultra.glb files
// (full detail for the Full piece detail setting) are only compressed.
// Textures are converted to KTX2 when the KTX-Software `toktx` tool is on PATH.
//
//   bun run optimize-models            # in place, originals backed up to public/models/_src
//   bun run optimize-models -- some/dir
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, weld, simplify, prune, meshopt, getSceneVertexCount } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

const LOD0_MAX_TRIS = 30_000;
const LOD1_RATIO = 0.4;
const dir = process.argv[2] ?? 'public/models';

const hasToktx = (() => {
  try {
    execFileSync('toktx', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

function triangleCount(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      tris += idx ? idx.getCount() / 3 : (prim.getAttribute('POSITION')?.getCount() ?? 0) / 3;
    }
  }
  return Math.round(tris);
}

async function main() {
  if (!existsSync(dir)) {
    console.log(`[optimize-models] ${dir} does not exist; nothing to do`);
    return;
  }
  const files = readdirSync(dir).filter((f) => f.endsWith('.glb') && !f.endsWith('_lod1.glb'));
  // _ultra models are the full-detail versions for Full piece detail: compressed, never simplified
  const isUltra = (f) => f.endsWith('_ultra.glb');
  if (files.length === 0) {
    console.log(`[optimize-models] no .glb files in ${dir} (procedural stand-ins are used until models are added)`);
    return;
  }
  await MeshoptEncoder.ready;
  await MeshoptSimplifier.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptEncoder });

  const backup = join(dir, '_src');
  mkdirSync(backup, { recursive: true });

  for (const file of files) {
    const path = join(dir, file);
    if (!existsSync(join(backup, file))) copyFileSync(path, join(backup, file));
    const doc = await io.read(join(backup, file));
    const before = triangleCount(doc);
    const ratio0 = Math.min(1, LOD0_MAX_TRIS / Math.max(1, before));

    await doc.transform(dedup(), weld(), prune());
    if (isUltra(file)) {
      doc.createExtension(EXTMeshoptCompression).setRequired(true);
      await doc.transform(meshopt({ encoder: MeshoptEncoder }));
      await io.write(path, doc);
      console.log(`[optimize-models] ${file}: ${before} tris kept (full detail)`);
      continue;
    }
    if (ratio0 < 1) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: ratio0, error: 0.001 }));
    const lod0Tris = triangleCount(doc);

    // LOD1 from the LOD0 result.
    const lod1 = await io.readBinary(await io.writeBinary(doc));
    await lod1.transform(simplify({ simplifier: MeshoptSimplifier, ratio: LOD1_RATIO, error: 0.01 }));

    for (const d of [doc, lod1]) {
      d.createExtension(EXTMeshoptCompression).setRequired(true);
      await d.transform(meshopt({ encoder: MeshoptEncoder }));
    }
    await io.write(path, doc);
    const lod1Path = join(dir, `${basename(file, '.glb')}_lod1.glb`);
    await io.write(lod1Path, lod1);

    if (hasToktx) {
      for (const p of [path, lod1Path]) {
        execFileSync('bunx', ['@gltf-transform/cli', 'uastc', p, p], { stdio: 'inherit' });
      }
    }
    console.log(
      `[optimize-models] ${file}: ${before} → ${lod0Tris} tris (LOD1 ${triangleCount(lod1)}), ${getSceneVertexCount(doc.getRoot().listScenes()[0], 'render')} verts`,
    );
  }
  if (!hasToktx) console.log('[optimize-models] toktx not found: textures left as-is (install KTX-Software for KTX2)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
