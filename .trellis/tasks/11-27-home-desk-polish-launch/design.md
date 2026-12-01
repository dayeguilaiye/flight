# Design: desk home phase 5 (polish and launch)

Builds on the phase 1–4 designs. The rendering work follows the approach of Saltline (see the PRD); none of its code is used. Every addition was measured in headless Chrome on the owner's M3 Pro (`frameloop` frames per second, plus a GPU timer for relative cost).

| Viewport (high tier) | Before phase 5 | After |
|---|---|---|
| 1440 × 900 @2, overview | 60 | 60 |
| 1440 × 900 @2, keyboard close-up | 60 | 60 |
| 2048 × 1152 @2 (canvas 3126 × 1758), overview | 58 | 60 |
| 2048 × 1152 @2, keyboard close-up | ~55 | 60 |
| 1920 × 1080 @1 (MSAA), phone 390 × 844 @3 (medium) | 60 | 60 |

## Rendering

### Pipeline (`scene/Effects.tsx`)

Ambient occlusion → depth of field → light shafts → bloom → grade, merged into one full-resolution pass, then SMAA in a pass of its own (merged, SMAA blends the pass's input and would drop everything before it). Each custom effect renders its own small passes in `update()`.

Measured at 9.4 MP, postprocessing's depth of field (full-resolution circle of confusion, mask and four bokeh passes) and n8ao (its own full-resolution composite pass) each cost more than the whole scene. Both were replaced, which is what brought the close-ups back to 60 fps after the materials and soft shadows were added.

### Grade (`scene/grade.ts`)

Replaces Neutral tone mapping and the vignette:

- Exposure, then a mix of ACES (Stephen Hill's fit) and a quarter of AgX (the minimal sigmoid fit), so bright paper and the lamp's pool don't go yellow-white.
- A split tone (cool shadows, warm highlights, blended by luminance), an S-curve, lifted blacks, saturation and a smooth vignette, all on display values.
- Dither of ±1 code value in sRGB space (encode, dither, decode; the pass encodes again on output), so gradients never band. No grain.
- Presets per time of day, eased with the lighting (`approach`). Night got more fill (hemisphere 0.68, environment 0.6, the lamp 0.75), since the room's own reflections are darker than the old studio panels and ACES's toe crushes the darks.

### Room reflections (`scene/RoomProbe.tsx`)

- A cube camera (128 px, half float) above the desk renders the scene plus a probe-only shell on layer 1 (side walls, ceiling and the wall behind the viewer, unlit: the hemisphere's light on the wall color plus a little of the sun's bounce). PMREM turns it into `scene.environment`, replacing the three Lightformer panels.
- Before the first frame it publishes a black placeholder of the final size, so materials compile with an environment map once. The first real capture happens a few frames in, behind the veil, twice (the room reflects its own reflections; one pass is about 15% darker). Every face is cleared first: the composer turns `autoClear` off, and stale depth would keep the lowered blinds or a moved lamp in the reflections. After that, a change in the sun, the ambient light, the lamp or the blinds re-captures one cube face per frame and then runs PMREM, at most every 150 ms (under 1.2 ms a frame). Shadow maps are not redrawn for the probe.

### Materials (`materials/`)

- `recipes.ts`: twelve kinds (paper, plastic, gloss, glaze, terracotta, paint, metal, leather, rubber, plaster, wood, foam), each a tileable GLSL recipe of periodic gradient noise and Worley cells. `surfaces.ts` renders each into a 512 px RGBA texture at startup (albedo variation, roughness variation, normal xy from the height's slope), mipmapped with 16× anisotropy.
- The patch (`onBeforeCompile`) samples it triplanar in object space, scaled to meters by the object's scale, and perturbs the normal in object space, rotated into view space by the object's rotation only (three's normal matrix carries one over the scale, which gave the tiny pebbles hundreds of times the relief). The textures are drawn when the canvas mounts and freed when it unmounts, so they never hold on to an old renderer. Large surfaces add a broad variation from the same texture. Specular anti-aliasing raises roughness where the normal changes within a pixel.
- `<DeskMaterial surface="…">` for JSX materials; `withSurface` for the paper sheets that already bend. Programs are shared per kind. Emissive parts, decals, glass, coffee and the stickers stay plain.
- The oak top keeps its scan; `woodMaps.ts` derives a normal map (darker grain sits lower) and a roughness map (pores duller, the front edge a little polished) from it on the GPU.
- Tuned by zooming in: the gloss smudges and the paint's orange peel were cut back until sunlit keys and the lamp no longer looked dirty or pitted.

### Soft shadows (`scene/softShadows.ts`)

- three r187 samples PCF maps through a hardware comparison sampler, which can't return blocker depth. The canvas uses basic shadow maps, and `installSoftShadows()` replaces their `getShadow` (the last one in the chunk) before anything compiles.
- PCSS: a 12-tap blocker search, then 16 bilinear percentage-closer taps over the penumbra, rotated per pixel by interleaved gradient noise, with a receiver-plane depth bias (clamped).
- The penumbra is the depth difference times `shadow.radius`, which is proportional for orthographic and perspective lights alike: `sunPenumbra` (about 0.9°, a little wider than the real sun) and `spotPenumbra` (the bulb's 3.4 cm).
- Pixels whose search disk is all clear or all blocked (most of the room, shaded by the walls) skip the filter; a dark lamp (`shadow.intensity` 0) skips the lookup.

### Light shafts (`scene/lightShafts.ts`)

- At half resolution, 28 steps from the camera to the surface through the sun's shadow map, stopping at the glass; a Henyey–Greenstein phase (g 0.55). Then a depth-aware blur both ways, added before bloom and the grade.
- Air within 0.25–0.9 m of the camera is left out, so close-ups never look through a veil.
- Day 0.09, dusk 0.07, night none. By day a faint beam shows by the lamp and the window; three times stronger it greyed the desk.

### Depth of field (`scene/focusBlur.ts`) and ambient occlusion (`scene/ambientOcclusion.ts`)

- Far field only (the camera always looks down at its subject): the color is scaled to half resolution keeping only pixels behind the focus band, premultiplied by how far behind, then blurred at a quarter and an eighth. The composite blends toward it by depth, so the subject never smears into the background. Close-ups: 6 cm sharp behind the focus, fully blurred 16 cm beyond; the overview only softens the window and the wall.
- Ambient occlusion: the scalable ambient obscurance estimator at half resolution (12 spiral samples, normals from depth, radius 6 cm), a depth-aware blur, and a joint bilateral upsample in the merged pass. Its contact shading matches n8ao's.

## The transition

- **Timing** (`domain/departure.ts`): a visitor's first trip takes 1.0 s, later ones 0.55 s (`hooks/departureMemory.ts`, local storage). The veil covers the last 40%. With reduced motion only a 0.18 s fade.
- **Peel and flight** (`Sticker3D`): the sticker curls off its object (white back showing), then flies to a point past the top right of the frame, a hand's width in front of the lens, turning to face the viewer with a quarter turn of tumble; hidden once out of frame. A cancelled departure puts it back.
- **Dive** (`CameraRig`): objects carrying a sticker mark their screen or page with a `DiveTarget` (the OLED, the console's LCD, the notebook's spread). The camera blends from where it was to a shot square to that surface (elevation capped at 80°, a level surface keeps its azimuth) with its frame at 55% of the surface, easing in and out. The frame narrows geometrically, so the push keeps its pace. The camera's near plane is fixed at 5 mm (the deepest dive ends about 2 cm from the OLED); it can't follow the camera in, because the composites linearize depth with the near plane they were built with.
- **Cut**: the veil takes the color of the surface (`Work.surface`: the OLED's black, the paper, the console's sky), and the work page opens under it with a view transition.
- **Coming back**: the desk remembers which work it left for. The camera waits inside that surface until the desk is ready and the loading veil starts to lift (`DeskState.ready`), 0.35 s more, then pulls back out over 1.2 s to whichever shot the URL asks for. A departure cancelled by going back is cleared, so coming forward to that history entry doesn't resume it.

## Performance

- **Precompile** (`SceneReady`): `renderer.compileAsync` for every material, then two frames for the effect passes, then the veil lifts. Programs depend on the render target and the environment map, so the compile runs with a linear half-float target bound (like the composer's) and after the probe has published a placeholder environment of its final size. Measured: the veil lifts at about 2 s and the worst frame after it is 17 ms (the stutter used to come after the veil).
- **Idle** (`idle.ts`): the canvas always renders on demand, driven by `FrameTicker`: every display frame, or 30 fps after 20 s without pointer, key, wheel, touch or MIDI input; any input restores full rate. Switching R3F's `frameloop` instead resets its clock to zero, which froze the probe's re-captures and replayed dust puffs and shimmers. Not in the console close-up (a gamepad raises no events) or while leaving. The performance monitor is off while idle.
- **Code splitting**: nothing worth it. The desk chunk (423 KB gzip, down from 516 with n8ao gone) is mostly three, R3F and postprocessing, which the first screen needs; the synth must exist inside the tap that turns sound on (iOS), so loading it asynchronously would risk the first sound for a few kilobytes.
