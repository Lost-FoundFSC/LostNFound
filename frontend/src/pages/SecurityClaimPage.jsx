import { useState, useEffect } from 'react'
import API_BASE_URL from '../config/api'
import './SecurityDashboardPage.css'

function getCsrfToken() {
  return document.cookie
    .split('; ')
    .find(cookie => cookie.startsWith('csrftoken='))
    ?.split('=')[1]
}

export default function SecurityClaimPage({
  claim,
  onNavigate,
  onOpenReport,
}) {
  const [details, setDetails] = useState(null)
  const [reportDetails, setReportDetails] = useState(null)
  const [aiMatches, setAiMatches] = useState([])
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const claimId = claim?.id

  useEffect(() => {
    if (!claimId) return

    const controller = new AbortController()

    async function loadClaimAndContext() {
      setLoading(true)
      setError('')
      setDetails(null)
      setReportDetails(null)
      setAiMatches([])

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
        if (controller.signal.aborted) return

        setDetails(data)
        setNotes(data.security_notes || '')

        // Fetch the original report (details + Security-only photos) and AI matches
        const cleanFormId = (data.report_form_id || '').replace('#', '')
        if (cleanFormId) {
          const [reportRes, matchesRes] = await Promise.allSettled([
            fetch(`${API_BASE_URL}/api/reports/${cleanFormId}/`, {
              credentials: 'include',
              signal: controller.signal,
            }),
            fetch(`${API_BASE_URL}/api/reports/${cleanFormId}/matches/`, {
              credentials: 'include',
              signal: controller.signal,
            }),
          ])

          if (reportRes.status === 'fulfilled' && reportRes.value.ok) {
            const reportData = await reportRes.value.json()
            if (!controller.signal.aborted) setReportDetails(reportData)
          }

          if (matchesRes.status === 'fulfilled' && matchesRes.value.ok) {
            const matchesData = await matchesRes.value.json()
            const list = Array.isArray(matchesData)
              ? matchesData
              : matchesData.matches || matchesData.results || []
            if (!controller.signal.aborted) setAiMatches(list)
          }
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

    loadClaimAndContext()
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
      const csrfToken = getCsrfToken()
      const response = await fetch(
        `${API_BASE_URL}/api/reports/claims/${claimId}/`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(csrfToken ? { 'X-CSRFToken': csrfToken } : {}),
          },
          body: JSON.stringify({
            status,
            security_notes: notes,
          }),
        }
      )

      if (response.status === 401 || response.status === 403) {
        throw new Error('Access denied. Check your security login session.')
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

  async function updateReportStatus(newStatus, label) {
    if (!details?.report_form_id) return
    if (!window.confirm(`Mark report ${details.report_form_id} as "${label}" and move it to the archive?`)) {
      return
    }

    setSaving(true)
    setError('')
    setMessage('')

    try {
      const csrfToken = getCsrfToken()
      const cleanFormId = details.report_form_id.replace('#', '')
      const response = await fetch(
        `${API_BASE_URL}/api/reports/${cleanFormId}/`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(csrfToken ? { 'X-CSRFToken': csrfToken } : {}),
          },
          body: JSON.stringify({ status: newStatus }),
        }
      )

      if (!response.ok) {
        throw new Error('Unable to update report status.')
      }

      const updatedReport = await response.json()
      setReportDetails(updatedReport)
      setMessage(`Report ${details.report_form_id} marked as ${label} and archived.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const cleanFormId = (details?.report_form_id || '').replace('#', '')

  return (
    <section className="security-dashboard">
      <div className="security-tabs">
        <button type="button" onClick={() => onNavigate('security-dashboard')}>
          Back to Dashboard
        </button>
      </div>

      <header className="security-header">
        <h1>Ownership Verification</h1>
        <p>Compare the student's claim against the original report, photos, and AI recommendations.</p>
      </header>

      {!claimId && <p>No claim selected.</p>}
      {claimId && loading && <p>Loading claim...</p>}
      {error && <p className="security-error" role="alert">{error}</p>}

      {details && !loading && (
        <div className="security-content">
          <h2>Claim #{details.id}</h2>

          <div className="security-records">
            <article className="security-record">
              <h3>Claim Information</h3>
              <p>Report ID: {details.report_form_id}</p>
              <p>
                <strong>Linked Lost Report:</strong>{' '}
                {details.lost_report_form_id || 'None selected'}
              </p>

              {details.lost_report_form_id && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenReport({ formId: details.lost_report_form_id })
                  }
                >
                  Open Linked Lost Report
                </button>
              )}
              <p>Student: {details.claimant_username}</p>
              <p>Email: {details.claimant_email}</p>
              <p>Status: {details.status}</p>
              <p>Submitted: {new Date(details.created_at).toLocaleString()}</p>

              <button
                type="button"
                onClick={() => onOpenReport({ formId: details.report_form_id })}
              >
                Open Full Report Page
              </button>
            </article>

            <article className="security-record">
              <h3>Student's Proof of Ownership</h3>
              <p>{details.ownership_proof}</p>
            </article>

            {reportDetails && (
              <article className="security-record">
                <h3>Original Report Details</h3>
                <p><strong>Item:</strong> {reportDetails.itemName || reportDetails.item_name}</p>
                <p><strong>Category:</strong> {reportDetails.category}</p>
                <p><strong>Location:</strong> {reportDetails.campusLocation || reportDetails.campus_location || 'N/A'}</p>
                <p><strong>Report Status:</strong> {reportDetails.status}</p>
                <p><strong>Description:</strong> {reportDetails.description}</p>

                {Array.isArray(reportDetails.images) && reportDetails.images.length > 0 && (
                  <div style={{ marginTop: '0.75rem' }}>
                    <p><strong>Security-Only Photos:</strong></p>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      {reportDetails.images.map(img => (
                        <img
                          key={img.id}
                          src={`${API_BASE_URL}/api/reports/${cleanFormId}/images/${img.id}/`}
                          alt="Report evidence"
                          style={{ width: '110px', height: '110px', objectFit: 'cover', borderRadius: '6px' }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </article>
            )}

            <article className="security-record">
              <h3>AI Matching Recommendations</h3>
              {aiMatches.length === 0 ? (
                <p>No AI match recommendations available for this report.</p>
              ) : (
                aiMatches.slice(0, 3).map((match, idx) => (
                  <div key={match.formId || match.form_id || idx} style={{ marginBottom: '0.75rem' }}>
                    <p>
                      <strong>{match.formId || match.form_id || `Match #${idx + 1}`}</strong>
                      {match.score != null ? ` — Score: ${match.score}%` : ''}
                    </p>
                    {match.explanation && <p>{match.explanation}</p>}
                  </div>
                ))
              )}
            </article>
          </div>

          <div className="security-verification">
            <h3>Security Verification Notes</h3>
            <label htmlFor="security-notes">
              Record the reason for your decision (required for approving or denying).
            </label>

            <textarea
              id="security-notes"
              rows={5}
              value={notes}
              onChange={event => setNotes(event.target.value)}
              placeholder="e.g., Details match uploaded photo, or denied because item does not match student's description..."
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
                Deny Claim
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => updateReportStatus('returned', 'Returned')}
              >
                Mark Returned &amp; Archive
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => updateReportStatus('closed', 'Closed')}
              >
                Mark Closed &amp; Archive
              </button>
            </div>

            {saving && <p>Saving decision...</p>}
            {message && <p className="security-success" role="status">{message}</p>}
          </div>
        </div>
      )}
    </section>
  )
}