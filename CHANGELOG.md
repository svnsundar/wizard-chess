# Changelog

One short entry per phase, in plain language: what you can now see or do in the game.

## Home Assistant app

- Wizard Chess installs as a Home Assistant app: add this GitHub repository as an app
  repository, install **Wizard Chess**, and play from the sidebar. Phones on the home
  network join two-device games on the app's own port (8099) by scanning the QR code,
  which points at Home Assistant's address, without a Home Assistant login.
- Every merge to main publishes a new app version (calendar versions such as 2026.12.0)
  with images for amd64 and aarch64, a CHANGELOG entry and a GitHub release.
- `bun run build:server` and `bun run start` serve the production build and the
  two-device server together on one port, without Vite. `bun run dev` is unchanged.

## Two devices on your home Wi-Fi

- Play a friend on their own phone, tablet or laptop: **A friend, two devices** on the
  title screen gives a room code, a link and a QR code; the other device opens the link
  (or types the code) and the statues wake on both screens, each player seeing the board
  from their own side. The computer running `bun run dev` referees every move. Devices
  reconnect by themselves after a Wi-Fi blip, a sleeping phone or a reload. Draw offers,
  surrender and rematch (sides swap) work across devices. Phones get a compact layout.

## Pass and play: the camera turns to each player

- Playing a friend on the same screen, the camera now swings round the board to face
  whoever's move it is, once the move (and any capture) has finished playing out. The
  rune labels round the board turn with it. After checkmate it stays put on the final
  position. Switch it off with **Turn to face each player** in Settings to keep the old
  fixed view from white's side. Games against the computer are unchanged.

## Phase 9: Music, performance and polish

- **Music** that follows the game, all synthesised: a hushed choir over the sleeping
  hall on the title screen, slow dark choir pads during play (four voices that drift
  between "ah", "oh" and "oo", over a low bass and the cavern drone, with a distant bell
  now and then), a low dissonant passage with a slow heartbeat while a king is in check
  or falling, a rising cadence and bells when you win, a dark falling one when the
  computer wins, and only the drone after a resignation or draw. The Music slider
  controls it, and all sound pauses while the tab is hidden.
- **Graphics quality:** besides stepping between Low, Medium, High and Ultra, Auto now
  scales the resolution up and down within a level first, so it adapts more smoothly.
- **Show frame rate** (Settings): a small readout of fps, the slowest frame, the quality
  level, resolution, draw calls and triangles.
- The game loads faster on return visits: three.js, React and the other libraries are
  split into their own files that the browser caches (the debris physics already load
  in the background after the hall appears).
- A title card shows while the game loads, a message explains if the browser can't do
  3D, and the tab has a crown icon.
- New keys: **M** mutes, **1** to **4** switch camera views. Settings lists every key.
- A README explaining how to run, play and tune the game.

## Phase 8: HUD, AI and the title screen

- A title screen: the camera drifts slowly through the hall over the sleeping army, every
  statue grey with dust and its eyes dark. Choose your opponent (the computer or a friend
  on the same screen), the computer's level and your side (white, black or random), then
  **Begin**: the statues wake in a ripple spreading out from the middle of the board, eyes
  flaring, heaving themselves up and shaking off their dust. **Continue saved game** picks
  up an unfinished game. A click or key press finishes the wake-up at once.
