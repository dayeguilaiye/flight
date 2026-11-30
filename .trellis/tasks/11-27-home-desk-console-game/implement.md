# Implement: desk home phase 3

## Checklist

- [x] Move the pixel sprites to `shared/pixel` (Pixel Gym changes imports only).
- [x] Codex, in parallel, each in its own files:
  - [x] `game/runner.ts` and `game/handheld.ts`, with tests;
  - [x] hero frames in `shared/pixel/sprites.ts` and `game/sprites.ts`;
  - [x] the chip voice in `audio/deskSynth.ts` and `game/sounds.ts`, with tests.
- [x] Review and simplify each Codex result; review the sprites on a contact sheet.
- [x] Console model: body, glass, buttons, START, grille, printed labels, cartridge and label.
- [x] Lock badge on owner-only stickers (desk and sticker book).
- [x] LCD shader and screen texture; `game/screen.ts` for every mode.
- [x] Hold choreography (both layouts), sway, put-down tap, depth of field on the held point.
- [x] Input: caps and hit discs, screen tap, keyboard, gamepad, haptics, blur pause.
- [x] Sound: effects, the loop, mute and resync.
- [x] i18n: the console hints and live-region text.
- [x] Verify in the browser at desktop and phone sizes; render the chip sounds offline for levels.
- [x] Adversarial review (a Claude reviewer; Codex hit its spend cap). Fixed all six findings:
  - The put-down spring never reached 0, so the landing tap never played and the screen redrew every frame. It now settles below 0.002.
  - Game keys swallowed Enter and Space on focused buttons and in the sticker book. They now skip enabled controls and open dialogs, and opening the book pauses the run.
  - A boot chime queued while audio was locked played late, over the start jingle. Waking the audio now drops queued chip effects.
  - Single dumbbells vanished from 12 s on. The bar now has its own band; a test covers the mix.
  - A gamepad that disconnected mid-press stayed held. Missing pads now release their buttons.
  - Leaving for a work page lost the paused run and replayed the boot. One handheld now lives for the whole visit.

## Validation

```bash
pnpm --dir frontend typecheck
pnpm --dir frontend test
pnpm --dir frontend exec vite build --outDir <scratchpad>/build-check --emptyOutDir
```
