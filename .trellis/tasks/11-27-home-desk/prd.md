# Desk home page

## Goal

Replace the editorial list home page with an interactive 3D desk. Every object on the desk can be played with; objects that stand for a work carry the same "Flight sticker", and tapping a sticker is the one way to enter that work. The page should feel polished and surprising on both phones and desktops.

The approved owner-facing plan, including the visual direction and the phase split, is `docs/home-desk-plan.md` (approved 2026-11-27).

## Owner requirements

- Everything on the desk is interactive, but entering a work has one clear, unified affordance: a sticker that stands out without looking out of place.
- GORM vs sqlc is a spread in the study notebook; future learning notes become further pages.
- Music theory is represented by a 25-key (two-octave) mini MIDI keyboard. Tapping it moves the camera to it, where it can be played.
- Pixel Gym is represented by a handheld console. Picking it up lets the visitor play a built-in mini game.
- Leaving any close-up works the same way everywhere.
- Phone and desktop are both first-class.

## Constraints

- The ICP registration link stays visible on the home page.
- Work URLs (`/gorm-vs-sqlc`, `/music-theory`, `/fitness`) are unchanged. Work pages must not load any 3D code.
- All copy exists in `zh-CN` and `en` through the shared typed resources.
- The LLM API tester stays off the home page. No "coming soon" placeholders.
- No user-generated content (comments, chat, leaderboards).
- The 3D desk needs a complete non-WebGL path (the sticker book) and a reduced-motion behavior.

## Task map

| Child | Scope | Share of work |
|---|---|---|
| `11-27-home-desk-foundation` | Concept frames, dependencies, greybox desk in two layouts, lighting and quality tiers, look/play/go/back model, unified exit, URL state, stickers, sticker book, overlay | ~25% |
| `11-27-home-desk-notebook-keyboard` | Final notebook with page curl and the GORM spread; final MIDI keyboard with synth, chord display, pads, knobs, Web MIDI | ~20% |
| `11-27-home-desk-console-game` | Final console with pick-up; the mini game; shared pixel sprites; gamepad | ~20% |
| `11-27-home-desk-toys-ambience` | Lamp, paper plane, mug, plant, calendar, window, headphones, sticky note; dust, steam, time-of-day transitions, foley | ~15% |
| `11-27-home-desk-polish-launch` | Full sticker-to-work transition, rendering quality (materials, room reflections, soft shadows, grade, light shafts), performance, spec and DESIGN.md updates, review, merge | ~20% |

Children run in this order; each one starts after the previous one is accepted on a phone and a desktop. All work stays on `feat-home-desk` and merges to `main` once, at the end of the last child.

## Cross-child acceptance

- [ ] From the overview, every work is one tap away through its sticker, and also reachable from the sticker book.
- [ ] Leaving a close-up works through the desk button, Esc, browser or system back, and tapping outside, for every focusable object.
- [ ] Runs smoothly on a desktop and a recent phone (targets in `docs/home-desk-plan.md` §8.4).
- [ ] Keyboard-only and screen-reader use reach every interactive object; reduced motion and no-WebGL paths work.
- [ ] Both languages are complete; the ICP link is visible.
