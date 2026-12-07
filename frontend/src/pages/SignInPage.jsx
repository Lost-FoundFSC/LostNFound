
import { useState } from 'react'
import Icon from '../components/Icon'
import { AUTH_FIELD_NAMES, AUTH_ROLES } from '../data/fieldDefinitions'
import { validateLoginId, validateSignIn } from '../auth/fscEmail'
import './SignInPage.css'
import API_BASE_URL from '../config/api'

/**
 * Page 2 — Sign In.
 * Students sign in with a RAM ID (R + 8 digits) or an @farmingdale.edu email.
 * Campus Security signs in with an @farmingdale.edu email only.
 * Rules live in src/auth/fscEmail.js.
 * Authentication is handled by the Django backend.
 * Account roles and credentials are verified server-side.
 * Remember Me controls session expiration.
 * Users are redirected to their respective dashboards after authentication.
 */
export default function SignInPage({ onNavigate }) {
  const [role, setRole] = useState(AUTH_ROLES.STUDENT)
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [notice, setNotice] = useState('')
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()

    if (loading) return

    const result = validateSignIn({ loginId, password, role })
    setErrors(result.errors)
    setNotice('')

    if (!result.valid) return

    setLoading(true)

    try {
      const csrfResponse = await fetch(
        `${API_BASE_URL}/api/auth/csrf/`,
        { credentials: 'include' }
      )

      if (!csrfResponse.ok) {
        throw new Error('Unable to initialize authentication.')
      }

      const { csrfToken } = await csrfResponse.json()

      const response = await fetch(
        `${API_BASE_URL}/api/auth/login/`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': csrfToken,
          },
          body: JSON.stringify({
            loginId: result.loginId,
            password,
            role,
            rememberMe,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Unable to sign in.')
      }

      setLoginId(result.loginId)

      if (data.role === AUTH_ROLES.CAMPUS_SECURITY) {
        onNavigate('security-dashboard')
      } else if (data.role === AUTH_ROLES.STUDENT) {
        onNavigate('my-account')
      } else {
        setNotice('Unable to identify account role.')
      }

    } catch (error) {
      setNotice(error.message || 'Sign in failed.')
    } finally {
      setPassword('')
      setLoading(false)
    }
  }

  function handleLoginIdBlur() {
    if (!loginId) return
    const result = validateLoginId(loginId, role)
    setErrors(current => ({
      ...current,
      loginId: result.error || undefined
    }))
  }

  function changeRole(nextRole) {
    setRole(nextRole)
    setNotice('')
    setErrors({})
  }

  const isStudent = role === AUTH_ROLES.STUDENT
  const loginLabel = isStudent
    ? 'RAM ID or FSC Email'
    : 'FSC Email Address'

  const loginPlaceholder = isStudent
    ? 'R01234567 or you@farmingdale.edu'
    : 'you@farmingdale.edu'

  return (
    <section className="signin-page" aria-labelledby="signin-heading">
      <div className="signin-panel">
        <header className="signin-heading">
          <h1 id="signin-heading">Welcome Back!</h1>
          <p>Sign in to your FSC Lost &amp; Found account.</p>
        </header>

        <form className="signin-form" onSubmit={handleSubmit} noValidate>
          <fieldset className="signin-role-fieldset" disabled={loading}>
            <legend>Sign in as</legend>

            <div className="signin-role-selector">
              <label className={`signin-role-option ${role === AUTH_ROLES.STUDENT ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name={AUTH_FIELD_NAMES.ROLE}
                  value={AUTH_ROLES.STUDENT}
                  checked={role === AUTH_ROLES.STUDENT}
                  onChange={() => changeRole(AUTH_ROLES.STUDENT)}
                />
                <Icon name="graduation" size={22}/>
                <span>Student</span>
              </label>

              <label className={`signin-role-option ${role === AUTH_ROLES.CAMPUS_SECURITY ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name={AUTH_FIELD_NAMES.ROLE}
                  value={AUTH_ROLES.CAMPUS_SECURITY}
                  checked={role === AUTH_ROLES.CAMPUS_SECURITY}
                  onChange={() => changeRole(AUTH_ROLES.CAMPUS_SECURITY)}
                />
                <Icon name="shield" size={22}/>
                <span>Campus Security</span>
              </label>
            </div>
          </fieldset>

          <div className="signin-field">
            <label htmlFor="signin-login-id">{loginLabel}</label>

            <div className="signin-input-wrap">
              <Icon name={isStudent ? 'signin' : 'mail'} size={23}/>

              <input
                id="signin-login-id"
                type="text"
                inputMode={isStudent ? 'text' : 'email'}
                name={AUTH_FIELD_NAMES.LOGIN_ID}
                value={loginId}
                onChange={e => {
                  setLoginId(e.target.value)
                  setNotice('')
                  setErrors(current => ({
                    ...current,
                    loginId: undefined
                  }))
                }}
                onBlur={handleLoginIdBlur}
                placeholder={loginPlaceholder}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                disabled={loading}
                aria-invalid={Boolean(errors.loginId)}
                aria-describedby={
                  errors.loginId
                    ? 'signin-login-id-error'
                    : 'signin-login-id-hint'
                }
              />
            </div>

            {errors.loginId
              ? <p id="signin-login-id-error" className="signin-error" role="alert">
                  {errors.loginId}
                </p>
              : <p id="signin-login-id-hint" className="signin-hint">
                  {isStudent
                    ? 'Use your RAM ID (R + 8 digits) or your @farmingdale.edu email.'
                    : 'Use your @farmingdale.edu email.'}
                </p>}
          </div>

          <div className="signin-field">
            <label htmlFor="signin-password">Password</label>

            <div className="signin-input-wrap">
              <Icon name="lock" size={23}/>

              <input
                id="signin-password"
                type={showPassword ? 'text' : 'password'}
                name={AUTH_FIELD_NAMES.PASSWORD}
                value={password}
                onChange={e => {
                  setPassword(e.target.value)
                  setNotice('')
                  setErrors(current => ({
                    ...current,
                    password: undefined
                  }))
                }}
                placeholder="Enter your password"
                autoComplete="current-password"
                required
                disabled={loading}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={
                  errors.password
                    ? 'signin-password-error'
                    : undefined
                }
              />

              <button
                className="signin-eye"
                type="button"
                disabled={loading}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword(current => !current)}
              >
                <Icon name={showPassword ? 'eye-off' : 'eye'} size={22}/>
              </button>
            </div>

            {errors.password && (
              <p id="signin-password-error" className="signin-error" role="alert">
                {errors.password}
              </p>
            )}
          </div>

          <div className="signin-extras">
            <label className="signin-remember">
              <input
                type="checkbox"
                name={AUTH_FIELD_NAMES.REMEMBER_ME}
                checked={rememberMe}
                disabled={loading}
                onChange={e => setRememberMe(e.target.checked)}
              />
              <span>Remember Me</span>
            </label>

            <button
              type="button"
              className="signin-text-action"
              disabled={loading}
              onClick={() => setNotice('Password recovery is not available yet.')}
            >
              Forgot Password?
            </button>
          </div>

          <button
            className="signin-submit"
            type="submit"
            disabled={loading}
          >
            {loading ? 'Signing In...' : 'Sign In'}
          </button>

          <button
            className="signin-back"
            type="button"
            disabled={loading}
            onClick={() => onNavigate('my-account')}
          >
            View Demo Account →
          </button>

          {notice && (
            <p className="signin-notice" role="status">
              {notice}
            </p>
          )}
        </form>

        <button
          type="button"
          className="signin-back"
          disabled={loading}
          onClick={() => onNavigate('home')}
        >
          <span aria-hidden="true">←</span> Back to Home
        </button>

        <img
          className="signin-footer-logo"
          src="/images/branding/fsc-lost-found-horizontal.png"
          alt="FSC Lost & Found"
        />
      </div>
    </section>
  )
}
