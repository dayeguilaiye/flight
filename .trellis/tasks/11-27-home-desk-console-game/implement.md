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
- [ ] Codex adversarial review; fix what holds up.

## Validation

```bash
pnpm --dir frontend typecheck
pnpm --dir frontend test
pnpm --dir frontend exec vite build --outDir <scratchpad>/build-check --emptyOutDir
```
