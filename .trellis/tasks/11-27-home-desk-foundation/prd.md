# Desk home phase 1: foundation, camera, stickers and look

## Goal

Stand up the whole interaction model of the desk with greybox objects, so later phases only replace greyboxes with finished objects. Lock the visual direction with two concept frames before any final modeling.

Parent: `11-27-home-desk`. Owner-facing plan: `docs/home-desk-plan.md` §4–§8 and §10 (phase 1).

## Requirements

- Two concept frames (landscape and portrait) generated under the plan's art direction and confirmed by the owner. Greybox work may proceed before confirmation; final modeling may not.
- `/` renders the 3D desk from a lazily loaded chunk. Other routes do not pull 3D code.
- Greybox of every planned object, placed in a landscape layout (3/4 view) and a portrait layout (near top-down flat lay).
- Desk, cutting mat, time-of-day lighting (day, dusk, night), post effects and adaptive quality tiers.
- Look / play / go / back:
  - Tapping a focusable object (notebook, keyboard, console) moves the camera to that object's close-up.
  - Tapping a sticker leaves for its work, from the overview or from a close-up.
  - Leaving a close-up works through the "← desk" button, Esc, browser or system back, and tapping outside the focused object.
  - The close-up is URL state (`/?look=<object>`); each close-up is a history entry and can be opened directly.
- Unified sticker: art, periodic sheen, hover lift, peel on press, navigation.
- Sticker book: a 2D directory of all works as stickers. It is the no-WebGL page and can be opened from the desk at any time.
- Overlay: wordmark or "← desk", sticker book entry, sound toggle (stored preference only in this phase), language switch, ICP link.
- Works registry as the single source for work routes, sticker copy, target objects and dates.
- Keyboard: every focusable object and sticker is reachable with Tab and has a visible focus indicator and an accessible name.
- A LAN HTTPS dev preview so the owner can test on a phone.

## Acceptance Criteria

- [ ] Concept frames are approved by the owner.
- [ ] On a phone and a desktop: tapping a greybox object moves the camera; all four exits return to the overview.
- [ ] All three stickers open their works; browser back returns to the close-up the visitor left.
- [ ] `/?look=keyboard` opens directly in the keyboard close-up; an unknown `look` value shows the overview.
- [ ] Without WebGL the sticker book is shown and every work is reachable.
- [ ] Tab reaches every object and sticker in a sensible order, with visible focus.
- [ ] Reduced motion replaces camera flights with quick crossfades.
- [ ] `pnpm --dir frontend typecheck`, `pnpm --dir frontend test` and `pnpm --dir frontend build` pass; the work pages' chunks contain no three.js.

## Out of Scope

Final object models and textures (phases 2–4), sound synthesis (phase 2), the mini game (phase 3), toy behaviors (phase 4), final transition choreography and performance tuning on real devices (phase 5).
