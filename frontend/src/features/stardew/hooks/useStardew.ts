import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, toDisplayError, type DisplayError } from '../../../shared/api/errors'
import * as api from '../api/client'
import type { TaskTree } from '../domain/wiki'
import type { ClipDraft, EventDraft, GameDate, StardewState } from '../types'

/**
 * `gate` asks for the password before the first look; `ready` shows the page,
 * read-only unless `state.canEdit`.
 */
export type StardewPhase = 'checking' | 'gate' | 'ready' | 'unavailable'

const viewOnlyKey = 'flight.stardew.viewOnly'

/** Coming back often fires focus and visibilitychange together; within this time they count as one return. */
const quietRefreshGapMs = 2000

function readViewOnly(): boolean {
  try {
    return window.sessionStorage.getItem(viewOnlyKey) === '1'
  } catch {
    return false
  }
}

function writeViewOnly(value: boolean): void {
  try {
    if (value) window.sessionStorage.setItem(viewOnlyKey, '1')
    else window.sessionStorage.removeItem(viewOnlyKey)
  } catch {
    // Without storage the gate simply shows again on the next visit.
  }
}

export function useStardew() {
  const [phase, setPhase] = useState<StardewPhase>('checking')
  const [state, setState] = useState<StardewState | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<DisplayError | null>(null)
  const [loginError, setLoginError] = useState<DisplayError | null>(null)
  const [unlocking, setUnlocking] = useState(false)
  // Only the newest change may replace the state, so quick taps cannot be
  // overwritten by an older response that arrives late.
  const latest = useRef(0)
  // Changes made here (edits, sign-in, sign-out), so a quiet refresh never
  // competes with them. A ref, because the listeners need the current value.
  const changes = useRef({ started: 0, running: 0 })

  const load = useCallback(async () => {
    setPhase('checking')
    setError(null)
    try {
      const next = await api.getState()
      setState(next)
      setPhase(next.canEdit || readViewOnly() ? 'ready' : 'gate')
    } catch (cause) {
      setError(toDisplayError(cause, 'stardew_load_failed'))
      setPhase('unavailable')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Someone else (another tab, an AI agent) may have changed the data meanwhile,
  // so look again when the user comes back. Focus covers windows side by side,
  // where visibility never changes.
  useEffect(() => {
    if (phase !== 'ready') return
    let refreshing = false
    let finishedAt = -Infinity
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return
      if (refreshing || changes.current.running > 0 || Date.now() - finishedAt < quietRefreshGapMs) return
      refreshing = true
      const { started } = changes.current
      // Nobody asked for this refresh, so a failure stays silent and the old state stays.
      const next = await api.getState().catch(() => null)
      // A change that started meanwhile brings its own, newer state.
      if (next && started === changes.current.started) setState(next)
      refreshing = false
      finishedAt = Date.now()
    }
    const onReturn = () => void refresh()
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
    }
  }, [phase])

  const mutate = useCallback(async (name: string, run: () => Promise<StardewState>, optimistic?: (current: StardewState) => StardewState) => {
    latest.current += 1
    const ticket = latest.current
    changes.current.started += 1
    changes.current.running += 1
    setPending(name)
    setError(null)
    if (optimistic) setState((current) => (current ? optimistic(current) : current))
    try {
      const next = await run()
      if (ticket === latest.current) setState(next)
      return true
    } catch (cause) {
      setError(toDisplayError(cause, 'stardew_action_failed'))
      const expired = cause instanceof ApiError && cause.publicError.code === 'owner_required'
      // Drop the optimistic guess and show what the server really has.
      const fresh = await api.getState().catch(() => null)
      if (ticket === latest.current && fresh) setState(fresh)
      if (expired) setUnlocking(true)
      return false
    } finally {
      changes.current.running -= 1
      if (ticket === latest.current) setPending(null)
    }
  }, [])

  const signIn = useCallback(async (password: string) => {
    changes.current.started += 1
    changes.current.running += 1
    setPending('login')
    setLoginError(null)
    try {
      await api.login(password)
      const next = await api.getState()
      writeViewOnly(false)
      setState(next)
      setError(null)
      setUnlocking(false)
      setPhase('ready')
    } catch (cause) {
      setLoginError(toDisplayError(cause, 'login_failed'))
    } finally {
      changes.current.running -= 1
      setPending(null)
    }
  }, [])

  const skip = useCallback(() => {
    writeViewOnly(true)
    setLoginError(null)
    setUnlocking(false)
    setPhase('ready')
  }, [])

  const signOut = useCallback(async () => {
    changes.current.started += 1
    changes.current.running += 1
    await api.logout().catch(() => undefined)
    changes.current.running -= 1
    writeViewOnly(true)
    setState((current) => (current ? { ...current, canEdit: false } : current))
  }, [])

  const actions = useMemo(
    () => ({
      setDate: (date: GameDate) => mutate('date', () => api.setDate(date), (current) => ({ ...current, date })),
      setCollected: (key: string, collected: boolean) =>
        mutate(`collect:${key}`, () => api.setCollected(key, collected), (current) => ({
          ...current,
          collected: collected ? [...new Set([...current.collected, key])] : current.collected.filter((entry) => entry !== key),
        })),
      addTask: (title: string, parentId: number | null) => mutate('task:add', () => api.addTask(title, parentId)),
      /** Creates a root task with all its subtasks in one request. */
      addTaskTree: (tree: TaskTree) => mutate('task:tree', () => api.addTaskTree(tree)),
      renameTask: (id: number, title: string) => mutate(`task:${id}`, () => api.updateTask(id, { title })),
      setTaskDone: (id: number, done: boolean) =>
        // Shown at once with the server's own rule: finishing takes the subtasks along, reopening reopens what is above.
        mutate(`task:${id}`, () => api.updateTask(id, { done }), (current) => {
          const touched = new Set([id])
          if (done) {
            for (let grew = true; grew; ) {
              grew = false
              for (const task of current.tasks) {
                if (task.parentId !== null && touched.has(task.parentId) && !touched.has(task.id)) {
                  touched.add(task.id)
                  grew = true
                }
              }
            }
          } else {
            const byId = new Map(current.tasks.map((task) => [task.id, task]))
            for (let parent = byId.get(id)?.parentId ?? null; parent !== null && !touched.has(parent); parent = byId.get(parent)?.parentId ?? null) touched.add(parent)
          }
          return { ...current, tasks: current.tasks.map((task) => (touched.has(task.id) ? { ...task, done } : task)) }
        }),
      assignTask: (id: number, assignee: number) => mutate(`task:${id}`, () => api.updateTask(id, { assignee })),
      deleteTask: (id: number) => mutate(`task:${id}`, () => api.deleteTask(id)),
      addClip: (draft: ClipDraft) => mutate('clip:add', () => api.addClip(draft)),
      updateClip: (id: number, draft: ClipDraft) => mutate(`clip:${id}`, () => api.updateClip(id, draft)),
      deleteClip: (id: number) => mutate(`clip:${id}`, () => api.deleteClip(id)),
      addEvent: (draft: EventDraft) => mutate('event:add', () => api.addEvent(draft)),
      updateEvent: (id: number, draft: EventDraft) => mutate(`event:${id}`, () => api.updateEvent(id, draft)),
      deleteEvent: (id: number) => mutate(`event:${id}`, () => api.deleteEvent(id)),
    }),
    [mutate],
  )

  return {
    phase,
    state,
    pending,
    error,
    loginError,
    unlocking,
    actions,
    reload: load,
    signIn,
    signOut,
    skip,
    dismissError: useCallback(() => setError(null), []),
    openUnlock: useCallback(() => {
      setLoginError(null)
      setUnlocking(true)
    }, []),
    closeUnlock: useCallback(() => setUnlocking(false), []),
  }
}

export type StardewActions = ReturnType<typeof useStardew>['actions']
