# Design: desk home phase 2 (notebook and MIDI keyboard)

Builds on `11-27-home-desk-foundation/design.md`. Concept frame: `docs/home-desk/concept-desktop.jpg` (brown leather-bound notebook with a ribbon out of the spine; cream keyboard with a row of terracotta pads, a dark OLED and two knobs).

## Notebook

### Model

- Hardcover A5 notebook lying open: two cover boards (terracotta-brown leather, rounded corners, 4 mm larger than the pages) joined under the spine; a terracotta ribbon hanging out of the spine's tail onto the mat.
- Two page stacks. The notebook is nearly new, so the left stack is thin (0.4 mm) and the right one thick (5.6 mm). Each stack's top dips into the gutter: `top(u) = height − dip · exp(−u / 0.012)`, where u is the distance from the spine. The page edges carry a fine stacked-paper texture.
- Sheets are 148 × 210 mm. Sheet `s` has page `2s + 1` on its front and `2s + 2` on its back. Spread `k` shows page `2k` on the left (the inside cover when `k = 0`) and page `2k + 1` on the right.

### Spreads

| Spread | Left | Right |
|---|---|---|
| 0 | inside cover: owner label | page 1: contents |
| 1 (opens here, the latest) | page 2: GORM vs sqlc, the two paths | page 3: the five experiments, the sticker in the corner |
| 2 | page 4: blank | page 5: blank |

The contents list the learning notes with page numbers; tapping an entry turns to it. Later learning works add spreads after spread 1, and the notebook opens at the latest.

### Turning pages

- `domain/pageCurl.ts` is a pure flat–cylinder–flat page curl. It is driven by a grab (the sheet point held, and where it is pulled) and constrained to the spine, with a curl radius that is 0 at rest and peaks mid-turn. The turning sheet is a 40 × 30 grid deformed on the CPU every frame while it moves; three.js recomputes normals, so lighting, shadows and raycasts just work.
- Front and back of the turning sheet are two meshes sharing one geometry (`FrontSide` / `BackSide`, the back's UVs mirrored).
- In the close-up:
  - Drag a page to turn it; it follows the pointer.
  - On release the turn finishes when progress > 0.5 or the drag was a fling; otherwise it falls back. Both are animated with a critically damped spring.
  - Tapping the outer third of a page, ←/→, or the "previous / next page" proxy buttons turn with a scripted corner grab.
- In the overview, hovering lifts the right page's corner a little. Leaving the close-up turns back to the latest spread, so the sticker is always on the desk.
- The sticker belongs to page 3. While page 3 turns or is partly covered, its texture variant with the sticker painted in is used and the 3D sticker is hidden. Once spread 1 has settled, the plain texture and the 3D sticker (sheen, peel, proxy) come back at the same spot.
- A quiet paper swish from the desk synth accompanies each turn. With reduced motion, turns are instant.

### Page art

- Pages are drawn on canvas per locale, then uploaded as textures: 1536 px wide on the high tier, 1024 px otherwise. They have anisotropic filtering and mipmaps, and are cached per page, locale and variant. The dotted paper is drawn in the same pass.
- The handwriting looks like a pen and pencil: blue-black ink for text, terracotta for annotations, graphite for diagrams. Per-glyph jitter (baseline, rotation, size) and wobbly hand-drawn boxes, arrows, underlines and check marks come from a seeded random source, so a page looks the same on every visit.
- Fonts (SIL OFL): Long Cang for Chinese, Caveat for Latin text and code.
  - `pnpm fonts:notebook` downloads the pinned sources into `node_modules/.cache`, subsets them to the characters used in `content/notebookPages.ts`, and writes WOFF2 files and the glyph list next to the notebook.
  - A unit test fails when the page content uses a character the subset lacks.
  - The fonts load through `FontFace` before the pages are drawn, inside the scene's Suspense, so the loading veil covers them.
- For screen readers, the current spread's text is mirrored into a visually hidden region while the notebook is in close-up.

## MIDI keyboard

### Model

- Cream body.
- Charcoal key bed with a terracotta felt strip behind the keys.
- 15 white keys, and 10 black keys with tapered tops. Keys pivot at the back when pressed (about 3.5°).
- On the panel, from left to right:
  - pitch wheel;
  - 4 chord pads (I V vi IV in C: C, G, Am, F);
  - OLED;
  - the sticker;
  - VOICE and REVERB knobs;
  - octave − / + buttons with LEDs;
  - the printed `flight·25` wordmark.
- Silk-screened labels are a canvas texture on the panel.
- Key geometry constants live in `domain/keyboardLayout.ts` and are shared by the model and the hit test.

### Playing

| Input | Behaviour |
|---|---|
| Pointer | One invisible hit plane over the key bed. `keyAt(x, z)` maps each pointer to a key. Every pointer id holds one key, so multi-touch chords work and sliding across keys plays a glissando. Pointer capture keeps a drag owned by the keyboard. |
| Computer keys | Close-up only. A to ' play C3–F4 by `KeyboardEvent.code`; Z/X shift the octave; 1–4 hit the pads. Mapped keys `preventDefault` (Firefox's quick find). Key repeat is ignored; everything is released on blur. |
| Web MIDI | `hooks/useWebMidi.ts`. A "connect MIDI keyboard" button appears in the keyboard close-up when the API exists; access is never requested on load, except silently when the permission is already granted. External notes play and light the matching keys. Sustain and pitch bend pass through. |
| Pads | Voicings with smooth voice leading: C (48 60 64 67), G (55 59 62 67), Am (57 60 64 69), F (53 60 65 69). |
| VOICE knob | Felt piano → electric piano → 8-bit. Tap steps; a vertical drag turns. |
| REVERB knob | Vertical drag. |
| Pitch wheel | Vertical drag bends ±2 semitones and springs back on release. |
| Octave buttons | Transpose −2 to +2 octaves. |

