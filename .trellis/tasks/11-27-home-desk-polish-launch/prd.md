# Desk home phase 5: polish and launch

## Goal

Finish the experience and ship it. Parent: `11-27-home-desk`; plan: `docs/home-desk-plan.md` §5, §8.4 and §10 (phase 5).

## Requirements

- Full transition: the sticker peels, the camera dives into the object, the work page appears; a shorter rhythm for returning visitors.
- Rendering quality, in order of payoff. The approach follows [Saltline](https://github.com/realcodebear/saltline-fable-5.2), a browser game by Claude Fable 5.2; no code is copied from it.
  1. Procedural PBR texture sets (albedo detail, packed occlusion/roughness/metalness, normal) for the desk wood, the cutting mat, the keyboard and console plastics, paper, the ceramic mug, the terracotta pot and the lamp's painted metal. Mipmaps and anisotropic filtering; large-scale variation on big surfaces so tiling never shows.
  2. Environment reflections captured from the room itself, replacing the 64 px environment of three Lightformer panels. Re-capture when the time of day, the lamp or the blinds change.
  3. PCSS soft shadows for the sun and the lamp: penumbrae widen with distance from the occluder, and grazing angles no longer show stair-steps.
  4. Filmic grade: an ACES and AgX mix instead of Neutral tone mapping, a mild split tone and S-curve tuned per time of day, and dithering against banding. No grain.
  5. Window light shafts by day and at dusk, ray-marched through the sun's shadow map and kept faint. Drop them if they wash out the desk.
- Performance: measure the frame rate on the owner's M3 Pro after each addition and keep the high tier smooth; precompile shaders before the veil lifts; lower the frame rate when idle; split off code the first screen doesn't need where it's easy.
- Update `DESIGN.md` and the frontend specs for the new home page; rewrite home page tests.
- Full adversarial review (independent Claude reviewer); fixes; PR from `feat-home-desk` to `main`.

## Out of Scope

Decided by the owner on 2026-12-01:

- Accessibility pass, copy and the first-visit hint, real-device acceptance.
- From Saltline, the parts that don't suit the desk:
  - Lower internal resolution and dynamic resolution: the desk is full of small text, which would blur.
  - Auto exposure: the picture would brighten and darken on the way into close-ups.
  - Lens dirt, flares and chromatic aberration: the sun is never in view, and they read as a game camera.
  - Planar reflections and motion blur: high cost, little gain.
  - Film grain.

## Acceptance Criteria

- [ ] The high tier runs smoothly on the owner's M3 Pro, measured after each change.
- [ ] Every work is reachable.
- [ ] CI passes and the PR is merged by the owner.
