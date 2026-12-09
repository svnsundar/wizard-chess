# Build prompt: premium 3D wizard's chess for the browser

Paste everything below the line into Claude Code, run from this folder.

---

# Build a premium, cinematic 3D wizard's chess game for the browser

A personal project: a game for my daughter to play against me or the computer.

## References (look at these first)
- `references/ui-mockup.jpg`: the target look of the full game screen: camera angle, environment,
  board, lighting, and the HUD layout. Match its composition and mood closely.
- `references/piece-sheet.jpg`: the target design of every piece for both sides. Match the
  silhouettes, armor, weapons and materials.

Before writing any code, open both images and describe back what you see. Then inspect the
workspace and propose the exact folder structure and package list. Wait for my OK before you
install anything.

## Vision
Giant enchanted stone statues fight a game of chess in a torch-lit underground hall. The pieces
are alive: they move with deliberate weight, take command of their squares and violently
destroy captured pieces, smashing them or knocking them off the board. Pieces never just
disappear. It should feel heavy, dangerous and cinematic, with AAA-indie polish, running at
60fps on a modern laptop.

## Architecture principles (non-negotiable)
- **Rules are the source of truth.** chess.js owns the board state, legal moves, castling,
  en passant, promotion, check, mate, stalemate, draws and FEN/PGN. The 3D scene only
  *displays* that state.
- **Strict decoupling.** A move is committed to the rules engine first, then sent as a
  command to an `AnimationDirector` queue. Animation bugs, skips or interruptions must never
  corrupt the game state. After every sequence, the scene reconciles itself against the
  rules engine's board (snapping any piece that is out of place).
- **State-machine director.** Each move runs through explicit phases: `select → anticipate →
  turn → travel → (brace → strike → impact → shatter/knockback) → claim → settle`. Each
  phase can be skipped, sped up or resolved instantly.
- **Instant mode.** An animation speed setting (0.5x–2x) plus an "Instant moves" toggle for
  quick play. Click or Space skips the current sequence.
- **Tests.** Vitest unit tests for the game controller: castling (both sides), en passant,
  promotion to every piece, check, checkmate, stalemate, undo, and FEN save/restore. Also
  test that the director's final scene state always matches the rules engine.

## Tech stack
- Vite + React + TypeScript (strict), Vitest
- Three.js via React Three Fiber + drei
- @react-three/postprocessing: N8AO/SSAO, bloom (for fire, runes and glowing eyes only),
  depth of field, vignette, subtle film grain, ACES tone mapping
- @react-three/rapier for debris physics
- chess.js for rules; Stockfish WASM in a Web Worker for the AI
- GSAP timelines inside the director's phases
- Zustand with separate `gameStore` (rules) and `sceneStore` (animation/UI) slices
- Synthesized Web Audio for all sound by default (no external audio URLs needed)
- glTF assets compressed with meshopt or Draco and KTX2 textures, via a gltf-transform script

## Environment (match ui-mockup.jpg)
- Vaulted stone dungeon hall: rows of round arches and thick pillars on both sides, a corridor
  vanishing into blue-grey fog behind the far side of the board
- Iron braziers and wall torches with animated fire (flipbook or shader flames), warm flickering
  point lights, embers drifting upward, dust motes floating in the light shafts
- Low ground fog, cool moonlit fill against warm firelight, soft shadows and strong contact
  shadows under pieces
- Board: large cracked and worn marble tiles (cream and charcoal), set in a wide, raised stone
  border carved with runes. Rank/file runes along the near edge glow amber
- Selected square: animated gold corner brackets (as in the mockup), with soft glowing runes on
  legal target squares. Capture targets get a distinct ember-red rune

## Pieces (match piece-sheet.jpg)
Realistic sculpted medieval statues on round plinths carved with runes. The knight stands on a
broken rectangular slab.

White side: pale weathered limestone with chips, cracks and grime in crevices.
- Pawn: foot soldier in kettle helm and mail, spear and round shield
- Rook: square castle tower with crenellations, an arched door and a small sentry on top
- Knight: armored rider on a rearing horse, lance raised, kite shield
- Bishop: robed cleric in a tall mitre, ornate crozier in one hand and a book in the other
- Queen: crowned queen in a long gown and cape, sword in one hand and a scepter in the other
- King: bearded crowned king in a heavy cloak, hands resting on a planted greatsword

Black side: dark volcanic basalt or obsidian, same roles but more menacing:
- Pawn: horned helm, halberd. Rook: darker, riveted tower with a horned sentry
- Knight: spiked barding and an axe. Bishop: hooded, faceless, with a jagged crozier
- Queen: spiked pauldrons and crown, mace-headed scepter. King: spiked armor and crown

