import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { parseStoredTime, parseTimeOverride, timeOfDay, type TimeChoice } from '../domain/timeOfDay'

const STORAGE_KEY = 'flight.time'

function readChoice(): TimeChoice {
  try {
    return parseStoredTime(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    // Storage can be unavailable (blocked site data); the desk simply follows the clock.
    return 'auto'
  }
}

function storeChoice(choice: TimeChoice) {
  try {
    if (choice === 'auto') window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, choice)
  } catch {
    // Not remembering the choice is fine.
  }
}

/**
 * The time of day on the desk: `?time=` in the URL, then the visitor's remembered
 * choice, then their local clock, re-checked every minute.
 */
export function useTimeOfDay() {
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [stored, setStored] = useState(readChoice)
  const [chosenHere, setChosenHere] = useState(false)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  // A choice made by hand outranks the link the visitor came in on. The entries behind a
  // close-up carry the same `?time=`, so each one is cleaned as the visitor gets back to it.
  useEffect(() => {
    if (!chosenHere || !searchParams.has('time')) return
    const next = new URLSearchParams(searchParams)
    next.delete('time')
    const search = next.toString()
    // The state says whether the desk pushed this entry (see `useDeskNavigation`); it has to survive.
    navigate({ search: search ? `?${search}` : '' }, { replace: true, state: location.state })
  }, [chosenHere, location.state, navigate, searchParams])

  const choose = useCallback((next: TimeChoice) => {
    storeChoice(next)
    setStored(next)
    setChosenHere(true)
    // The clock may have moved on since the last check.
    setNow(new Date())
  }, [])

  const override = chosenHere ? null : parseTimeOverride(searchParams.get('time'))
  const choice = override ?? stored
  return { time: choice === 'auto' ? timeOfDay(now) : choice, choice, choose }
}
