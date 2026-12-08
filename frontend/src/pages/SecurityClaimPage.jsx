import { useState, useEffect } from 'react'
import API_BASE_URL from '../config/api'
import './SecurityDashboardPage.css'
import { CLAIM_STATUS_LABELS } from '../utils/claimSearch'
import { getCsrfToken } from '../utils/csrf'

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

        // Fetch the original report (details + Security-only photos), and the
        // ranked matches for the lost report the student linked (if any).
        const cleanFormId = (data.report_form_id || '').replace('#', '')
        const cleanLostId = (data.lost_report_form_id || '').replace('#', '')
        if (cleanFormId) {
          const [reportRes, matchesRes] = await Promise.allSettled([
            fetch(`${API_BASE_URL}/api/reports/${cleanFormId}/`, {
              credentials: 'include',
              signal: controller.signal,
            }),
            cleanLostId
              ? fetch(`${API_BASE_URL}/api/reports/${cleanLostId}/matches/`, {
                credentials: 'include',
                signal: controller.signal,
              })
              : Promise.reject(new Error('No linked lost report')),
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
    const question = status === 'approved'
      ? 'Approve this claim? The item will be marked Returned and its reports moved to Archived Reports.'
      : 'Deny this claim?'
    if (!window.confirm(question)) {
      return
    }

    setSaving(true)
    setError('')
    setMessage('')

    try {
      const csrfToken = await getCsrfToken()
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
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.error || 'Unable to update claim.')
      }

      setDetails(data)
      setNotes(data.security_notes || '')
      if (status === 'approved') {
        setMessage('Claim approved. The item was marked Returned, and its reports moved to Archived Reports. Other pending claims on this item were closed.')
        const cleanFormId = (data.report_form_id || '').replace('#', '')
        const reportResponse = await fetch(`${API_BASE_URL}/api/reports/${cleanFormId}/`, { credentials: 'include' })
        if (reportResponse.ok) setReportDetails(await reportResponse.json())
      } else {
        setMessage('Claim denied. The student can send a new claim with more proof.')
      }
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
      const csrfToken = await getCsrfToken()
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
          <h2>{details.item_name || 'Claim'} <span className="security-claim-id">Claim #{details.id}</span></h2>

          <div className="security-records">
            <article className="security-record">
              <h3>Claim Information</h3>
              <p><strong>Item:</strong> {details.item_name || 'Unknown item'}</p>
              <p>Report ID: {details.report_form_id}</p>
              <p>
                <strong>Linked Lost Report:</strong>{' '}
                {details.lost_report_form_id
                  ? `${details.lost_report_form_id}${details.lost_item_name ? ` — ${details.lost_item_name}` : ''}`
                  : 'None selected'}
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
              <p>Student: {details.claimant_name || details.claimant_username}</p>
              <p>Email: {details.claimant_email}</p>
              <p>Claim status: {CLAIM_STATUS_LABELS[details.status] || details.status}</p>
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
              <h3>Match Recommendations</h3>
              {!details.lost_report_form_id ? (
                <p>The student didn't link a lost report, so there are no match scores. Compare their proof with the report details.</p>
              ) : aiMatches.length === 0 ? (
                <p>No found items scored as a match for the linked lost report.</p>
              ) : (
                <>
                  <p className="security-muted">Found items that best match the student's lost report {details.lost_report_form_id}:</p>
                  {aiMatches.slice(0, 3).map((match, idx) => {
                    const id = match.formId || match.form_id
                    const score = match.matchScore ?? match.score
                    return (
                      <div key={id || idx} className={`security-match${id === details.report_form_id ? ' is-claimed' : ''}`}>
                        <p>
                          <strong>{match.itemName || id || `Match #${idx + 1}`}</strong>
                          {score != null ? ` — Score: ${score}%` : ''}
                        </p>
                        <p className="security-muted">
                          {id}{id === details.report_form_id ? ' · the item being claimed' : ''}
                        </p>
                      </div>
                    )
                  })}
                </>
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
                Approve Claim (Item Returned)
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