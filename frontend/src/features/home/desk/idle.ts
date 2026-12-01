import { useCallback, useEffect, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'

const INPUT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const

/**
 * True once the visitor has left the page alone for `ms`; any input ends it.
 * `poke` counts as input too, for input that isn't a DOM event (MIDI notes).
 */
export function useIdle(ms: number) {
  const [idle, setIdle] = useState(false)
  const wake = useRef(() => {})
  useEffect(() => {
    let timer = window.setTimeout(() => setIdle(true), ms)
    wake.current = () => {
      window.clearTimeout(timer)
      setIdle(false)
      timer = window.setTimeout(() => setIdle(true), ms)
    }
    const onInput = () => wake.current()
    for (const name of INPUT_EVENTS) window.addEventListener(name, onInput, { passive: true })
    return () => {
      window.clearTimeout(timer)
      for (const name of INPUT_EVENTS) window.removeEventListener(name, onInput)
    }
  }, [ms])
  const poke = useCallback(() => wake.current(), [])
  return { idle, poke }
}

/**
 * Drives the canvas, which renders on demand: every display frame, or `fps` a
 * second while idle (the dust, steam and sheen keep moving). Switching R3F's
 * `frameloop` instead would reset its clock, and everything timed by it with it.
 */
export function FrameTicker({ fps }: { fps: number | null }) {
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    if (fps) {
      const timer = window.setInterval(() => invalidate(), 1000 / fps)
      return () => window.clearInterval(timer)
    }
    let frame = 0
    const tick = () => {
      invalidate()
      frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [fps, invalidate])
  return null
}
