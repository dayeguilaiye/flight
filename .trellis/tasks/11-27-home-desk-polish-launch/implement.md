# Implement: desk home phase 5

Measure after every step: `node shoot2.mjs <plan>` in the session scratchpad (`mkplan.py gpu …` for the GPU timer, `shot` for screenshots) at 1440 × 900 @2 and 2048 × 1152 @2, day, dusk and night, plus a phone.

## Checklist

- [x] Grade effect (`scene/grade.ts`): ACES/AgX mix, split tone, S-curve, saturation, vignette, sRGB dither; per time of day. Final tuning after all lighting changes.
- [x] Room probe (`scene/RoomProbe.tsx`): cube capture with a probe-only room shell, PMREM, re-capture one face per frame on light changes (first capture ~11 ms behind the veil, re-captures ≤1 ms per frame). Environment intensity: day 0.7, dusk 0.6, night 0.4.
- [x] Materials (`materials/`): GPU detail textures per kind, triplanar patch with specular AA, `DeskMaterial` on every material except emissive bits, decals, glass and coffee; paper sheets via `withSurface`; oak normal and roughness maps from the scan (`woodMaps.ts`). The leather bump map is gone.
- [x] Soft shadows (`scene/softShadows.ts`): basic shadow maps and a PCSS `getShadow`; sun ~0.9°, lamp bulb 3.4 cm; umbra and lit pixels skip the filter; a dark lamp skips its lookup.
- [x] Light shafts (`scene/lightShafts.ts`): half-res march through the sun's shadow map, depth-aware blur, air within 0.25–0.9 m of the camera left out; day 0.09, dusk 0.07, night 0.
- [x] Performance: postprocessing's depth of field (fixed full-res passes) replaced by a far-field blur (`scene/focusBlur.ts`); n8ao replaced by a half-res SAO pass merged into the main effect pass (`scene/ambientOcclusion.ts`); SMAA in its own pass (merged, it would blend the pass input and drop the grade). Result: 60 fps in the overview and keyboard close-up at 1440 × 900 @2 and 2048 × 1152 @2 (before: 50 / 46).
- [x] Remove the temporary `DEBUG` URL switches and tune the grade once more (night got more fill: hemisphere 0.68, environment 0.6, lamp 0.75, exposure 0.9).
- [x] Transition: dive targets, peel and flight, timed dive, colored veil, first-trip (1.0 s) and later-trip (0.55 s) timing, pull-out on return, reduced motion. Verified frame by frame from the keyboard and the notebook, and coming back from the GORM page.
- [x] Precompile behind the veil (veil lifts ~2 s, worst frame after it 17 ms); idle frame rate (30 fps after 20 s, verified by counting R3F loops); code splitting checked, nothing worth it (see design).
- [x] DESIGN.md, frontend spec (visual-design: the home desk's 3D rendering), foundation design notes, tests (`domain/departure.test.ts`, `hooks/departureMemory.test.ts`, works veil colors).
- [x] Adversarial review by an independent Claude reviewer. Seven findings held up and are fixed:
  - Idle mode toggled R3F's `frameloop`, which resets its clock: the probe stopped re-capturing for as long as the visit had lasted, dust puffs and sticker shimmers replayed, animations jumped. The canvas now stays on demand and a ticker drives it.
  - The probe never cleared its cube faces (the composer turns `autoClear` off), so moved things (blinds, lamp) stayed in the reflections. Each capture now clears.
  - `compileAsync` built program variants the desk never draws (sRGB output, no environment). It now compiles with a linear half-float target bound, after a placeholder environment of the final size.
  - The return pull-out could finish behind the loading veil; it now waits for `ready`.
  - Surface detail was scaled by one over the object's scale (the pebbles were faceted, instanced leaves had none); it now uses the rotation only.
  - The composites linearized depth with a stale near plane during dives; the near plane is now fixed at 5 mm.
  - The module-level detail textures kept each old renderer alive; they are freed with the canvas.
  - Smaller: the first probe capture runs twice (it was 15% darker), a module reload no longer patches the shadow chunk twice, a cancelled departure is cleared.
  - Not changed: derivatives inside three's spot-light visibility branch (the light is about 0 there); regenerating the detail textures after a WebGL context restore.
- [x] Re-verified after the fixes: load (veil at ~2 s, worst frame after it 17 ms), idle 60 → 30 → 60, 60 fps in every target view, the blinds cycle leaves no trace in reflections, the pebbles, the pull-out on return. 967 tests pass.
- [ ] PR from `feat-home-desk` to `main` when the owner asks.

## Validation

```bash
pnpm --dir frontend typecheck
pnpm --dir frontend exec vitest run
cd frontend && npx --no-install vite build
```
