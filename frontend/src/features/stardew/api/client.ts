import { z } from 'zod'
import { ApiError, publicErrorSchema } from '../../../shared/api/errors'
import type { TaskTree } from '../domain/wiki'
import { stardewStateSchema, type ClipDraft, type EventDraft, type GameDate, type StardewState } from '../types'

export { login, logout } from '../../../shared/api/auth'

const errorEnvelopeSchema = z.object({ error: publicErrorSchema })
const base = '/api/v1/stardew'

async function request(path: string, method: string, body?: unknown): Promise<StardewState> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    const decoded = errorEnvelopeSchema.safeParse(payload)
    throw new ApiError(decoded.success ? decoded.data.error : { code: 'request_failed' })
  }
  return stardewStateSchema.parse(payload)
}

export const getState = () => request('/state', 'GET')
export const setDate = (date: GameDate) => request('/date', 'PUT', date)
export const setCollected = (key: string, collected: boolean) => request('/collected', 'PUT', { key, collected })

export const addTask = (title: string, parentId: number | null) => request('/tasks', 'POST', { title, parentId })
export const addTaskTree = (tree: TaskTree) => request('/tasks/tree', 'POST', tree)
export const updateTask = (id: number, patch: { title?: string; done?: boolean; assignee?: number }) => request(`/tasks/${id}`, 'PATCH', patch)
export const deleteTask = (id: number) => request(`/tasks/${id}`, 'DELETE')

export const addClip = (draft: ClipDraft) => request('/clips', 'POST', draft)
export const updateClip = (id: number, draft: ClipDraft) => request(`/clips/${id}`, 'PUT', draft)
export const deleteClip = (id: number) => request(`/clips/${id}`, 'DELETE')

export const addEvent = (draft: EventDraft) => request('/events', 'POST', draft)
export const updateEvent = (id: number, draft: EventDraft) => request(`/events/${id}`, 'PUT', draft)
export const deleteEvent = (id: number) => request(`/events/${id}`, 'DELETE')
