# Piece models

Drop real models here and reload: no code changes needed. Until a file exists, the game
uses its built-in procedural stand-in for that piece.

## File names

`{white|black}_{pawn|rook|knight|bishop|queen|king}.glb`, for example `black_knight.glb`.

Optional extras for the same piece:

- `…_lod1.glb`: a lighter version (about 40% of the triangles) drawn when the piece is far
  from the camera. `bun run optimize-models` makes this for you.
- `…_ultra.glb`: a full-detail version, drawn for every piece when Settings → Piece detail is
  Full (downloaded only then). `bun run optimize-models` compresses it but never
  simplifies it.
- `…_fractured.glb`: the same model pre-split into 20–40 chunks, used when the piece is
  shattered by a capture. Without it, the game fractures the model itself (Phase 6).

## How to author them

- **Facing:** the piece looks toward **-Z** (toward the enemy), **+Y** up. White and black
  files both face -Z; the game turns black's pieces around.
- **Size and position do not matter:** each model is scaled to the stand-in's height,
  centred on its square and set on the board. A squat model is scaled down further so it
  never spills over its square. Keep the plinth / slab as part of the model.
- **Surface:** a mesh with UVs keeps its own material. A bare mesh with no UVs (a converted
  3D-print file, say) is given the side's limestone or basalt, like the stand-ins, with
  smooth normals rebuilt, so plain untextured models fit straight in.
- **Size hint (optional):** set `fitScale` in the glTF scene's extras (for example
  `{ "fitScale": 0.75 }`) to shrink or grow the fitted model, as the current pawns do.
- **Glowing parts:** name a mesh or its material with `eye`, `glow`, `gem`, `visor`, `rune`
  or `ember` (any case) and it glows amber (white) or ember red (black), brightening when
  the piece is selected or attacking.
- **Animation (optional):** clips named `idle`, `walk`, `attack`, `hit` and `die` are played
  through an AnimationMixer. Without them the game moves the statue procedurally.
- **Budget:** at most 30K triangles. Compressed glTF is supported: meshopt, Draco and KTX2
  textures.

## Optimizing

```
bun run optimize-models
```

dedupes, welds, simplifies to the 30K budget, writes `_lod1` versions and meshopt-compresses
everything (originals are kept in `public/models/_src`). Textures become KTX2 if the
KTX-Software `toktx` tool is installed.

## Current set

The `white_*` and `black_*` files here are a wizard-statue set converted from a 3D-print
file for personal use (not openly licensed: do not redistribute). Delete them to go back
to the stand-ins.
