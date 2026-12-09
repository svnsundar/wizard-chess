# Wizard Chess

Giant enchanted stone statues play chess in a torch-lit dungeon hall. They move with
weight, take their squares by force and smash or knock captured pieces off the board.
Play against the computer (from Apprentice, which makes mistakes on purpose, up to
Master), against a friend on the same screen, or against a friend on their own phone,
tablet or laptop over your home Wi-Fi.

Everything runs in the browser: the pieces are sculpted in code, all sound and music is
synthesised with the Web Audio API, and the computer opponent is Stockfish running in a
Web Worker. No downloads beyond the page itself.

## Running it

Uses [Bun](https://bun.sh) 1.4 or newer as the package manager and script runner. Vite and
Vitest still run on Node, so Node 20.19 or newer (or 22.12+) must also be installed.

```sh
bun install
bun run dev        # http://localhost:5173
```

Other scripts:

| Command | What it does |
| --- | --- |
| `bun run build` | Type-checks and builds a static site into `dist/` (host it anywhere) |
| `bun run preview` | Serves the built site locally |
| `bun run lan` | Builds, then serves it to your home network for two-device play |
| `bun run build:server` | Bundles the production server (game files plus two-device play) into `dist-server/` |
| `bun run start` | Runs that server on port 8099, serving `dist/` (after `build` and `build:server`) |
| `bun run test` | Runs the Vitest suite (rules, director, choreography, audio, input) |
| `bun run typecheck` | Strict TypeScript check only |
| `bun run optimize-models` | Compresses real piece models in `public/models/` (see below) |

Add `?notitle` to the URL to skip the title screen, or `?gallery` to see every piece
side by side.

## Two devices on your home Wi-Fi

Each player uses their own screen and sees the board from their own side.

1. On the computer that hosts the game, run `bun run dev` as usual. Besides the usual
   addresses, the terminal prints the one for the other device, for example
   `Two devices: ... open http://192.168.1.23:5173/`.
2. On the title screen pick **A friend, two devices**, then **Starts the game**, choose a
   side and press **Start and get a code**. A four-letter room code, a link and a QR code
   appear.
3. On the other device (same Wi-Fi), scan the QR code or open the link. Or open the
   address and choose **Joins with a code**. The statues wake on both screens.

The hosting computer runs a small WebSocket server inside the Vite server (no cloud
service, nothing leaves your network). It checks every move with the rules engine and is
the source of truth: a move it refuses is put back on the device that made it. If Wi-Fi
drops or a phone goes to sleep, the device reconnects by itself and picks up the game,
including after a page reload; the other player sees that their friend has dropped off and
the game waits. Draw offers, surrender and rematch (sides swap) work across both devices;
undo and hints are off in this mode. Leaving an unfinished game counts as surrendering.

`bun run lan` builds the game and serves the faster production build the same way (on
port 4173), which loads more quickly on phones. On a Mac, allow incoming connections if the
firewall asks the first time.

## Home Assistant app

The game also installs as a Home Assistant app (what used to be called an add-on), so
it's always on for the household and opens from the Home Assistant sidebar.

1. In Home Assistant, go to **Settings > Apps > Install app**, open the menu, choose
   **Repositories**, select **Add** and enter `https://github.com/svnsundar/wizard-chess`. (While this
   repository is private, add it with a read-only token instead:
   `https://<github user>:<token>@github.com/svnsundar/wizard-chess`.)
2. Install **Wizard Chess**, start it, and turn on **Show in sidebar**.
3. Open it from the sidebar. For two devices, start a game as above: the QR code points
   phones at `http://<Home Assistant's address>:8099/`, which needs no Home Assistant
   login. If that address is wrong, set **Address for phones** in the app's
   Configuration tab.

The app runs the same server as `bun run start` in a small Node image (amd64 and
aarch64). The sidebar page goes through Home Assistant's ingress; the port is for the
other devices. Details: [home-assistant-app/DOCS.md](home-assistant-app/DOCS.md).

### Releases

Every merge to `main` releases a new app version through
[.github/workflows/release.yml](.github/workflows/release.yml): it runs the tests,
builds and pushes `ghcr.io/svnsundar/wizard-chess:<version>` for both architectures,
then commits the version into `home-assistant-app/config.yaml` with a CHANGELOG entry,
tags it `v<version>` and creates a GitHub release. Home Assistant then offers the update.

Versions are calendar versions, `YEAR.MONTH.N`, like Home Assistant's own: the first
release in December 2026 is `2026.12.0`, then `2026.12.1`, and January starts again at
`2027.1.0`. Every merge ships, so there is no major/minor decision to make per change,
and the number says how recent a build is. Pull requests run the tests and a test image
build ([ci.yml](.github/workflows/ci.yml)).

To try the image locally: `docker build -t wizard-chess . && docker run -p 8099:8099 wizard-chess`.

## How to play

- **Click** one of your statues, then a glowing square. Captures show an ember-red rune.
- **Right-click or long-press** any statue to see every move it can make traced on the
  board, with a line explaining how that piece moves.
- **Hint** makes the best piece's eyes glow and pulses its target square.
- **Undo** is always available against the computer.
- **Voice commands** (Chrome and Edge, switch on in Settings): "knight to f3", "e4",
  "bishop takes knight", "castle kingside", "undo", "hint".
- Your game is saved as you play; **Continue** on the title screen picks it up again.

Keys: **Space** skips the current animation, **Esc** puts the piece down, **M** mutes,
**1** to **4** switch between the player, isometric, top-down and cinematic views.

## Settings

- **Graphics:** Auto (the default) picks a level from your graphics card, then steps up
  or down as the frame rate allows, and scales the resolution within each level first.
  Or pin it to Low, Medium, High or Ultra yourself.

  | | Low | Medium | High | Ultra |
  | --- | --- | --- | --- | --- |
  | Resolution scale | 1x | up to 1.25x | up to 1.5x | up to 2x |
  | Flickering fire lights | 2 | 4 | 4 | 4 + wall torches |
  | Fog, light shafts | off | on | on | on |
  | Post-processing | off | bloom, grain | + ambient occlusion, MSAA | + depth of field |
  | Embers and dust | 30% | 60% | 100% | 140% |

- **Show frame rate:** a small readout of fps, the slowest frame, the quality level,
  draw calls and triangles, for tuning on your machine.
- **Turn to face each player** (on by default): playing a friend, the camera swings
  round to whoever's move it is once each move has played out.
- **Cinematic captures**, music and effects volume, mute, animation speed (0.5x to 2x),
  **Instant moves**, "show me how it moves" and voice commands.

## Music

The score is generative and follows the game: a hushed choir over the sleeping hall on
the title screen, slow dark choir pads in D minor during play, a low dissonant passage
with a heartbeat pulse while a king is in check or falling, a rising major cadence when
you win (or anyone wins, playing with a friend), a dark falling one when the computer
beats you, and just the cavern drone after a resignation or draw. Sound pauses while the
tab is hidden.

## Real 3D models

The statues are procedural stand-ins until real models exist. Drop
`{white|black}_{pawn|rook|knight|bishop|queen|king}.glb` files into `public/models/` and
reload: no code changes. See [public/models/README.md](public/models/README.md) for
facing, glowing parts, animation clips and the triangle budget.

## Project layout

```
src/engine    rules (chess.js), game store, Stockfish client and AI driver, autosave
src/director  the animation director, its phase state machine and every choreography
src/scene     hall, board, lights, camera rig, post-processing, quality levels
src/pieces    asset registry, sculpted stand-ins, stone materials, fracturing
src/fx        fire, dust, debris physics (Rapier), impacts, shake, hit-stop, mood
src/audio     AudioManager (master, music and SFX buses, hall reverb), the generative score
src/ui        HUD, title screen, settings, voice control
src/input     click, keyboard and voice input
src/net       two-device play: wire protocol, room server (the referee), device client
server        production server (game files plus two-device play), also used by `bun run dev`
home-assistant-app   the Home Assistant app definition; repository.yaml makes this repo an app repository
```

The rules engine is always the source of truth: a move is committed to it first, then
handed to the animation director, and the scene snaps itself back to the board after
every sequence, so an interrupted or skipped animation can never corrupt the game.

See [CHANGELOG.md](CHANGELOG.md) for what each build phase added.
