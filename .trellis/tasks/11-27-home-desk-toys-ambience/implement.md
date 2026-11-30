# Implement: desk home phase 4

## Checklist

- [x] Codex images (gpt-6-astra): window views for day, dusk and night (dusk and night edited from day), and an oak desk scan.
- [x] Room: window in the back wall, glass, sash and sill, wall pieces that cast shadows, oak desk; landscape overview lowered to show the window.
- [x] Lighting: back-left sun presets, eased transitions, values shared through `DeskStage`.
- [x] Window: cross-fading view, passing airliner, venetian blinds.
- [x] Lamp: model, switch, aim by dragging the shade, time-of-day strength.
- [x] Paper plane: flight planning with tests, model, flick and tap, landing spots per layout, sticker shimmer, live announcement.
- [x] Mug with steam; plant with visit growth (tested); calendar with the changelog (tested); headphones; sticky note.
- [x] Dust motes and tap puffs.
- [x] Foley, rendered offline for levels.
- [x] i18n and keyboard proxies for every toy; screen-reader labels.
- [x] Verify at desktop and phone sizes, in all three lights, with reduced motion.
- [x] Adversarial review (an independent Claude reviewer). All ten findings held up and are fixed:
  - Paper plane paths could double back, dive almost vertically or snap round: about half the throws from beside the console hairpinned. The joins are now Dubins paths found by search (see the design), the glide is long enough for its height, and the release swing is unwrapped. Tests now bound the turn rate, the pitch, doubling back and the bounds.
  - On phones it came to rest inside the keyboard. It now lands on its spot, turned within a spread that clears the neighbours; the phone's console and keyboard spots moved fully on screen.
  - The lamp cast no shadows in its own pool. three's spot shadow camera starts at 0.5 m and the bulb is 0.3 m up. It now starts at 0.1 m, and the shadow pass is skipped while the lamp is dark.
  - A tap on the plane in a close-up flew back to the desk and then threw it. It now goes back on click, like every other toy.
  - The end of a drag clicked whatever it ended over: the blinds, a close-up, a sticker. Every tap handler now checks `isTap`.
  - Throwing from the keyboard lost focus, because the proxy was disabled in flight. It stays enabled; a throw in flight is ignored.
  - The note swallowed taps in a close-up. There they now pass through to what it is on.
  - The window's keyboard proxy was above the viewport. It now sits just above the sill.
  - A stuck note fell back onto its pad after visiting a work. It now finds its holder again by name.
  - Smaller ones:
    - The landing sound plays at touchdown.
    - A phone turned mid-flight lands in the flight's own layout.
    - With reduced motion there are no shimmer sweeps and no view cross-fade, and the note no longer slides in from the middle of the desk.
    - The steam's light eases with the room's.
    - The dust tests each part of the window in its own plane, with the blinds' real pitch and stack.
    - Turning sound on wakes the audio during the tap (iOS).
- [x] Re-verified in headless Chrome:
  - throws in both layouts, the phone landings, the plane tap in a close-up, keyboard throws (focus and announcement);
  - the lamp aimed at the keyboard at night, the window proxy's focus ring, the note kept after visiting a work, the blinds.

## Validation

```bash
pnpm --dir frontend typecheck
pnpm --dir frontend test
pnpm --dir frontend exec vite build
```
