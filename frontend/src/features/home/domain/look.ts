import { z } from 'zod'

/** Desk objects that have a close-up. Each one carries the sticker of one work. */
export const focusableIds = ['notebook', 'keyboard', 'console', 'crate', 'globe'] as const
export type FocusableId = (typeof focusableIds)[number]

const lookSchema = z.enum(focusableIds)

/** Reads the `look` search parameter; anything unknown means the overview. */
export function parseLook(value: string | null): FocusableId | null {
  const parsed = lookSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}
