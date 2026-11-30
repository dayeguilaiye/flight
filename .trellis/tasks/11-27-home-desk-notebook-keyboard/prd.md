# Desk home phase 2: notebook and MIDI keyboard

## Goal

Replace the notebook and keyboard greyboxes with finished, playable objects. Parent: `11-27-home-desk`; plan: `docs/home-desk-plan.md` §3 and §10 (phase 2).

## Requirements

- Notebook: finished model; drag the page corner to turn pages with a real curl; tap page edges or use ←/→ to turn; inside cover, the GORM vs sqlc handwritten spread (zh and en), blank pages; the sticker sits on the GORM spread.
- MIDI keyboard: finished 25-key model with OLED screen, 4 pads, 2 knobs, pitch wheel, octave buttons.
  - Multi-touch play and glissando; computer keyboard mapping in the close-up.
  - Three voices (piano, electric piano, 8-bit) and reverb, from a home-owned Web Audio synth (the music-theory AudioEngine stays untouched).
  - OLED shows note names and the detected chord name.
  - Pads play a chord progression; knobs switch voice and reverb; the pitch wheel bends and springs back.
  - Web MIDI input plays and lights the virtual keys where the browser supports it.
  - Portrait close-up shows about one and a half octaves and pans with the octave buttons; landscape shows all keys.
- Handwriting font is subset to the glyphs actually used.

## Acceptance Criteria

- [ ] On a phone: turn pages; press a chord and read its name.
- [ ] On a desktop: play with the computer keyboard; a connected MIDI keyboard plays.
- [ ] Chord detection and synth voice tests pass.
