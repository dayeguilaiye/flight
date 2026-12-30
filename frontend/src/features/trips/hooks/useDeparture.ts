import { useCallback, useEffect, useState } from 'react'
import { ApiError, toDisplayError, type DisplayError } from '../../../shared/api/errors'
import * as api from '../api/departure'
import { withEdit, withoutEdits, type Minutes, type MinutesMap } from '../domain/departure'

export type DeparturePhase = 'loading' | 'login' | 'ready' | 'unavailable'

function needsLogin(cause: unknown): boolean {
  return cause instanceof ApiError && cause.publicError.code === 'owner_required'
}

/** Loads the owner's saved minutes behind the sign-in, and holds this session's edits on top of them. */
export function useDeparture() {
  const [phase, setPhase] = useState<DeparturePhase>('loading')
  const [saved, setSaved] = useState<MinutesMap>({})
  // Outlives the calculator on screen, so an expired session does not lose what was typed.
  const [edits, setEdits] = useState<MinutesMap>({})
  const [pending, setPending] = useState<'login' | 'save' | 'logout' | null>(null)
  const [error, setError] = useState<DisplayError | null>(null)

  const load = useCallback(async () => {
    setPhase('loading')
    setError(null)
    try {
      setSaved(await api.getDepartureMinutes())
      setPhase('ready')
    } catch (cause) {
      if (needsLogin(cause)) {
        setPhase('login')
        return
      }
      setError(toDisplayError(cause, 'departure_load_failed'))
      setPhase('unavailable')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function signIn(password: string) {
    setPending('login')
    setError(null)
    try {
      await api.login(password)
      await load()
    } catch (cause) {
      setError(toDisplayError(cause, 'login_failed'))
    } finally {
      setPending(null)
    }
  }

  async function signOut() {
    setPending('logout')
    await api.logout().catch(() => undefined)
    setPending(null)
    setSaved({})
    setEdits({})
    setError(null)
    setPhase('login')
  }

  function edit(key: string, value: number, fallback: Minutes) {
    setError(null)
    setEdits((current) => withEdit(key, value, fallback, { edits: current, saved }))
  }

  function discard(dropped: MinutesMap) {
    setError(null)
    setEdits((current) => withoutEdits(current, dropped))
  }

  /** Makes the given edits the owner's defaults; false after a handled error. */
  async function save(minutes: MinutesMap): Promise<boolean> {
    setPending('save')
    setError(null)
    try {
      setSaved(await api.saveDepartureMinutes(minutes))
      setEdits((current) => withoutEdits(current, minutes))
      return true
    } catch (cause) {
      if (needsLogin(cause)) setPhase('login')
      setError(toDisplayError(cause, 'departure_save_failed'))
      return false
    } finally {
      setPending(null)
    }
  }

  const clearError = () => setError(null)

  return { phase, saved, edits, pending, error, reload: load, signIn, signOut, edit, discard, save, clearError }
}
