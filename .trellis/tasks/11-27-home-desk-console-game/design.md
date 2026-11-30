# Design: desk home phase 3 (handheld console and mini game)

Builds on `11-27-home-desk-foundation/design.md` and `11-27-home-desk-notebook-keyboard/design.md`. The concept frame's console is too close to an existing classic handheld; this one keeps only the palette (cream, charcoal, terracotta) and the idea of a cartridge carrying the sticker.

## The console

### Model

Local frame: lying screen-up, +y out of the face, −z toward the cartridge. Units are meters.

- **Body.** 84 × 142 × 18 mm, cream. A rounded-rectangle extrusion with 12 mm plan corners and a 5 mm edge round, so it reads as a soft slab rather than a box with one big corner.
- **Glass.** A 72 × 62 mm glossy charcoal panel in the upper part.
  - It holds a 62 × 46.5 mm (4:3) colour LCD, 128 × 96 pixels.
  - Under the LCD, a strip carries the printed `flight·8` wordmark and a small moss-green power LED.
- **Controls.** Two buttons side by side at thumb height, both with domed caps sitting in a thin dark ring:
  - B, charcoal, Ø15 mm, on the left;
  - A, terracotta, Ø17 mm, on the right.
- **Below the buttons.**
  - A small START pill.
  - A grille of speaker holes.
  - Printed labels DUCK, JUMP and START (English silkscreen, like the keyboard's VOICE / REVERB).
- **Cartridge.** A chunky charcoal-grey game pack plugged into the top edge.
  - It is 64 mm wide and protrudes 44 mm, with grip ridges along its top end.
  - Its cream label shows the game's pixel art. The Flight sticker is stuck over the label.
- **Owner-only badge.** Pixel Gym's sticker carries a small charcoal lock badge on its rim (`work.ownerOnly`). It is part of the sticker art, so it peels with the sticker. The sticker book uses the same art.

### Picking it up

- The console's close-up is a hold, not a camera move to the desk. `layout.closeUps.console.target` is the point in the air where the console is held (above and in front of where it lies). The camera flies to that shot as for every close-up.
- The console flies to the same point and turns to face the camera.
  - Its screen normal points at the camera (from the shot's azimuth and elevation) and its top points up on screen.
  - Its centre is the midpoint between the cartridge top and the body bottom.
  - The pose is converted into the local space of the object group, which stays at the console's placement.
- **Motion.**
  - A spring drives progress p: slightly underdamped going up, so it settles with a little weight; critically damped going down, so it never sinks into the mat.
  - The position follows a quadratic Bézier: it lifts first, then comes toward the camera. The rotation slerps.
  - A soft tap sounds when it lands back on the mat.
- **While held,** the console sways slightly, as if in hands. A press nudges it a fraction of a degree toward the pressed side.
- **Reduced motion** snaps to the pose, with no sway.
- **Framing.** Portrait: the console fills about 85% of the width, and the buttons fall around the lower third, under the thumbs. Landscape: the console fills about 80% of the height, and the desk behind it is out of focus. Depth of field focuses on the held point.
- **Leaving.**
  - Tapping outside or any other exit puts the console down. A run in progress pauses and is still there next time.
  - Clicking the sticker while holding it leaves the desk as usual. Phase 5 makes the dive go into the screen.

### Screen

- **Texture.** The 128 × 96 game canvas is uploaded as a nearest-filtered `CanvasTexture` (small, so cheap every frame).
- **LCD shader.** A small `ShaderMaterial`, unlit, that:
  - draws a faint pixel grid, faded out by `fwidth` when pixels get smaller than about 2 screen pixels (no moiré in the overview);
  - applies a backlight level;
  - adds a soft diagonal glare.
  Values stay ≤ 1, so the LCD does not bloom.
- **Backlight.** Dim (~50%) while the console lies on the desk; full when held.
- **On the desk,** the screen plays an attract demo: the hero runs and an autopilot jumps and ducks, with no HUD.

### Buttons and input

| Input | Jump (A) | Duck (B) | START |
|---|---|---|---|
| On-model | A cap, plus an invisible larger hit disc | B cap, plus an invisible larger hit disc | START pill |
| Screen | tapping the LCD | — | — |
| Keyboard (held only) | Space, ↑, W | ↓, S | Enter, P |
| Gamepad (standard mapping, polled each frame while held) | button 0, d-pad up | button 1, d-pad down, left stick down | button 9 |

- **Sources.** Every pointer id, key code and gamepad button is its own source, so a held B and a tapped A work together.
- **Holding** A jumps higher; holding B ducks; B in the air falls faster.
- **Presses** sink the cap about 1.2 mm with a fast spring, click through the desk synth, and buzz briefly where `navigator.vibrate` exists.
- **Blur and visibility change** release every source and pause a run.
- **Screen readers.** An always-mounted, visually hidden live region announces starts, hits, treats and results while the console is held. The overlay hint lists the controls; key hints show for fine pointers only.

## The game: 「加练！」 / "One More Set!"

### Screens (firmware)

`game/handheld.ts` holds the console's state; `game/runner.ts` simulates one run. Both are pure TypeScript with a fixed 60 Hz tick.

| Mode | What it shows | Leaves on |
|---|---|---|
| sleep | attract demo, dim | pick-up → boot (first time), else paused (a run is kept) or title |
| boot (first pick-up of a visit, ~1.5 s) | backlight fades up; a pixel paper plane loops in on a dotted trail; the `flight` wordmark and a short original chime | time, or A / START |
| title | localized title art; the hero doing barbell presses (the gym's stand/squat frames); best distance with a crown; blinking A prompt | A / START → run |
| run | the game with HUD | death → over; START, blur or putting down → paused |
| paused | frozen frame, dimmed, pause glyph, A prompt | A / START → run (that A does not jump) |
| over | the hero tumbles while the world slows (~0.9 s), then the distance in big digits, the best with a crown, a NEW badge and sparkles on a record | after 0.8 s, A / START → a new run |

- **Text on screen.** Only digits, a few Latin letters and icons, so one screen works in both languages. Only the title art is per locale.
- **Best distance.** Stored in `localStorage` under `flight.console.best`. Blocked storage simply forgets it, like the sound preference.

### Rules

- **Playfield.**
  - The screen is 128 × 96 with the ground line at y = 84.
  - The HUD band sits above y = 10: hearts on the left; coins with the next treat's icon and price in the middle; metres on the right.
  - The hero's left edge is at x = 20.
- **Hero.** 14 × 16 standing, 16 × 10 ducking. Hitboxes are inset so near misses count as misses.
- **Jump.** Gravity 1100 px/s² and a jump speed of 300 px/s, so the hero rises about 41 px at most. Releasing early cuts the rise; a tap hops about 10 px.
  - Presses up to 0.12 s before landing are buffered.
  - Holding B in the air falls 2.5× faster.
- **Speed.** 66 → 124 px/s: `66 + 58 (1 − e^(−t/50))`. 16 px is one metre, and the score is metres run.
- **Obstacles.**

  | Obstacle | Size | How to pass | Appears from |
  |---|---|---|---|
  | dumbbell | 12 × 7, on the ground | a hop clears it | the start |
  | kettlebell | 10 × 12, on the ground | needs a longer press | 6 s |
  | pull-up bar | 22 × 4, hung on chains from the HUD band, bottom 11 px above the ground | duck under it; it cannot be jumped | 12 s |

  - Combinations (double dumbbells, bar then dumbbell) appear from 25 s.
  - Gaps shrink with time but always leave at least 0.75 s between a hazard entering the screen and reaching the hero.
- **Coins.**
  - Placed in patterns: a row on the ground, an arc that follows the jump over an obstacle, a row under a bar, a floating row that needs a jump.
  - Coins go into a wallet.
- **Treats work like the gym's shop.**
  - The next treat alternates: ice cream (5 coins), then sausage (7 coins). A sausage is replaced by ice cream while hearts are full.
  - When the wallet can afford the next treat, it appears ahead, floating at jump height with a sparkle.
  - Collecting it spends its price. Ice cream gives 5 s of invincibility: obstacles touched are smashed off the screen. A sausage gives one heart.
  - A treat that is missed keeps the coins; the next treat in the alternation becomes the goal.
- **Hearts.** Start with 2, at most 3. A hit costs one and gives 1.6 s of blinking safety. At 0 the run ends.
- **Flowers.** The ground blooms as the run goes on: every 80 m the flowers along the ground reach the next of the gym field's growth stages (soil, sprout, plant, bud, bloom), and grow denser.
- **Pace.** Tuned so a first run lasts about 30 s and a good one 90 s or more.
- **Fairness.** Every pattern is passable, which a test proves: an autopilot (also used by the attract demo) survives two minutes at full speed across many seeds.

### Sprites

- `shared/pixel/sprites.ts` (moved from Pixel Gym, import paths only) gains the hero's run cycle (4 frames), jump, fall, duck and hurt frames, without the barbell.
- `game/sprites.ts` holds the game-only art:
  - obstacles;
  - an 8 × 8 coin;
  - hearts, a crown, the A prompt and the pause glyph;
  - mini treat icons for the HUD;
  - clouds, a tileable hill strip and a tileable ground;
  - small and large pixel fonts (digits and the Latin letters used);
  - the zh and en title art;
  - the boot plane and wordmark.
- The ice cream, sausage, field flowers and sparkle come straight from the gym.

### Sound

- The desk synth gains a small chip voice: `now()`, `chip(notes)` and `silenceChip()`.
  - Each note gives its start time on the audio clock, a waveform (12.5 / 25 / 50% pulse, triangle, noise), frequency with an optional glide, duration and volume.
  - Chip notes skip the room reverb but share the limiter and the mute.
- `game/sounds.ts` defines original effects and a short original 8-bar loop:
  - effects: jump, coin, treat appears, ice cream, sausage, hit, smash, bloom, pause, start, game over, new best, boot chime;
  - the loop: ~140 BPM; pulse lead, pulse harmony, triangle bass, noise drums; brighter while invincible.
  - A look-ahead scheduler queues the loop about 150 ms ahead from the frame loop, and resyncs after the sound was off.
  - Music only plays during a run, which the visitor starts; nothing plays on its own.
- Effects that fire from the frame loop, rather than inside a gesture, still work: by then the audio context was unlocked by the press that started the run. On iOS the boot chime of the very first pick-up may be silent; the next press wakes the audio.

## Files

```text
features/home/
├── game/
│   ├── runner.ts              # one run: physics, spawning, collisions, treats, autopilot   (Codex)
│   ├── handheld.ts            # modes, input sources, best distance, demo, events          (Codex)
│   ├── sprites.ts             # game-only pixel art                                        (Codex draft, my review)
│   ├── sounds.ts              # chip effects, the loop and its scheduler                   (Codex)
│   └── screen.ts              # draws the handheld onto the 128 × 96 canvas                (me)
├── audio/deskSynth.ts         # + now / chip / silenceChip                                 (Codex)
└── desk/objects/console/
    ├── HandheldConsole.tsx    # model, hold choreography, input, gamepad, live region       (me)
    ├── consoleArt.ts          # printed face labels and the cartridge label                 (me)
    └── lcdMaterial.ts         # the LCD shader                                              (me)
shared/pixel/                  # Sprite type and runs, PixelSprite, the gym's sprites + new hero frames
```

## Decisions made while building

- **Hold shots.**
  - Landscape: azimuth −4°, elevation 40°, frame 0.25 × 0.24 m.
  - Portrait: elevation 58°, frame 0.10 × 0.236 m. The console fills about 77% of the width, with its buttons under the thumbs, clear of the top bar and the hint.
  - The hold centre sits 6 mm below the true middle, so the console rides a little high, away from the hint.
  - `layout.test.ts` now checks that the hold is 0.1–0.25 m above the desk and within 0.2 m of where the console lies, instead of the close-up rule for desk-level objects.
- **Cartridge label.** A 58 × 36 mm label shows a window onto the game's field (hero, dumbbell, coin, flowers). The sticker covers its right half, so the left half says "game cartridge" at a glance.
- **Boot screen.** It uses the sticker's colours: terracotta, a cream paper plane at 2×, the dotted trail, then the `flight` wordmark at 2×. The trail fades from its start once the plane lands.
- **Night.** A warm point light rides with the console, above and to the left of the face so the glass does not mirror it.
  - It is on only while the console is held: 0 by day, 0.02 at dusk, 0.05 at night.
  - It is always mounted, so the light count never changes and shaders never recompile.
- **Pull-up bar.** Bars hang one pixel higher than briefed (rows 68–71). A standing head still hits; a ducking head clears with two empty rows, which reads clearly on the LCD.
- **Autopilot.** It ducks only within about 0.3 s of a bar, so the attract demo does not crawl toward far bars.
- **Music loop.** Switching to the bright variant (ice cream) takes effect from the next queued sixteenth, within the 150 ms look-ahead. Codex's version crossfaded the already queued notes at the exact boundary; that was cut as more machinery than an inaudible difference deserves. `MusicLoop.stop()` only resets; the caller silences the music channel, which also works while the sound is off.
- **Levels** (rendered offline in Chrome):
  - effects peak at −9 to −16 dBFS, a little above a piano note (−16);
  - the loop peaks near −16 dBFS, 10 dB per voice under the effects;
  - a burst of coins and a hit over the loop stays below −5 dBFS.
- **Delegation.** Codex wrote the runner, firmware, sprites, chip voice and sounds. It hit the workspace's spend cap before finishing the runner, so I finished it: the bar margin test had wrong arithmetic, and the seed test compared runs too early to differ. The phase review then ran on a Claude reviewer instead of Codex.
