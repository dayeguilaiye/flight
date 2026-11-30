# Implement: desk home phase 1

## Checklist

1. Concept frames generated and shared with the owner (`docs/home-desk/`). Final modeling waits for approval; greybox does not.
2. Dependencies pinned in `frontend/package.json`; `pnpm install`; verify the lockfile only adds the new packages.
3. LAN HTTPS preview: `dev:lan` script with `@vitejs/plugin-basic-ssl` enabled only for that script.
4. Content and domain: `works.ts`, `look.ts`, `layout.ts`, `framing.ts`, `timeOfDay.ts`, i18n keys (zh-CN and en).
5. Sticker art (`stickerArt.ts`) and `Sticker2D`; `StickerBook` in page and dialog variants.
6. `HomePage`: WebGL detection, lazy `DeskCanvas`, loading veil, overlay, document title.
7. Desk scene: room with window opening, desk, procedural cutting mat, greybox objects in both layouts, time-of-day lighting, effects with quality tiers.
8. `CameraRig`, `useDeskNavigation`, `FocusableObject`, exits (button, Esc, back, outside tap).
9. `Sticker3D` with `stickerMaterial` (Codex), hover and press, leaving choreography.
10. DOM proxies and Tab order.
11. Tests (Codex drafts; I review) and the rewritten home page test.
12. Browser checks: desktop and phone sizes, day/dusk/night, reduced motion, no WebGL.
13. Codex adversarial review of the phase diff; fix what holds up.

## Status (2026-11-27)

- Done: 1 (frames in `docs/home-desk/`, owner approval pending), 2–11, 12 in the desktop and phone viewports of the in-app browser.
- Codex default model `gpt-6.2-astra` is not available to the owner's ChatGPT account; Codex runs use `-m gpt-6-astra`.
- Not yet verified: a real phone over `pnpm --dir frontend dev:lan`; reduced motion in a real browser setting; the sticker sheen in motion (the shader was checked with the band pinned).
- Found and fixed while verifying: drei `Html` keeps `pointer-events: auto` on its inner wrapper in non-transform mode, which swallowed taps on stickers and gave R3F wrong offsets; objects on the cutting mat were buried under it in the portrait layout; close-ups cropped their stickers.

## Validation

```bash
pnpm --dir frontend typecheck
pnpm --dir frontend test
pnpm --dir frontend build
```

After the build, confirm that three.js only appears in the lazy desk chunk.

## Rollback

All work is on `feat-home-desk`; `main` is untouched until phase 5.
