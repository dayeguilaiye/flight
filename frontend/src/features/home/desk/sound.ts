import { createContext, useContext, useEffect, useMemo, useRef } from 'react'
import { createDeskAudioContext, createDeskSynth, type DeskSynth } from '../audio/deskSynth'

export type DeskSound = {
  /**
   * Plays through the desk synth, creating and waking the audio on first use.
   * Call it from input handlers: iOS only unlocks audio inside a gesture. Does
   * nothing while the sound switch is off, so muted notes never pile up, and
   * returns whether it played.
   */
  play: (play: (synth: DeskSynth) => void) => boolean
}

export const DeskSoundContext = createContext<DeskSound | null>(null)

export function useDeskSound(): DeskSound {
  const sound = useContext(DeskSoundContext)
  if (!sound) throw new Error('useDeskSound must be used inside the desk canvas')
  return sound
}

/** Owns the page's audio. The context is created lazily and suspended while muted, so it never holds the audio session for nothing. */
export function useDeskSoundEngine(soundOn: boolean, maxVoices: number): DeskSound {
  const engine = useRef<{ context: AudioContext; synth: DeskSynth } | null>(null)
  const on = useRef(soundOn)

  useEffect(() => {
    on.current = soundOn
    const current = engine.current
    if (!current) return
    current.synth.setMuted(!soundOn)
    if (soundOn) return
    // Note-offs are skipped while muted, so let everything go now, then freeze the clock once the ramp is done.
    current.synth.allNotesOff()
    const timer = window.setTimeout(() => void current.context.suspend(), 250)
    return () => window.clearTimeout(timer)
  }, [soundOn])

  useEffect(
    () => () => {
      // Other cleanups may still release notes after this one; they must not create a new context.
      on.current = false
      engine.current?.synth.dispose()
      void engine.current?.context.close()
      engine.current = null
    },
    [],
  )

  return useMemo<DeskSound>(
    () => ({
      play(play) {
        if (!on.current) return false
        if (!engine.current) {
          const context = createDeskAudioContext()
          engine.current = { context, synth: createDeskSynth(context, { maxVoices }) }
        }
        const { context, synth } = engine.current
        if (context.state !== 'running') {
          // Sounds queued while the clock was frozen (a play outside a gesture) would all fire at once now; drop the chip ones.
          synth.silenceChip('effects')
          void context.resume()
        }
        play(synth)
        return true
      },
    }),
    [maxVoices],
  )
}
