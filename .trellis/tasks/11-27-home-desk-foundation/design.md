# Design: desk home phase 1

Concept frames: `docs/home-desk/concept-desktop.jpg`, `docs/home-desk/concept-phone.jpg`.

## Surface brief

```yaml
mode: experience
job: "Play with the desk; open a work through its sticker"
primary_action: "Tap a sticker"
density: airy
motion: choreographed
variance: high
theme: scene-driven (time of day), overlay on paper
accent: shared terracotta (stickers), moss (cutting mat)
required_states: [loading, overview, focus, leaving, no-webgl, reduced-motion]
responsive_fallback: "Portrait flat-lay layout below aspect 0.85; sticker book without WebGL"
```

This deliberately departs from the current `DESIGN.md` rule that the home page is an editorial row index. Phase 5 updates `DESIGN.md` and the specs; until then this document is the source of truth for the home page.

## Dependencies

Pinned exact versions, added by editing `package.json` and running `pnpm install` (never `pnpm add`, which re-resolves the `latest` specifiers):

| Package | Version | Why |
|---|---|---|
| three | 0.187.0 | renderer |
| @react-three/fiber | 9.8.2 | React renderer for three (React 19 peer) |
| @react-three/drei | 10.7.9 | `Html` proxies, `PerformanceMonitor`, `RoundedBox`, soft shadows |
| @react-three/postprocessing, postprocessing | 3.2.2, 6.39.6 | AO, depth of field, bloom, vignette, anti-aliasing |
| @types/three (dev) | 0.187.0 | types |
| @vitejs/plugin-basic-ssl (dev) | 2.3.0 | LAN HTTPS preview for phones |

No global store: the close-up lives in the URL and transient desk state is React state inside the desk (matches `state-management.md`). No physics engine and no GSAP in this phase.

## Modules

```text
features/home/
├── pages/HomePage.tsx            # picks desk or sticker book, owns document title
├── content/works.ts              # registry: id, path, desk object, i18n keys, launch date, owner-only
├── domain/look.ts                # FocusableId, parseLook(searchParams) via zod
├── domain/layout.ts              # DeskObjectId, two layouts: placements + camera shots, layoutForAspect
├── domain/framing.ts             # camera position for a shot (fov, aspect)
├── domain/timeOfDay.ts           # day | dusk | night from a Date, `?time=` override
├── hooks/useDeskNavigation.ts    # look from URL; focus / exit
├── desk/DeskCanvas.tsx           # lazy chunk: Canvas, scene, effects, proxies, leaving choreography
├── desk/scene/*.tsx              # Room, Lighting, Effects, CameraRig
├── desk/objects/*.tsx            # Greybox objects, FocusableObject wrapper
├── desk/sticker/*                # stickerArt (SVG source), Sticker3D, stickerMaterial (peel + sheen)
├── desk/quality.ts               # WebGL detection and quality tiers
├── overlay/DeskOverlay.tsx       # wordmark or back, sticker book, sound, language, hint, ICP
└── stickerbook/*                 # StickerBook (page and dialog variants), Sticker2D
```

## Navigation and state

- `look` search param is the only source of truth for the close-up. `parseLook` accepts `notebook | keyboard | console`; anything else means the overview.
- `focus(id)` pushes `?look=id` with history state `{ deskFocus: true }`.
- `exit()` goes back one entry when that state is present, otherwise replaces the URL with `/`. So browser back, Android back and iOS edge swipe all leave the close-up, and a directly opened close-up still has a working exit.
- Esc calls `exit()` while focused. Tapping anything outside the focused object (room, desk, other objects, empty space via `onPointerMissed`) calls `exit()`.
- Leaving for a work: the desk keeps `leaving: WorkId` state; the sticker peels, the camera dives toward the object, a paper-colored veil fades in, then `navigate(path, { viewTransition: true })`. Reduced motion skips the dive and uses a short fade.
- Sound preference is stored as `flight.sound` (`on | off`), parsed with zod; no audio is produced in this phase.

## Layouts and camera

