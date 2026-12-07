import API_BASE_URL from '../config/api'
import { formIdForUrl } from './reportView'

/**
 * Student account API (backend/reports/views.py, /api/reports/mine/...).
 *
 * This file does not sign anyone in. Every request sends the browser's
 * session cookie (credentials: 'include'), so once the team's sign-in creates
 * a Django session, the dashboard works with no changes here. If sign-in ends
 * up using tokens instead, add the Authorization header in apiFetch only.
 */

/** The request was refused because nobody is signed in (401/403). */
export class SignedOutError extends Error {
  constructor() {
    super('Sign in to see your reports.')
    this.name = 'SignedOutError'
  }
}

/** The backend refused the request for another reason; message is safe to show. */
export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

// CSRF token from GET /api/reports/mine/account/, sent with POST requests.
let csrfToken = ''

function csrfFromCookie() {
  if (typeof document === 'undefined') return ''
  const cookie = document.cookie.split('; ').find(part => part.startsWith('csrftoken='))
  return cookie ? decodeURIComponent(cookie.split('=')[1]) : ''
}

async function apiFetch(path, { method = 'GET', body, fetchImpl = fetch } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (method !== 'GET') {
    const token = csrfToken || csrfFromCookie()
    if (token) headers['X-CSRFToken'] = token
  }
  const response = await fetchImpl(`${API_BASE_URL}${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  if (response.status === 401) throw new SignedOutError()
  if (response.status === 403) {
    // DRF answers 403 both when nobody is signed in and for a failed CSRF check.
    if (typeof data?.detail === 'string' && data.detail.includes('CSRF')) {
      throw new ApiError('Your session needs a refresh. Reload the page and try again.', 403)
    }
    throw new SignedOutError()
  }
  if (!response.ok) {
    const message = data?.detail || 'Something went wrong. Please try again.'
    throw new ApiError(typeof message === 'string' ? message : 'Something went wrong. Please try again.', response.status)
  }
  return data
}

/** { name, email, isCampusSecurity } for whoever is signed in. Throws SignedOutError if nobody is. */
export async function loadAccount(fetchImpl) {
  const data = await apiFetch('/api/reports/mine/account/', { fetchImpl })
  if (data?.csrfToken) csrfToken = data.csrfToken
  return { name: data?.name || '', email: data?.email || '', isCampusSecurity: Boolean(data?.isCampusSecurity) }
}

/** Every report (open and archived) with the signed-in student's email, newest first. */
export async function loadMyReports(fetchImpl) {
  const data = await apiFetch('/api/reports/mine/', { fetchImpl })
  return Array.isArray(data) ? data : []
}

/** Full details of one of the student's own reports. */
export function loadMyReport(formId, fetchImpl) {
  return apiFetch(`/api/reports/mine/${formIdForUrl(formId)}/`, { fetchImpl })
}

/** AI match results for one of the student's own lost reports. */
export function loadMyReportMatches(formId, fetchImpl) {
  return apiFetch(`/api/reports/mine/${formIdForUrl(formId)}/matches/`, { fetchImpl })
}

/** Cancel one of the student's own reports. It moves to the archive; nothing is deleted. */
export async function cancelMyReport(formId, reason, note = '', fetchImpl) {
  if (!csrfToken) {
    try { await loadAccount(fetchImpl) } catch { /* the POST below reports the problem */ }
  }
  return apiFetch(`/api/reports/mine/${formIdForUrl(formId)}/cancel/`, {
    method: 'POST', body: { reason, note }, fetchImpl,
  })
}

/** Best score among the matches, or null. */
export function bestMatch(result) {
  const matches = (result?.matches || []).filter(m => Number.isFinite(m.score))
  if (!matches.length) return null
  return matches.reduce((best, m) => (m.score > best.score ? m : best))
}

/** How the scores were made, in words people understand. */
export function describeScorer(result) {
  if (result?.source === 'claude') {
    const details = [result.aiModel, result.promptVersion && `prompt ${result.promptVersion}`].filter(Boolean)
    return { short: 'Claude AI', long: `Scored by Claude AI${details.length ? ` (${details.join(', ')})` : ''}`, isAi: true }
  }
  if (result?.source === 'fallback') {
    return { short: 'Backup scorer', long: 'Scored by the backup scorer (no AI). Claude was not available for this check.', isAi: false }
  }
  return { short: '', long: '', isAi: false }
}
