# Changelog

One short entry per phase, in plain language: what you can now see or do in the game.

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
