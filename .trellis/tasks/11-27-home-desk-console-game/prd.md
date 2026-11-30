# Desk home phase 3: handheld console and mini game

## Goal

Replace the console greybox with a finished handheld that the visitor can pick up and play. Parent: `11-27-home-desk`; plan: `docs/home-desk-plan.md` §3 and §10 (phase 3).

## Requirements

- Finished console model; pick-up and put-down choreography; pressable buttons with tactile response; boot animation.
- Mini game (working title 「加练！」): side-scrolling runner on the training field.
  - A, Space or tapping the screen jumps (longer press jumps higher); B or ↓ ducks.
  - Avoid dumbbells and bars; collect coins. 5 coins spawn an ice cream (brief invincibility), 7 coins spawn a sausage (extra life), matching the Pixel Gym prices.
  - Flowers bloom along the ground as the run gets longer. A run lasts 30–90 seconds. The best score is stored locally.
- Move the pixel sprite format and the shared sprites (hero, coin, ice cream, sausage, field tiles, sparkle) to `shared/pixel`; Pixel Gym only changes imports. Add run, jump and duck frames.
- Chiptune sound effects and a short loop.
- Input: on-model buttons, keyboard, touch and gamepad.
- The cartridge sticker carries a small lock badge to signal the owner-only destination.

## Acceptance Criteria

- [ ] A full run is playable with thumbs in portrait, with the keyboard and with a gamepad. (Touch and keyboard checked in the browser at phone and desktop sizes; a real phone and a real gamepad are still to try.)
- [x] Game rule tests pass; existing Pixel Gym tests pass unchanged.
