import { useEffect, useState } from 'react'
import API_BASE_URL from '../config/api'

export default function LogoutPage({ onNavigate }) {
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    async function handleLogout() {
      try {
        const csrfResponse = await fetch(
          `${API_BASE_URL}/api/auth/csrf/`,
          { credentials: 'include' }
        )

        if (!csrfResponse.ok) {
          throw new Error('Unable to get CSRF token')
        }

        const { csrfToken } = await csrfResponse.json()

        const response = await fetch(
          `${API_BASE_URL}/api/auth/logout/`,
          {
            method: 'POST',
            credentials: 'include',
            headers: {
              'X-CSRFToken': csrfToken
            }
          }
        )

        if (!response.ok) {
          throw new Error('Logout failed')
        }

        setStatus('success')
      } catch (error) {
        setStatus('error')
      }
    }

    handleLogout()
  }, [])

  return (
    <section className="account-page page-card">
      <div style={{ textAlign: 'center', padding: '50px 20px' }}>

        {status === 'loading' && (
          <h1>Logging Out...</h1>
        )}

        {status === 'success' && (
          <>
            <h1>Successfully Logged Out</h1>

            <p>
              You have successfully logged out of your account.
            </p>

            <button
              type="button"
              className="account-button-dark"
              onClick={() => onNavigate('sign-in')}
            >
              Return to Sign In
            </button>
          </>
        )}

        {status === 'error' && (
          <>
            <h1>Logout Failed</h1>
            <p>Unable to log out. Please try again.</p>

            <button
              type="button"
              className="account-button-dark"
              onClick={() => window.location.reload()}
            >
              Try Again
            </button>
          </>
        )}

      </div>
    </section>
  )
}