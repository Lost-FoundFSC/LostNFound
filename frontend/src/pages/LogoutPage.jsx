
import { useState } from 'react'
import API_BASE_URL from '../config/api'

export default function LogoutPage({ onNavigate }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleLogout() {
    setLoading(true)
    setError('')

    try {
      const csrfResponse = await fetch(
        `${API_BASE_URL}/api/auth/csrf/`,
        { credentials: 'include' }
      )

      if (!csrfResponse.ok) {
        throw new Error('Unable to initialize sign out.')
      }

      const { csrfToken } = await csrfResponse.json()

      const response = await fetch(
        `${API_BASE_URL}/api/auth/logout/`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'X-CSRFToken': csrfToken,
          },
        }
      )

      if (!response.ok) {
        throw new Error('Unable to sign out.')
      }

      onNavigate('sign-in')

    } catch (error) {
      setError(error.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="account-page page-card">
      <div style={{ textAlign: 'center', padding: '50px 20px' }}>
        <h1>Sign Out</h1>

        <p>Are you sure you want to sign out of your account?</p>

        {error && <p role="alert">{error}</p>}

        <button
          type="button"
          className="account-button-dark"
          onClick={handleLogout}
          disabled={loading}
        >
          {loading ? 'Signing Out...' : 'Confirm Sign Out'}
        </button>
      </div>
    </section>
  )
}

