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
- [ ] Adversarial review (an independent Claude reviewer); fix what holds up.

## Validation

```bash
pnpm --dir frontend typecheck
pnpm --dir frontend test
pnpm --dir frontend exec vite build
```