Eyes, visor slits and gems glow faintly (emissive + bloom): amber for white, ember red for black.
The glow gets brighter when a piece is selected or attacking.

### Asset pipeline (important)
Sculpted figures at this level of detail cannot be built from primitives in code. So:
1. Build an `AssetRegistry` that loads `public/models/{white|black}_{pawn|rook|knight|bishop|queen|king}.glb`
   and an optional `..._fractured.glb` (the same model pre-split into 20–40 chunks).
2. Until the real models exist, generate good-quality procedural stand-ins (LatheGeometry,
   extruded and beveled shapes, gothic plinths, PBR stone with normal and roughness variation)
   that match each silhouette from the sheet as closely as possible. Swapping in the real GLBs
   must need no code changes.
3. If a GLB has no fractured version, fracture it at load time (Voronoi or convex split, cached).
4. If a GLB has animation clips named `idle`, `walk`, `attack`, `hit`, `die`, play them through
   AnimationMixer. Otherwise use the procedural rigid-statue choreography below.
5. Budget: at most 30K triangles per piece at LOD0, plus an LOD1 at about 40%. Share materials
   and textures between pieces of the same side, and instance the pawns.
6. Add `scripts/optimize-models.mjs` (gltf-transform: dedupe, weld, simplify, meshopt, KTX2).

## Choreography: the heart of the game

### Selection and hover
- Hover: the piece shifts its weight slightly, its eyes brighten, and a faint grinding sound plays
- Select: the piece rises a little on its plinth, legal squares light up, and the camera eases
  gently toward the action without disorienting the player

### Normal move
1. Anticipate: dust sifts off the piece, it rocks back slightly (0.2s)
2. Turn heavily to face the destination
3. Travel with weight and real acceleration and deceleration. Statues advance in heavy, rocking
   "stone strides" (tilt, lift, thud) or grinding stone-on-stone slides. Each footfall leaves a
   dust puff and a slight camera micro-shake. Rooks stomp and make the board tremble
4. Knights: the horse rears, then leaps in a high arc along the L-path and lands with screen
   shake and a ring of dust
5. Settle with a small overshoot, then turn back to face the enemy

### Captures: one unique attack per attacker
- Pawn: spear thrust (white) or overhead halberd chop (black)
- Rook: the tower tips forward and crushes the target
- Knight: the horse rears, the rider brings the lance or axe down, hooves slam
- Bishop: crozier slam into the ground and a burst of light shockwave
- Queen: spinning sword slash, then a scepter strike
- King: two-handed greatsword cleave

Every capture: the attacker stops one step short, the defender braces or stands its ground,
and the strike lands with about 80ms of hit-stop, camera shake, sparks and dust, and a deep
crunch. Then one of these outcomes, chosen to suit the blow:
- **Shatter:** the defender swaps to its fractured mesh, and the chunks become Rapier bodies
  pushed away from the hit. They tumble, scatter, then sink into the board and fade
- **Knockback:** the defender topples backward, is dragged and scraped off the board edge, and
  breaks apart in the darkness beyond

The attacker then strides into the square. Dust lingers in the firelight.

### Special moves and game end
- Castling: king and rook move together in one coordinated sequence
- Promotion: a promotion picker appears; the pawn cracks, light bursts from the seams, and it
  re-forms as the chosen piece
- Check: banner "Check", the threatened king's eyes flare, the lighting shifts ominous red,
  low rumble, slight camera push-in
- Checkmate: a dramatic close camera. The attacker delivers a decisive finishing strike; the
  king's crown cracks, the sword falls, the king crumbles to its knees and breaks apart. The
  camera slowly orbits, then a post-game summary appears (result, move count, captures,
  PGN copy button) with Rematch and New Game buttons
- Resignation and draws get their own short, quieter ending: the king lays down its sword

### Camera presets
- **Player perspective** (default, as in the mockup), **Isometric**, **Top-down tactical**,
  and **Cinematic/broadcast** (a slow drifting, low-angle view)
- Limited orbit and zoom with smooth easing between presets
- Cinematic captures (setting): on captures, cut to a low dramatic angle with shallow depth of
  field, then ease back to the current preset

## HUD (match ui-mockup.jpg)
Dark navy glass panels with thin gold borders, a small-caps serif for titles and a clean sans
for body text. Keep it minimal so the board is the star.
- Top bar: crown crest and game title with a status subtitle on the left; a turn pill, the game
  clock and an opponent pill (e.g. "AI: Master") in the center; a camera preset switcher on the
  right
- Center banner for announcements: "New game: white vs. black / Make your first move",
  "Check", "Checkmate"
- Left: Move History panel (numbered SAN, scrolls) and a Captured Pieces tray showing small
  rubble icons of each captured piece type
