import { describe, expect, it, vi } from 'vitest'
import { getCsrfToken, isCsrfFailure } from './csrf'

const reply = (status, body) => vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body })

describe('getCsrfToken', () => {
  it('asks the backend for the token instead of reading cookies', async () => {
    const fetchMock = reply(200, { csrfToken: 'tok123' })
    expect(await getCsrfToken(fetchMock)).toBe('tok123')
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/auth\/csrf\/$/)
    expect(fetchMock.mock.calls[0][1]).toEqual({ credentials: 'include' })
  })

  it('returns an empty token when the backend cannot be reached', async () => {
    expect(await getCsrfToken(reply(500, {}))).toBe('')
    expect(await getCsrfToken(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))).toBe('')
  })

  it('tells a CSRF failure apart from being signed out', () => {
    expect(isCsrfFailure({ detail: 'CSRF Failed: CSRF token missing.' })).toBe(true)
    expect(isCsrfFailure({ detail: 'Authentication credentials were not provided.' })).toBe(false)
  })
})
