import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { parseTimeOverride, timeOfDay, type TimeOfDay } from '../domain/timeOfDay'

/** The visitor's local time of day, re-checked every minute; `?time=` overrides it. */
export function useTimeOfDay(): TimeOfDay {
  const [searchParams] = useSearchParams()
  const override = parseTimeOverride(searchParams.get('time'))
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  return override ?? timeOfDay(now)
}
