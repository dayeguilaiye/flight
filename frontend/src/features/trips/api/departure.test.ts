import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../shared/api/errors'
import { getDepartureMinutes, saveDepartureMinutes } from './departure'

function stubFetch(body: string, status = 200) {
  const fetchMock = vi.fn(async (_input: RequestInfo, _init?: RequestInit) => new Response(body, { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('departure minutes client', () => {
  it('reads the saved minutes', async () => {
    const fetchMock = stubFetch('{"minutes":{"ctu-fly/go/taxi":11}}')
    expect(await getDepartureMinutes()).toEqual({ 'ctu-fly/go/taxi': 11 })
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/trips/departure-minutes', expect.objectContaining({ method: 'GET' }))
  })

  it('sends only the given keys and returns the whole map', async () => {
    const fetchMock = stubFetch('{"minutes":{"ctu-fly/go/taxi":11,"ctu-fly/airport/default":22}}')
    expect(await saveDepartureMinutes({ 'ctu-fly/airport/default': 22 })).toEqual({ 'ctu-fly/go/taxi': 11, 'ctu-fly/airport/default': 22 })
    const init = fetchMock.mock.calls[0][1]
    expect(init?.method).toBe('PUT')
    expect(init?.body).toBe('{"minutes":{"ctu-fly/airport/default":22}}')
  })

  it('keeps the server’s error code', async () => {
    stubFetch('{"error":{"code":"owner_required","message":"x"}}', 401)
    const error = await getDepartureMinutes().catch((cause: unknown) => cause)
    expect(error).toBeInstanceOf(ApiError)
    if (!(error instanceof ApiError)) throw new Error('expected ApiError')
    expect(error.publicError.code).toBe('owner_required')
  })

  it.each(['{"minutes":{"a/b":"11"}}', '{"minutes":{"a/b":1.5}}', '{}', 'nope'])('rejects a malformed payload: %s', async (body) => {
    stubFetch(body)
    await expect(getDepartureMinutes()).rejects.toThrow()
  })

  it('rejects a failure without a code, leaving the wording to the caller', async () => {
    stubFetch('<html>', 502)
    const error = await getDepartureMinutes().catch((cause: unknown) => cause)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ApiError)
  })
})
