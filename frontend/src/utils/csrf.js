import API_BASE_URL from '../config/api'

/**
 * Get a CSRF token from the backend for a POST/PATCH request.
 *
 * Don't read the csrftoken cookie with document.cookie: on the live site the
 * frontend and backend are on different addresses, so the browser hides the
 * backend's cookies from the frontend. The backend returns the token instead.
 */
export async function getCsrfToken(fetchImpl = fetch) {
  // On failure return '' and let the request itself report the problem.
  try {
    const response = await fetchImpl(`${API_BASE_URL}/api/auth/csrf/`, { credentials: 'include' })
    if (!response.ok) return ''
    const data = await response.json()
    return data?.csrfToken || ''
  } catch {
    return ''
  }
}

/** True when a 403 answer is a failed CSRF check, not a missing sign-in. */
export function isCsrfFailure(data) {
  return typeof data?.detail === 'string' && data.detail.includes('CSRF')
}
