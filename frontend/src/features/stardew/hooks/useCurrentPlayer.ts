import { useCallback, useState } from 'react'
import { players } from '../types'

const storageKey = 'flight.stardew.player'

function read(): number {
  try {
    const stored = Number(window.localStorage.getItem(storageKey))
    return (players as readonly number[]).includes(stored) ? stored : 0
  } catch {
    return 0
  }
}

/** Which co-op player uses this browser; 0 for nobody in particular. Kept in the browser only, never sent to the server. */
export function useCurrentPlayer(): [number, (player: number) => void] {
  const [player, setPlayer] = useState(read)
  const choose = useCallback((next: number) => {
    setPlayer(next)
    try {
      if (next === 0) window.localStorage.removeItem(storageKey)
      else window.localStorage.setItem(storageKey, String(next))
    } catch {
      // Private browsing may refuse storage; the choice then lasts until the page closes.
    }
  }, [])
  return [player, choose]
}
