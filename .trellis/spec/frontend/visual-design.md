# Visual Design Guidelines

> The project has one visual family with mode-specific expression. These are project conventions, not a replacement for a feature's UX brief.

## Visual Point of View

The default Flight language is quiet utilitarian editorial: warm-neutral surfaces, strong typographic hierarchy, generous but purposeful spacing, restrained borders, and a small amount of feature-owned color. It should feel like a carefully edited personal tool library, not a generic SaaS template.

The visual system must support both practical tools and more expressive experiments. A calculator or data view prioritizes scanability; a home page or showcase may use asymmetry, imagery and choreography when those choices communicate the subject.

## Source of Truth and Decision Order

1. Product facts and task requirements win.
2. Root `DESIGN.md` supplies the implemented visual tokens and named design rules; `.impeccable/design.json` is its renderable sidecar, not a second source of truth.
3. This document defines project-wide implementation defaults.
4. A surface mode defines density, motion and composition emphasis.
5. A feature may introduce a local accent or visual treatment only when it remains accessible and explains the feature.

Do not copy a third-party skill's complete structure into the repository. Borrow a useful principle, translate it into this document, and make the resulting rule testable.

## Surface Variables

Every new surface or major feature brief should state these variables:

```yaml
mode: operate | persuade | read | experience
density: airy | comfortable | dense
motion: none | subtle | choreographed
variance: low | medium | high
theme: light | dark | system
accent: shared | feature-owned
```

These are descriptive controls, not a license to add decoration. `operate` and `dense` surfaces should normally use low variance and subtle motion. `experience` surfaces may use higher variance or choreography when the interaction has a clear purpose.

## Tokens

The first frontend scaffold should define semantic tokens in `frontend/src/shared/styles/`. Start with this baseline and adjust only through a documented design decision:

```css
:root {
  --color-canvas: #f7f6f3;
  --color-surface: #ffffff;
  --color-surface-muted: #efeee9;
  --color-ink: #171717;
  --color-muted: #6b6b67;
  --color-line: rgb(23 23 23 / 0.1);
  --color-focus: #2457c5;
  --radius-control: 0.375rem;
  --radius-surface: 0.75rem;
}
```

Use semantic names instead of scattering hex values through JSX. One feature may choose one accent token, but semantic success, warning and error colors remain distinct and must not be replaced by the feature accent.

## Typography

- Use one primary sans-serif family for UI, forms and data. Prefer a self-hosted or locally available family with a complete fallback stack; do not fetch Google Fonts at runtime.
- Use a display or serif face only when the surface is genuinely editorial, experiential or publication-like. Do not mix families inside a headline merely to make it look designed.
- Keep display headings wide enough to read naturally. A heading that wraps into six short lines is a layout failure; change width, scale or copy before adding decorative line breaks.
- Use monospace only for code, keyboard shortcuts, technical identifiers and data where the distinction helps.
- Do not use typography as a substitute for missing content or product proof.

## Layout and Surfaces

- Prefer CSS Grid for intentional multi-column layouts and declare the mobile collapse in the same component.
- Use asymmetry only when it improves hierarchy or expresses the feature. Do not use mathematically complex flexbox width calculations.
- Cards are optional. Use spacing, grouping and dividers when elevation does not communicate hierarchy.
- Choose one radius family per surface. Small controls may be more rounded than large surfaces, but the rule must be consistent.
- Avoid heavy shadows, neon glows, decorative crosshair lines, ornamental metadata strips and default glassmorphism.
- Gradients, grain, glass and high-motion effects are opt-in materials. A feature must state what they communicate and provide a solid, accessible fallback.
- Never force a hero, bento grid or AIDA sequence onto a tool surface that is primarily for completing a task.

## Color and Theme

- Start from the shared neutral palette and add at most one feature accent per surface.
- Do not default to AI-purple, saturated multi-color gradients or arbitrary color changes between sections.
- A surface chooses light, dark or system theme at its root. Sections must not randomly invert the theme.
- Test text, controls, focus rings, helper text and error states against their actual background. Target WCAG AA contrast.

### Convention: Contrast-paired accent tokens

**What**: When a shared accent is intentionally soft, define a darker feature-local or system-level variant for small text and light-on-accent labels instead of changing hue or accepting a near miss.

**Why**: The same terracotta or moss can pass for large marks while failing WCAG AA by a small amount for course indices, key labels, or compact status text. A named darker pair preserves the visual family and makes the safe use explicit.

```css
/* Shared expressive color for large or non-text emphasis. */
--signal: #d46b45;

/* Small text and white-on-accent state require the AA pair. */
--signal-accessible: #b34e33;
--moss-accessible: #626d59;
```

Do not lower opacity on already-muted small text without checking the composited color against its real surface.

## Motion

- Motion communicates hierarchy, storytelling, feedback or state transition. “It looks cool” is not a reason.
- Default to CSS transitions, IntersectionObserver or Motion for local interaction and entry reveals. Use GSAP only for genuine pinning, scrubbing or complex timeline work.
- Animate `transform` and `opacity` where possible. Do not drive continuous scroll or pointer values through React state.
- Every motion effect must have a `prefers-reduced-motion` fallback. Scroll hijacks, perpetual loops and magnetic effects must collapse to a usable static state.
- Cleanup observers, animation contexts and event listeners when a component unmounts.

## Assets and Content