- Right: Match Overview panel (board status, pieces remaining, e.g. "32 / 32")
- Bottom dock: game mode (vs AI / local pass-and-play), difficulty, animation speed with an
  Instant toggle, Undo, Hint, New Game, Surrender, Settings
- Settings: graphics quality (Low/Med/High/Ultra), cinematic captures, music and SFX volume,
  mute, voice commands on or off
- Title screen: slow camera fly-through of the hall with dormant, dust-covered pieces;
  "Begin" wakes them in a ripple across the board

## Family-friendly extras
- AI levels from **Apprentice** (Stockfish skill 0, shallow depth, occasional deliberate
  mistakes so a child can win) through Casual and Tactical to **Master**
- **Hint** button: the suggested piece glows and its best target square pulses
- **Undo** is always available against the AI
- Optional **"Show me how it moves"**: long-press or right-click a piece to see all its moves
  traced as glowing paths, with a one-line explanation
- **Autosave** the current game (FEN + PGN) to localStorage and offer Continue on the title
  screen
- Optional voice commands with the Web Speech API ("knight to f3")

## Audio
Synthesize all foley with the Web Audio API, so the game needs no external files:
- stone scrapes and grinding (filtered noise), heavy footfalls (low thumps), sword and stone
  impacts (metallic resonators), crumbling and shattering (noise bursts and granular debris
  ticks), crackling fire, and an ambient room tone
- low choir pads and cavern drones for music
- a large-hall reverb (ConvolverNode with a generated impulse response)

Keep an `AudioManager` with master, music and SFX buses so CC0 recordings can replace any
synthesized sound later.

## Performance
- 60fps at 1080p on a mid-range laptop; adaptive quality presets
- Pool fracture chunks and remove physics bodies once debris settles
- Stockfish never blocks the UI; no console errors

## Project structure
src/engine (chess.js controller, AI worker, gameStore, tests) · src/director (AnimationDirector,
phase state machine, per-piece sequences) · src/scene (hall, board, lights, post, camera rig) ·
src/pieces (AssetRegistry, procedural stand-ins, materials, fracture) · src/fx (fire, dust,
sparks, shake, hit-stop) · src/audio · src/ui · src/input

## Build order: verify each phase before moving on
Do not write everything in one giant unverified dump.
1. **Scaffold and rules:** project setup, chess.js game controller, stores, move list, undo,
   FEN save/restore, and the full Vitest suite passing
2. **Board, camera, stand-in pieces:** board, camera presets, click selection with legal move
   highlights, simple placeholder pieces, full legal play with instant moves
3. **Environment:** dungeon hall, lighting, fire, fog and post-processing to match the mockup
4. **Pieces:** AssetRegistry and procedural stand-ins matching piece-sheet.jpg, stone materials
5. **Director and movement:** the phase state machine, hover and select, and normal moves with
   weight, dust, shake and synthesized sound
6. **Captures:** fracture, Rapier debris, knockback, and every capture attack with hit-stop
7. **Special moves and endings:** castling, promotion picker, check, checkmate, resignation, and
   the post-game summary and rematch
8. **HUD and AI:** HUD matching the mockup, Stockfish levels, hints, "show me how it moves",
   autosave, title screen, settings, voice commands
9. **Polish:** music, performance and quality presets, final pass

After each phase, run the tests, start the dev server, open it in the browser, take a screenshot
and compare it side by side with `references/ui-mockup.jpg`. Play several moves, including
captures, and fix anything that looks cheap, floaty or off-reference before continuing. Weight
and impact matter more than feature count.

## Version control: commit after every phase
- In Phase 1, run `git init` (the folder is not a repo yet) and add a `.gitignore` for
  `node_modules/`, `dist/`, `.env*`, OS files and editor folders. Commit `references/` and
  this prompt as the first commit: `chore: initial references and build prompt`.
- When a phase is finished and verified (tests pass, it runs in the browser, the screenshot
  has been checked), commit all of that phase's work before starting the next phase. Never
  commit a phase that is broken or unverified.
- Message format:
  ```
  phase N: <short summary of the milestone>

  What was built:
  - <key features and files>

  Verified:
  - <tests run and results, what was checked in the browser>

  Known issues / next:
  - <anything left rough, and what the next phase starts on>
  ```
- Also tag each phase commit: `git tag phase-N`, so any milestone can be checked out or
  rolled back to later.
- Keep a `CHANGELOG.md` with one short entry per phase, written in plain language (what you
  can now see or do in the game), and include it in the phase commit.
- Large binary models in `public/models/` are fine to commit for now; if any single file
  exceeds 50 MB, tell me and suggest Git LFS instead of committing it.
- Commits stay local: do not add a remote or push unless I ask.
