import { useCallback } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { parseLook, type FocusableId } from '../domain/look'

/** History state of a close-up entry that the desk pushed itself. */
const deskFocusState = { deskFocus: true } as const
const deskFocusSchema = z.object({ deskFocus: z.literal(true) })

/**
 * The close-up lives in the URL (`?look=keyboard`). Opening one pushes a history
 * entry, so browser back, Android back and the iOS edge swipe all leave it.
 */
export function useDeskNavigation() {
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const look = parseLook(searchParams.get('look'))
  const pushedByDesk = deskFocusSchema.safeParse(location.state).success

  const focus = useCallback(
    (id: FocusableId) => {
      const next = new URLSearchParams(searchParams)
      next.set('look', id)
      navigate({ search: `?${next.toString()}` }, { state: deskFocusState })
    },
    [navigate, searchParams],
  )

  const exit = useCallback(() => {
    if (pushedByDesk) {
      navigate(-1)
      return
    }
    // Opened directly from a shared link: replace instead of leaving the site.
    const next = new URLSearchParams(searchParams)
    next.delete('look')
    const search = next.toString()
    navigate({ search: search ? `?${search}` : '' }, { replace: true })
  }, [navigate, pushedByDesk, searchParams])

  return { look, focus, exit }
}
