import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { clockIn, parseClock, type Clock } from '../domain/schedule'

/** The current wall-clock time in `timeZone`, kept fresh while the page is open. */
export function useTripClock(timeZone: string): Clock {
  const [searchParams] = useSearchParams()
  // `?now=2026-12-26T10:30` previews how the page will look at that moment of the trip.
  const preview = searchParams.get('now')
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const refresh = () => setNow(new Date())
    const timer = window.setInterval(refresh, 30_000)
    // Phones suspend timers in the background, so catch up on return.
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  return useMemo(() => parseClock(preview) ?? clockIn(timeZone, now), [preview, timeZone, now])
}