- **Lighted keys.** Every sounding note inside the keyboard's range lights its key with a warm glow, whichever input played it. Keys pressed by pointer, computer keys or MIDI also tilt down.
- **OLED.** 128 × 54 pixels drawn on canvas with a 1-bit threshold, nearest-filtered, mint-white, emissive (slight bloom). It shows:
  - the idle message (「按一下试试」 / "Play me");
  - what is held, read by `domain/chords.ts`: the note name and frequency, the interval name, or the chord symbol with the held note names above it;
  - short popups for voice, reverb, octave and MIDI connection.

  When everything is released, the last reading stays, dimmed.
- **Instrument.** `desk/objects/keyboard/instrument.ts` tracks held notes per source (pointer id, computer, pad, MIDI). It drives the synth, and its listeners drive the OLED. Key visuals read it in `useFrame`, so playing does not re-render React.

### Sound

- `audio/deskSynth.ts` is the home page's own Web Audio synth:
  - three voices (felt piano, tine electric piano, 8-bit pulse);
  - convolution reverb;
  - soft-limited master;
  - key click and paper swish;
  - polyphony 16, or 10 on touch devices.
- The `AudioContext` is created and resumed on the first gesture that plays something. The sound switch mutes the master bus; visuals and the OLED keep working while muted.

### Portrait

- The keyboard close-up frames about one octave, so white keys stay thumb-sized.
- A range strip at the bottom of the screen pans the camera: a miniature of all 25 keys with a draggable window. Tap to jump; drag to slide.
- The octave buttons transpose in both layouts. This refines the plan's "octave buttons pan the view": the buttons are off-screen whenever the window is elsewhere, and transposing is what real octave buttons do.
- Landscape shows all 25 keys.

## Integration

- Keyboard close-up controls (range strip, MIDI button) and the notebook's screen-reader text are DOM siblings of the `<Canvas>` rendered by `DeskCanvas`. They stay in the lazy 3D chunk.
- `DeskState` gains:
  - `soundOn`;
  - `keyboardPan`, the portrait camera offset in meters, clamped to the layout's range.
- The close-up hint gains an object-specific line:
  - notebook: drag a page;
  - keyboard: press keys, read the chord. On fine pointers it also names the computer keys.

## Testing

- Unit:
  - page curl: rest states, spine fixed, near-isometry, continuity, constraint, progress;
  - chord reading;
  - key hit test and computer key map;
  - synth behaviour with a fake `AudioContext`;
  - Web MIDI parsing and hot-plug;
  - font coverage of the notebook content;
  - instrument source bookkeeping.
