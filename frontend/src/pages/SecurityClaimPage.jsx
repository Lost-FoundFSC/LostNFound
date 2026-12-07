
import { useState, useEffect } from 'react'
import API_BASE_URL from '../config/api'
import './SecurityDashboardPage.css'

export default function SecurityClaimPage({
  claim,
  onNavigate,
  onOpenReport,
}) {
  const [details, setDetails] = useState(null)
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const claimId = claim?.id

  useEffect(() => {
    if (!claimId) return

    const controller = new AbortController()

    async function loadClaim() {
      setLoading(true)
      setError('')
      setDetails(null)

      try {
        const response = await fetch(
          `${API_BASE_URL}/api/reports/claims/${claimId}/`,
          {
            credentials: 'include',
            signal: controller.signal,
          }
        )

        if (response.status === 401 || response.status === 403) {
          throw new Error('Campus Security access is required.')
        }

        if (!response.ok) {
          throw new Error('Unable to load claim.')
        }

        const data = await response.json()

        if (!controller.signal.aborted) {
          setDetails(data)
          setNotes(data.security_notes || '')
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          setError(err.message)
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    loadClaim()

    return () => controller.abort()
  }, [claimId])

  async function updateClaim(status) {
    if (!window.confirm(`Are you sure you want to ${status === 'approved' ? 'approve' : 'reject'} this claim?`)) {
      return
    }

    setSaving(true)
    setError('')
    setMessage('')

    try {
      const csrfToken = document.cookie
        .split('; ')
        .find(cookie => cookie.startsWith('csrftoken='))
        ?.split('=')[1]

      const response = await fetch(
        `${API_BASE_URL}/api/reports/claims/${claimId}/`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(csrfToken
              ? { 'X-CSRFToken': csrfToken }
              : {}),
          },
          body: JSON.stringify({
            status,
            security_notes: notes,
          }),
        }
      )

      if (response.status === 401 || response.status === 403) {
        throw new Error(
          'Access denied. Check your security login session.'
        )
      }

      if (!response.ok) {
        throw new Error('Unable to update claim.')
      }

      const data = await response.json()

      setDetails(data)
      setNotes(data.security_notes || '')
      setMessage(`Claim successfully ${status}.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="security-dashboard">
      <div className="security-tabs">
        <button
          type="button"
          onClick={() => onNavigate('security-dashboard')}
        >
          Back to Dashboard
        </button>
      </div>

      <header className="security-header">
        <h1>Ownership Verification</h1>
        <p>Review the submitted evidence before making a decision.</p>
      </header>

      {!claimId && <p>No claim selected.</p>}

      {claimId && loading && <p>Loading claim...</p>}

      {error && (
        <p className="security-error" role="alert">
          {error}
        </p>
      )}

      {details && !loading && (
        <div className="security-content">
          <h2>Claim #{details.id}</h2>

          <div className="security-records">
            <article className="security-record">
              <h3>Claim Information</h3>
              <p>Report ID: {details.report_form_id}</p>
              <p>Student: {details.claimant_username}</p>
              <p>Email: {details.claimant_email}</p>
              <p>Status: {details.status}</p>
              <p>
                Submitted: {
                  new Date(details.created_at).toLocaleString()
                }
              </p>

              <button
                type="button"
                onClick={() => onOpenReport({
                  formId: details.report_form_id
                })}
              >
                View Associated Report
              </button>
            </article>

            <article className="security-record">
              <h3>Proof of Ownership</h3>
              <p>{details.ownership_proof}</p>
            </article>
          </div>

          <div className="security-verification">
            <h3>Security Verification Notes</h3>

            <label htmlFor="security-notes">
              Record the reason for your decision.
            </label>

            <textarea
              id="security-notes"
              rows={5}
              value={notes}
              onChange={event => setNotes(event.target.value)}
              placeholder="Enter verification notes..."
              disabled={saving}
            />

            <div className="security-decision-buttons">
              <button
                type="button"
                className="security-approve"
                disabled={saving || !notes.trim()}
                onClick={() => updateClaim('approved')}
              >
                Approve Claim
              </button>

              <button
                type="button"
                className="security-reject"
                disabled={saving || !notes.trim()}
                onClick={() => updateClaim('rejected')}
              >
                Reject Claim
              </button>
            </div>

            {saving && <p>Saving decision...</p>}

            {message && (
              <p className="security-success" role="status">
                {message}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
