import { z } from 'zod'
import { ApiError, publicErrorSchema } from '../../../shared/api/errors'
import type { MinutesMap } from '../domain/departure'

export { login, logout } from '../../../shared/api/auth'

const path = '/api/v1/trips/departure-minutes'
const errorEnvelopeSchema = z.object({ error: publicErrorSchema })
const minutesSchema = z.object({ minutes: z.record(z.string(), z.number().int().min(0).max(1440)) })

async function requestMinutes(init: RequestInit): Promise<MinutesMap> {
  const response = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json' } })
  const payload: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    const decoded = errorEnvelopeSchema.safeParse(payload)
    // Without a code from the server the caller's own fallback says more than a generic one.
    throw decoded.success ? new ApiError(decoded.data.error) : new Error(`HTTP ${response.status}`)
  }
  return minutesSchema.parse(payload).minutes
}

/** The owner's saved lengths. Rejects with `owner_required` when not signed in. */
export function getDepartureMinutes(): Promise<MinutesMap> {
  return requestMinutes({ method: 'GET' })
}

/** Saves the given keys, leaves the others alone, and returns them all. */
export function saveDepartureMinutes(minutes: MinutesMap): Promise<MinutesMap> {
  return requestMinutes({ method: 'PUT', body: JSON.stringify({ minutes }) })
}