- In the browser preview:
  - turn pages by drag, tap and keys in both layouts;
  - play chords with pointer and keys and read the OLED;
  - range strip on a phone-size viewport;
  - levels of each voice rendered to an `OfflineAudioContext`.
- On a real phone: multi-touch chords, page drags, audio unlock.

## Decisions made while building

- **Sticker position.** The GORM page's sticker sits beside the page title, top right. The hover lift curls the bottom-right corner, so it never touches the sticker, and the real 3D sticker stays visible while a page only lifts.
- **Page-curl model.** Codex's model opens the flipped part at an angle that grows with progress, instead of laying it flat at twice the radius. A grab in the middle of the page therefore lifts the paper into the air.
  - Both stacks meet the spine at the same height. Otherwise the unflipped part would sink into the right stack mid-turn.
  - The moving sheet floats 0.15 mm above the stack beneath it, which is enough to avoid z-fighting at every camera distance.
- **Handwriting sizes.** Long Cang draws small inside its em box, so Han glyphs are scaled ×1.16 with −0.06 em tracking. Latin runs are scaled ×1.2.
- **Lamp shade.** The shade casts no sun shadow. From the window its shadow landed on the open notebook and covered the notes in the close-up. The arm and base still cast shadows. Phase 4's movable lamp can revisit this.
- **Pointer tracking on the keys.**
  - Each pointer is followed with window listeners and a two-plane ray test: black-key tops first, then the white-key surface. React Three Fiber's per-mesh over/out events retrigger a note whenever the hit mesh changes under a still finger.
  - A finger that slides off the keys keeps its pointer, so sliding back on plays again.
- **Audio levels.** These were measured by rendering into an `OfflineAudioContext` with reverb at 0.25:

  | Case | Level |
  |---|---|
  | One note, velocity 0.78 | about −24 dB RMS; voices within about 1.1 dB of each other |
  | Ten notes at full velocity | peaks at −1.5 dB at most, below the limiter's 0.9 ceiling |

  The pre-limiter gain was raised by 3 dB for phone speakers.
- **Overlay layout.**
  - The keyboard controls sit 6.4 rem above the bottom, clear of the two-line hint.
  - The computer-key hint is hidden on coarse pointers with a CSS media query, so the main bundle never touches `matchMedia` at import time; jsdom has none.
- **Proxies stay mounted.** Every `A11yProxy` (and the sticker that owns one) is a drei `Html` root. Unmounting one during a render makes React warn, so they stay mounted: `tabbable` and the sticker's `hidden` prop switch them off.
- **OLED readings.** The OLED records a reading when the instrument changes, not when a frame is drawn, so a tap shorter than one frame still shows its chord.
- **Night lamp.** The lamp was dimmed from 1.9 to 0.75 and the bloom threshold raised from 0.9 to 1.15. Lamp-lit paper had been about five times brighter than daylit paper and washed the notes out. Now only real light sources glow: the bulb, the OLED, lit keys and pads.

## Adversarial review (Codex, 2026-11-30)

Twelve of thirteen findings were fixed:

1. The hidden turning sheet caught taps meant for the left page.
2. A cancelled touch froze a page mid-drag. React Three Fiber never delivers `pointercancel` to handlers, so the notebook listens on the window.
3. A key held by the mouse stayed on after the window lost focus.
4. Muting and unmuting within 250 ms left a note on.
5. Leaving the home page while a MIDI note was held created a second AudioContext.
6. The on-screen wheel's spring fought a hardware pitch wheel.
7. Releasing one pad cut a chord another finger still held. Pads now have one source per press.
8. A proxy lost keyboard focus when its label changed.
9. Voice and reverb changes made while muted never reached the synth.
10. Two computer keys sounding the same pitch after an octave change cut each other off. Each key is now its own source.
11. Not fixed (see below).
12. Empty per-pointer sources piled up.
13. The range strip announced a stale octave to screen readers.

Not fixed, by judgement: two MIDI devices or channels holding the same pitch can cut each other off, and sustain follows whichever channel spoke last. Fixing that needs per-device, per-channel bookkeeping in the hook, and the case is rare on a home page. Revisit it if MPE controllers become a goal.
