# Implement: desk home phase 2

## Checklist

Status 2026-11-30: done; the owner moved on to phase 3. A real phone, a real MIDI keyboard and listening by ear are still unchecked and carry over to phase 5's on-device pass.

- [x] Codex, in parallel, each in its own files:
  - [x] `domain/pageCurl.ts`
  - [x] `audio/deskSynth.ts`
  - [x] `domain/chords.ts` and `domain/keyboardLayout.ts`
  - [x] `hooks/useWebMidi.ts`
- [x] Review and simplify each Codex result.
- [x] Fonts:
  - [x] the `fonts:notebook` script (pinned Long Cang and Caveat sources, subset, WOFF2, glyph list);
  - [x] OFL texts;
  - [x] the coverage test.
- [x] Notebook:
  - [x] the page content in Chinese and English (`content/notebookPages.ts`);
  - [x] page art;
  - [x] the model (covers, stacks with gutter, edges, ribbon);
  - [x] the turning sheet;
  - [x] drag, tap and key turning;
  - [x] the hover corner;
  - [x] the sticker texture swap;
  - [x] the contents links;
  - [x] turning back on exit;
  - [x] screen-reader text.
- [x] Keyboard:
  - [x] the model (tapered keys, felt, pads, OLED, knobs, wheel, octave LEDs, panel print);
  - [x] the instrument;
  - [x] pointer play and glissando;
  - [x] computer keys;
  - [x] pads;
  - [x] knobs;
  - [x] the pitch wheel;
  - [x] octave buttons;
  - [x] lighted keys;
  - [x] OLED states;
  - [x] the hover glint;
  - [x] the MIDI button.
- [x] Portrait range strip and `keyboardPan`.
- [x] i18n:
  - [x] the object hints;
  - [x] notebook proxies;
  - [x] OLED strings;
  - [x] the MIDI button;
  - [x] the range strip label.
- [x] Verify in the browser at desktop and phone sizes; render each voice's levels offline.
- [x] Codex adversarial review; fix what holds up (12 of 13 fixed, see design.md).

## Validation

```bash
pnpm --dir frontend typecheck
pnpm --dir frontend test
pnpm --dir frontend exec vite build --outDir <scratchpad>/build-check --emptyOutDir
```
