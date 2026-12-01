# Design: desk home phase 4 (desk toys and ambience)

Builds on the phase 1–3 designs. Everything here is a toy: none of it leaves the desk (only stickers do), and in a close-up a tap on any toy goes back to the desk, as before.

## The room and the window

- **The window moved to the back wall,** left of center, 1.36 × 0.88 m with four columns of panes and a transom. The landscape overview now looks a little flatter (elevation 40°, target lifted and pulled back) so the window shows across the top of the frame, as in the concept image. On phones (top-down) only its light shows.
- **The sun comes through it from the back left,** so shadows fall toward the viewer and the window bars stripe the desk. The wall pieces around the opening cast shadows, so daylight only reaches the desk through the window. Presets (direction toward the sun):
  - day `(−1.3, 2.3, −2.4)`, warm white, crisp;
  - dusk `(−2.4, 1.15, −1.9)`, low, orange, raking to the right;
  - night `(−1.0, 1.9, −2.4)`, faint blue moonlight; the lamp carries the room.
- **Time of day eases.** Lighting keeps its current values and moves them toward the preset every frame (about three seconds), so crossing 16:30 or 19:00, or switching `?time=`, never pops. The window's view cross-fades in step.
- **The view outside** is a painted backdrop 1.2 m behind the wall: three Codex images (day, then dusk and night edited from the day image so the composition never changes) of low-rise apartments, trees and a hazy skyline. Unlit, slightly brighter than the room by day.
- **A small airliner** crosses the sky band about once a minute (first one a few seconds in); by day a faint contrail, at night only a blinking beacon. None with reduced motion.
- **Venetian blinds.** A tap on the window lowers them: slats unstack from under the headrail, then tilt open once nearly down, and the sun comes through in stripes (real shadows from the slats). A second tap raises them. A rattle and a clack.
- **The desk** is an oak top from a Codex scan (four glued planks), the scan on a plane over a rounded box in the oak's average tone.

## Toys

| Toy | Tap | Drag | Sound |
|---|---|---|---|
| Lamp | switch on/off (flickers once coming on) | the shade: the light aims at the desk under the pointer, shadows follow | push switch |
| Paper plane | throw along its nose | flick: the direction picks the work it flies to | whoosh, landing tap |
| Mug | a sip (lifts, tips, coffee drops); when empty, a refill | — | sip and clink; a rising pour |
| Plant | it shakes | — | rustle |
| Calendar | the page flips over the rings to the next update | — | page turn |
| Headphones | sound on/off, mirrored with the corner button | — | a chime when sound comes on |
| Sticky note | it flutters | peel it off the pad and stick it on any upward surface | peel, pat |
| Window | blinds down/up | — | rattle |
| Bare desk or mat | a little dust rises | — | a breath |

- **Lamp.** An architect's lamp: weighted base with a terracotta push switch, double rods, terracotta joints, a dome shade lined in cream that glows when lit. The spot light is in the shade. It is on by default only at night; a click overrides that until the time of day changes. Its strength depends on the time of day (a warm pool by day, the room's light at night). The aim is kept for the visit.
  - Its shadow camera starts 10 cm from the bulb. three's default near plane (0.5 m) is farther than the desk, which left the whole pool unshadowed; any closer and the lamp's own rods shade its pool. Dark, it skips its shadow pass.
