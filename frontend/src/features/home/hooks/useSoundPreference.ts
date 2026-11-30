import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'

const STORAGE_KEY = 'flight.sound'
const soundSchema = z.enum(['on', 'off'])

function readSound(): boolean {
  try {
    return soundSchema.safeParse(window.localStorage.getItem(STORAGE_KEY)).data !== 'off'
  } catch {
    // Storage can be unavailable (blocked site data); sound simply stays on.
    return true
  }
}

/** Whether the desk may make sound. Defaults to on; the choice is remembered locally. */
export function useSoundPreference() {
  const [soundOn, setSoundOn] = useState(readSound)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, soundOn ? 'on' : 'off')
    } catch {
      // Not remembering the choice is fine.
    }
  }, [soundOn])

  const toggleSound = useCallback(() => setSoundOn((on) => !on), [])
  return { soundOn, toggleSound }
}