- Use real or generated assets when imagery carries meaning. Do not create fake screenshots from empty rectangles.
- A tool UI may be its own visual asset; do not add decorative photography just to satisfy a landing-page rule.
- Do not invent testimonials, logos, metrics, engineering specifications or precision numbers.
- Visible copy should be plain, specific and consistent within one surface. Avoid generic startup phrases and decorative labels that do not help the user.
- Do not use emojis as structural UI or decoration. Use accessible icons from the project's chosen icon family.

## Accessibility and Responsive Quality

- Semantic HTML is required. Interactive controls must be keyboard-operable and have visible focus.
- Forms use labels above controls, helper text where needed and errors below the relevant control. Placeholder text is not a label.
- Loading, empty, error and success states are designed as part of the surface, not added after the happy path.
- Responsive behavior is explicit below 768px. High-variance layouts become a clear single-column flow unless horizontal interaction is the feature itself.
- Check both theme modes when supported, keyboard-only operation, narrow widths and reduced motion before declaring a surface complete.

## Routed Tool Frames

### Convention: Page-owned visual composition

**What**: `src/app` owns route selection and providers, but each independent tool page owns its header, home link, language-control placement, title treatment, and responsive frame.

**Why**: Flight hosts unrelated tools. A mandatory router-level header would force one task model and density onto every feature, while a visually neutral router still preserves stable direct URLs and shared accessibility contracts.

```tsx
// Correct: routing composes independent surfaces without shared visual chrome.
<Routes>
  <Route element={<HomePage />} path="/" />
  <Route element={<LlmApiTesterPage />} path="/llm-api-tester" />
  <Route element={<MusicTheoryPage />} path="/music-theory/*" />
</Routes>
```

```tsx
// Wrong: a global visual wrapper dictates every tool's composition.
<AppHeader />
<Routes>{/* unrelated tools */}</Routes>
```

Shared providers and focus/contrast rules remain application-wide; visual framing does not.

## Feature-owned Expressive Treatments

### Convention: Scoped game-like styling with vendored display fonts

**What**: A feature may adopt a strong expressive treatment (for example the `/fitness` pixel-game look) when the owner asks for it. Keep its palette, borders and keyframes in one feature stylesheet under a single root class (`.fit`), and draw small artwork in code (pixel maps rendered as `shape-rendering="crispEdges"` SVG) instead of shipping bitmaps.

**Why**: The treatment explains the feature (earn, collect, eat) without leaking into other surfaces, and code-drawn sprites stay crisp at any scale and are testable (rectangular rows, palette coverage).

- Vendor a display font as the feature's own `woff2` files plus its licence under `src/features/<feature>/assets/fonts/`; do not add an npm font package just for one feature. In this repo `pnpm add` re-resolves the `latest` specifiers in `package.json`, which silently bumps unrelated majors in the lockfile.
- Pixel faces are illegible for small digits and letters (Pixelify Sans `5` reads as `S`, `C` as `O` below ~16px). Use them only for headings, large numbers and primary buttons; keep body copy, hints and small buttons in the body face.
- Anchor popovers so they cannot overflow a 375px viewport; prefer an in-flow action bar for interactive prompts inside dense grids, and keep `role="tooltip"` content non-interactive.

### Convention: The home desk's 3D rendering

**What**: The home page (`src/features/home/desk/`) is a React Three Fiber scene rendered for presentation. New objects and effects follow its pipeline instead of three's defaults:

- **Materials.** Every lit, non-emissive material is `<DeskMaterial surface="paper|plastic|gloss|glaze|terracotta|paint|metal|leather|rubber|plaster|wood|foam" … />`. Its surface detail (albedo and roughness variation and a normal, generated on the GPU in `materials/recipes.ts`) is projected in object space, so geometry needs no UVs for it. A material with its own shader patch adds detail with `withSurface(material, kind)`. Emissive parts, printed decals, glass and liquids stay plain `meshStandardMaterial`.
- **Shadows.** The canvas uses basic shadow maps; `scene/softShadows.ts` replaces their lookup with PCSS. A shadow-casting light sets `shadow.radius` from `sunPenumbra` or `spotPenumbra` (it is the penumbra factor, not a blur radius) and sets `shadow.intensity` to 0 while it is dark. Don't switch the canvas back to PCF shadows.
- **Reflections.** `scene/RoomProbe.tsx` captures the room as `scene.environment` and re-captures when the light changes; don't add a separate environment map.
- **Effects** (`scene/Effects.tsx`), in order: ambient occlusion, far-field depth of field, window light shafts, bloom, the grade (tone mapping, color, vignette, dither), then SMAA in a pass of its own. Custom effects render their own small passes in `update()` and merge into one full-resolution pass. No film grain.
- **Works.** An object that carries a work's sticker also renders a `DiveTarget` at the screen or page the camera dives into, and the work's `surface` color in `content/works.ts` colors the veil over the cut.

**Why**: The desk's look comes from these parts working together (the grade is tuned to the room's reflections, the soft shadows to the window). Postprocessing's stock depth of field and n8ao cost more than the whole scene at 2× density, so cheaper equivalents live in `scene/`. Every addition is measured on the owner's M3 Pro (headless Chrome, 1440 × 900 and 2048 × 1152 at 2×) and the high tier must hold 60 fps.

## Review Checklist

- [ ] The surface mode and visual variables are declared.
- [ ] The layout serves the user's task rather than a fashionable pattern.
- [ ] Shared tokens are used instead of one-off colors and radii.
- [ ] There is one clear accent and one coherent theme per surface.
- [ ] Motion has a reason, cleanup and reduced-motion fallback.
- [ ] All important states and narrow-screen behavior are visible in the design.
- [ ] No AI template tells, fake proof or inaccessible controls were introduced.
