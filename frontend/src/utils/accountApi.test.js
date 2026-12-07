import { describe, expect, it, vi } from 'vitest'
import {
  ApiError, SignedOutError, bestMatch, cancelMyReport, describeScorer, loadAccount, loadMyReports,
} from './accountApi'

const reply = (status, body) => vi.fn().mockResolvedValue({
  ok: status >= 200 && status < 300, status, json: async () => body,
})

describe('accountApi', () => {
  it('sends the session cookie so any session sign-in works', async () => {
    const fetchMock = reply(200, [])
    await loadMyReports(fetchMock)
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/reports\/mine\/$/)
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include', method: 'GET' })
  })

  it('treats 401 and 403 as signed out', async () => {
    await expect(loadAccount(reply(401, {}))).rejects.toBeInstanceOf(SignedOutError)
    await expect(loadAccount(reply(403, { detail: 'Authentication credentials were not provided.' })))
      .rejects.toBeInstanceOf(SignedOutError)
  })

  it('does not mistake a failed CSRF check for being signed out', async () => {
    const error = await cancelMyReport('L#1', 'found_it', '', reply(403, { detail: 'CSRF Failed: token missing.' })).catch(e => e)
    expect(error).toBeInstanceOf(ApiError)
  })

  it('sends the CSRF token from the account call when cancelling', async () => {
    await loadAccount(reply(200, { name: 'A', email: 'a@farmingdale.edu', csrfToken: 'tok123' }))
    const fetchMock = reply(200, { status: 'cancelled' })
    await cancelMyReport('L#910000004', 'found_it', 'note', fetchMock)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toMatch(/\/api\/reports\/mine\/L910000004\/cancel\/$/)
    expect(options.method).toBe('POST')
    expect(options.headers['X-CSRFToken']).toBe('tok123')
    expect(JSON.parse(options.body)).toEqual({ reason: 'found_it', note: 'note' })
  })

  it('passes on the backend message', async () => {
    const error = await cancelMyReport('L#1', 'found_it', '', reply(400, { detail: 'Choose a reason from the list.' })).catch(e => e)
    expect(error.message).toBe('Choose a reason from the list.')
  })

  it('finds the best match and describes the scorer', () => {
    expect(bestMatch({ matches: [{ score: 40 }, { score: 91 }] }).score).toBe(91)
    expect(bestMatch({ matches: [] })).toBeNull()
    expect(describeScorer({ source: 'claude', aiModel: 'claude-sonnet-4-6', promptVersion: 'v3' }).long)
      .toBe('Scored by Claude AI (claude-sonnet-4-6, prompt v3)')
    expect(describeScorer({ source: 'fallback' }).isAi).toBe(false)
  })
})