- Units are meters; the desk top is `y = 0`; `+x` right, `+z` toward the viewer. The desk is 1.6 × 0.8 m against a back wall, with a window in the left wall so daylight rakes across the desk.
- `layoutForAspect(aspect)`: `portrait` below 0.85, else `landscape`.
- A camera shot is `{ target, azimuth, elevation, frame: [w, h], fov }`; `framing.ts` places the camera at the distance that fits the frame for the current aspect. Every focusable object has a shot in each layout.
- `CameraRig` damps position and look-at toward the active shot each frame (interruptible, ~0.35 s smooth time), snaps on first mount, and adds a small pointer parallax in the overview on fine pointers. Reduced motion snaps behind a short veil fade.
- Landscape overview: 3/4 view, elevation ≈ 52°. Portrait overview: near top-down flat lay, keyboard along the bottom with its right end cropped, lamp and plant cut by the top edge.

## Objects and interaction

- Focusable objects: notebook, keyboard, console. Each is wrapped by `FocusableObject`: hover lift (overview, fine pointer), click to focus, click while another object is focused to exit.
- Toys (lamp, mug, plant, calendar, paper plane, headphones, sticky note, sticker sheet) are greyboxes without behavior, except the sticker sheet, which opens the sticker book.
- Stickers sit on the notebook's GORM page corner, the keyboard's top panel and the console's cartridge. Clicking a sticker stops propagation and starts leaving.

## Sticker

- One SVG source (`stickerArt.ts`) renders the 2D sticker and is rasterized to a 512 px texture for 3D: white die-cut border, terracotta disc, white paper plane, a small "FLIGHT" ring.
- 3D sticker: subdivided plane with a `MeshStandardMaterial` extended through `onBeforeCompile` (`stickerMaterial.ts`): `peel` curls the sticker from one edge around a small cylinder, the back face shows white backing paper, and a diagonal sheen band sweeps across on a per-sticker phase. Hover sets `peel ≈ 0.12`; press animates it toward 1.

## Accessibility

- Each focusable object and sticker has a DOM proxy `<button>` positioned with drei `Html`. Proxies ignore pointer events (pointer input goes to the canvas) but are reachable with Tab, carry an accessible name and show a visible focus ring and label.
- While a close-up is open, other objects' proxies leave the tab order.
- The sticker book is a native `<dialog>` over the desk and the whole page without WebGL.

## Quality tiers

- `high` (fine pointer, wide screens): DPR ≤ 2, 2048 soft shadows, AO, depth of field, bloom, vignette. Edges get MSAA ×4 below 1.5 DPR and SMAA above it.
  - No MSAA on dense screens: MSAA and N8AO together drew 34 fps instead of 60 on an M3 Pro at 1440 × 900, 2× DPR; either one alone held 60.
  - N8AO's transparency mode is off. It switches itself on when it finds a transparent material (glass, steam, dust, printed decals) and then renders the scene twice more every frame.
  - No film grain. At full density it read as noise all over the picture (removed 2026-12-01).
- `medium` (default on touch devices): DPR ≤ 1.75, 1024 shadows, depth of field only in close-ups, bloom, vignette.
- `low`: DPR 1, 512 shadows, vignette only.
- Every tier keeps the canvas within 5.5 million device pixels (`PIXEL_BUDGET` in `support.ts`, about a 14-inch MacBook Pro screen at 2× DPR). Larger windows lower the DPR instead of dropping a tier; on a scaled external display the system downsamples anyway.
- drei `PerformanceMonitor` starts four seconds after the scene is ready (shader compilation slows the first seconds everywhere), only ever steps down, and steps down only below 40 fps. drei's default holds 120 Hz screens to 60 fps, which dropped an M3 Pro to `medium` a few seconds in. Stepping back up made struggling devices oscillate, and drei counts every incline toward its flip-flop fallback, which dropped healthy devices to `low`.
- Known upstream leak: unmounting `N8AO` does not free its depth atlas and quad resources (n8ao's `dispose()` is shallow). Because tiers only step down, this happens at most once per session, so it is bounded; revisit if tiers ever change more often.
- Rendering stops while the page is hidden (browsers pause `requestAnimationFrame`).

## Testing

- Unit: registry invariants, `parseLook`, layout completeness and bounds, framing math, time of day.
- Behavior: `useDeskNavigation` focus/exit with a memory router; sticker book links; home page without WebGL (jsdom) shows the sticker book and the ICP link.
- Visual and interaction checks in the browser preview at desktop and phone sizes.