- **Paper plane** (`domain/paperPlane.ts`, tested):
  - The flick's direction across the desk picks the landing spot whose bearing is closest, never the one it lies at.
  - Each layout has one spot beside each work, with a spread of yaws it may rest at and still clear its neighbours, and a loop around the room. The loop has bounds (the room, and on a phone the screen) and a pace: a phone's smaller loop is flown at 0.65 of the speed, so it reads the same on screen.
  - The path is made of pieces that meet without a kink:
    - 10 cm straight out of the hand along the throw. A throw out of bounds leaves the hand turned away instead, as little as it can be.
    - The shortest curve that never turns tighter than the loop's own tightest bend (a Dubins path), joining the loop along its direction.
    - At least most of a lap (more on a phone's small loop), sinking over the last part.
    - Another such curve to the touchdown, lined up with a yaw inside the spot's spread.
  - Where the curves join and leave the loop is searched for: the least turning, never out of bounds, a glide at least 2.1 times longer than the height it loses, and as short a flight as that allows.
  - Heights by distance: a steep climb that levels off at the loop, a small swell on it, the sink, then a glide that flares to touch down. Fast off the hand, cruising, slowing on the glide. Bank follows the turn rate, smoothed.
  - It touches down, the landing sound plays, and it skids onto its spot.
  - On landing, that work's sticker shimmers: its edge waves and two bright sweeps cross it. Screen readers hear where it landed. From the keyboard, each throw goes to the next work in turn.
- **Mug.** A lathe-turned mug on a terracotta coaster. Four sips, then a refill. Steam is a twisting noise wisp (after Bruno Simon's coffee smoke); it swells after a sip or refill, catches the room's light, and is gone when the mug is empty or with reduced motion.
- **Plant.** An echeveria rosette on the golden angle: outer leaves long and flat, inner ones small and upright, blushing terracotta at the tips; pot, saucer, soil, pebbles. It starts with 14 leaves and grows one per visit (counted once per browser session in local storage), up to 44. This visit's leaf grows in at the center after the desk appears.
- **Calendar.** An A-frame stand with rings. The front page is today (month on a terracotta band, the day large, the weekday, "Today"). Each tap flips the page over the top to the back, curling as it goes; the pages underneath are the site's updates, newest first (`content/changelog.ts`, for now each work going live), then round to today.
- **Headphones.** Over-ear, lying flat; a small green light on the right cup shows sound is on.
- **Sticky note.** A yellow pad; the top note carries the first-visit hint in the notebook's handwriting fonts (the font subset now includes it). Peeled, it curls while carried and follows the upward surface under the pointer (desk, mat, notebook, keyboard, console).
  - Once stuck, it is held in that object's own space, so it rides along when the object moves (a hovered notebook lifts, the console is picked up, the mat turns on a phone).
  - Desk objects name their groups (`desk:<id>`; the console's is the group that is picked up), and the note keeps the name, not the object. The desk is rebuilt after visiting a work, and the note finds its holder again.
  - In a close-up, taps go through the note to whatever it is on.

## Ambience

- **Dust.** Motes drift slowly through the air over the desk. Each one is lit only if it is in a beam:
  - **Window:** follow the ray back to the window plane; the opening, the bars and the lowered blinds all count.
  - **Lamp:** inside its cone, falling off with distance.

  They are soft, warm specks, not stars. With reduced motion they hold still.
- **Puffs.** A tap on the bare desk or mat raises a little cloud, up to four at a time. Ending a drag is not a tap, so a flick or a carried note never raises dust.
- **Foley.** Short noise and sine gestures in `audio/foley.ts`, through the room bus. Measured peaks run from −23.5 to −33 dBFS, well under a piano note (−16).

## Taps

R3F sends a click to everything that was under the pointer when it went down. So the end of any drag (aiming the lamp, flicking the plane, carrying the note, turning a page, panning the keyboard) lands as a click on whatever it ends over. Every tap handler checks `isTap`: a click that travelled more than 6 px is not a tap.

## Shared state

- **Discrete state** lives in `DeskState` and re-renders: lamp on, blinds down, sound on, and their toggles.
- **Per-frame values** go in a mutable `DeskStage`: sun direction, colour and intensity; blinds progress; the lamp's position, aim and level; sticker shimmers; dust puffs. The lighting, window and lamp write them, and the dust, steam and stickers read them without re-rendering.
- **What lasts for the visit** is kept in module scope: the lamp's choice and aim, the blinds, the plane's spot, the stuck note, the calendar page, the coffee. Navigating to a work and back keeps the desk as it was left.

## Sound

Turning sound on (the corner button or the headphones) wakes the audio in the sound engine's effect. React runs it in the same task as the tap, which iOS still counts as the gesture, so the chime that answers the switch plays at once.

## Fixed along the way

- **Cyan speckles in bright highlights.** The film grain was a soft-light blend applied before tone mapping. Over HDR values it goes negative and speckled bright paper cyan; the notebook under the lamp showed it. Grain and vignette now come after tone mapping, at a lower opacity. (The grain was removed altogether on 2026-12-01; see the foundation design's quality tiers.)