- **Show me how it moves**: right-click or long-press any statue (yours or the enemy's)
  and every move it can make is traced on the board as a glowing path, an L for a
  knight, with light flowing out along it, plus a line explaining how that piece moves.
- **Hint** now makes the suggested piece's eyes glow brightly, as well as pulsing its
  square and the best target.
- **Cinematic captures**: when a piece is taken the camera cuts to a low, close angle on
  the duel (picking a side where no statues block the view), the background blurs (on
  High and Ultra), then eases back to your view.
- A **Settings** panel (in the dock and on the title screen): graphics quality, cinematic
  captures, music and effects volume, mute, animation speed, instant moves, show me how
  it moves, voice commands, and a way back to the title screen.
- **Voice commands** (Chrome and Edge): switch them on in Settings and say "knight to f3",
  "e4", "pawn takes d5", "bishop takes knight", "castle kingside", "a8 queen", or "undo",
  "hint", "skip" and "cancel". With a piece picked up, just say the square. A small
  bubble shows what it heard and what it did.
- The computer doesn't start playing until the statues are awake.

## Phase 7: Special moves and endings

- Promotion: once your pawn reaches the last rank and you pick a piece, the pawn shudders,
  cracks open with light pouring from the seams, bursts in a column of light with a ring
  racing across the board, and the new piece grows out of the light.
- Check: the threatened king's eyes flare, the whole hall turns an ominous red, a low
  rumble rolls through it and the camera pushes in slightly. The red stays while the king
  is in danger and fades once it is safe.
- Checkmate: the camera cuts to a low, close shot of the doomed king. The piece that gave
  mate walks up and delivers one last blow with its own attack; a deep toll sounds, the
  king's crown cracks, it staggers, sinks to its knees and breaks apart into rubble. The
  winner walks back to its square while the camera slowly circles what is left.
- Surrendering or agreeing a draw gets a quieter ending: the king (both kings for a draw)
  bows its head and sinks down in defeat, the light going out of its eyes.
- After the ending, a summary shows the result (and "You won!" against the computer), the
  number of moves and captures, each side's time, what each side lost, a Copy PGN button,
  Rematch (swaps sides against the computer) and New Game. "Look at the board" hides it.
- Pass-and-play has a "½ Draw" button for when both players agree.
- Castling still moves king and rook together in one sequence, as before.
- Undo, New Game and loading a game raise a fallen king and hand the camera back.

## Phase 6: Captures

- Pieces are never just removed any more. The attacker stops one step short, the
  defender turns to face it and braces, and the attacker strikes with its own blow:
  - Pawns: white thrusts its spear; black hacks down with its halberd
  - Rooks: the whole tower tips forward and crushes its victim
  - Knights: the horse rears up, then the rider and forehooves slam down
  - Bishops: the crozier is raised and slammed into the ground, sending a ring of light
    racing across the board
  - Queens: a full spinning sword slash, then a scepter strike
  - Kings: a two-handed greatsword cleave
- Every blow lands with a split-second freeze, a camera jolt, a spray of sparks (more for
  iron than stone), a burst of dust, a flash of warm light and a deep crunch or clang.
- Then the defender either shatters into 20-40 chunks of rubble that tumble across the
  board, bounce off other statues, settle, then sink into the board and fade, or is
  knocked over backwards, dragged scraping across the board, and falls off the edge to
  break apart in the dark below.
- The attacker then strides into the square it has won.
- Skipping a move or Instant mode still finishes a capture at once.
- Real 3D models work with all of this: a `_fractured.glb` is used for the chunks if there
  is one, otherwise the model is split up automatically, and `walk`, `attack`, `hit` and
  `die` clips play when a model has them.
- The knight now rears up before a leap instead of dipping its head.

## Phase 5: Weight and movement

- Moves now feel heavy. A statue rises off its plinth, rocks back on its heels as dust
  sifts off it, turns ponderously to face where it's going, travels, then settles with a
  small overshoot and turns back to face the enemy.
- Each piece travels its own way:
  - pawns and kings advance in rocking stone strides, a dust puff and a thud at every step
  - rooks stomp in heavy hops that shake the camera and make the other pieces quiver
  - bishops and queens grind along stone-on-stone in their robes, trailing dust
  - knights rear up and leap in a high arc along their L, landing with a jolt and a ring
    of dust
- Castling moves king and rook together.
- Dust lingers in the firelight for a few seconds after every move.
- Sound, all synthesized (no audio files): thudding footfalls, rook stomps, the knight's
  crunching landing, stone scraping, a grind as pieces turn or as you hover over one of
  your statues, a lift when you pick one up, all echoing in a large stone hall. In the
  background: room tone, crackling braziers and a low cavern drone. Sound starts on your
  first click (browsers require that).
- Animation speed and the Instant toggle apply to all of it; a click or Space still skips.

## Phase 4: The statues

- Every piece is now a sculpted stone statue after the piece sheet, standing on a round
  plinth carved with runes:
  - Pawns: foot soldiers with spear and round shield (white: kettle helm; black: horned
    helm, halberd and studded shield)
  - Rooks: brick towers with battlements, an arched door, glowing arrow slits and a sentry
    on top (black's are riveted with iron bands and have a horned sentry)
  - Knights: an armoured rider on a rearing horse on a broken stone slab (white: plumed
    helm, lance and kite shield; black: horned helm, raised axe, spiked barding)
  - Bishops: robed clerics with crozier and book (white: mitre and beard; black: a deep
    faceless hood with burning eyes and a thorny crozier)
  - Queens: crowned, in a long gown and cape, with sword and scepter (black: spiked crown,
    spiked pauldrons, mace-headed scepter)
  - Kings: crowned and bearded in a heavy cloak, hands resting on a planted greatsword
    (black: spiked crown and armour)
- White is pale weathered limestone, black is dark volcanic basalt.
- Eyes, visor slits and gems glow amber for white and ember red for black. They brighten
  when you hover over a piece, more when you pick it up, while it moves, and a king in
  check burns brightest.
- Real 3D models can replace any piece: drop `white_knight.glb` (and so on) into
  `public/models` and reload. See `public/models/README.md`.
- `?gallery` in the address shows all twelve statues side by side, like the piece sheet.

## Phase 3: The dungeon hall

- The board now stands in a vaulted underground hall: rows of clustered stone pillars and
  arches on both sides, block walls, a barrel-vaulted ceiling, and a corridor at the far
  end that fades into cool blue-grey fog.
- Four iron braziers on tripods burn with animated flames, flicker their warm light across
  the board, and send embers drifting up. Torches burn on the pillars.
- Dust motes float in the air, faint shafts of moonlight slant down onto the board, and a
  low fog rolls across the floor around it.
- The board got its full look from the mockup: worn marble with real grooves in the
  cracks, a thin strip of glowing amber runes naming every file and rank, and a wide stone
  border with big carved runes and corner stones.
- Every piece casts a soft contact shadow, which follows it when it lifts or hops.
- Fire, runes and glowing things bloom softly; the picture has ambient occlusion, a
  vignette and a little film grain.
- Graphics quality (Low, Medium, High, Ultra, or Auto) is in the Match Overview panel. Auto
  picks a level from your graphics card and steps down by itself if the game gets choppy.

## Phase 2: Board, camera and stand-in pieces

- The game is now in 3D: a marble board of cream and charcoal tiles, cracked and worn, set
  in a raised stone border with glowing amber file letters and rank numbers.
- Simple stand-in statues for every piece (pawns with spears and shields, towers, knights,
  mitred bishops, crowned queens and kings) in pale limestone and dark basalt.
- Click a piece to pick it up: gold corner brackets mark it, glowing rings show where it
  can go, and red rings show what it can capture. Pieces glide to their new square;
  knights hop. Clicking or pressing Space skips a move's animation; Escape cancels.
- If a tall piece in front hides the one you want, click the same spot again to reach
  the piece behind it.
- Four camera views: Player (the default, from behind your army), Isometric, Tactical
  (straight down) and Cinematic (a slow drifting low angle). You can orbit and zoom a
  little, and the camera leans gently toward the piece you pick up.
- Playing black turns the whole view around, labels included.
- The screen layout follows the mockup: title and turn at the top, announcements in
  the middle ("Check", "Checkmate"), move history and captured pieces on the left, match
  overview on the right, and game controls along the bottom.
- Promotion opens a picker so you can choose queen, rook, bishop or knight.
- The flat test board from Phase 1 is gone.

## Phase 1: Scaffold and rules

- The full rules of chess work: castling, en passant, promotion to any piece, check,
  checkmate, stalemate and every kind of draw.
- You can play against the computer (Stockfish) at four levels, from **Apprentice**, which
  makes deliberate mistakes so a child can win, up to **Master**, or pass and play with
  two people on one screen.
- Undo, Hint, Surrender and New Game work. Against the computer, Undo takes back your move
  and its reply together.
- An untimed clock shows how long each side has been thinking.
- The game saves itself after every move; after a reload, **Continue** picks up where you
  left off.
- For now the board is a simple flat test board. The torch-lit 3D hall starts in Phase 2.
