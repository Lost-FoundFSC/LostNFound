import { useEffect, useState } from 'react'
import API_BASE_URL from '../config/api'
import './ItemDetailsPage.css'
import { loadMyReports } from '../utils/accountApi'
import { getCsrfToken, isCsrfFailure } from '../utils/csrf'
import { linkProblem } from '../utils/claimLinking'

export default function ItemDetailsPage({ report, session, onNavigate }) {
  const [showClaimForm, setShowClaimForm] = useState(false)
  const [ownershipProof, setOwnershipProof] = useState('')
  const [lostReports, setLostReports] = useState([])
  const [unlinkableReports, setUnlinkableReports] = useState([])
  const [lostReportsLoaded, setLostReportsLoaded] = useState(false)
  const [selectedLostReport, setSelectedLostReport] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [securityReport, setSecurityReport] = useState(null)
  const [securityError, setSecurityError] = useState('')
  const [securityPhotos, setSecurityPhotos] = useState(null)
  const [photoError, setPhotoError] = useState('')

  useEffect(() => {
    if (!report?.formId) return undefined

    const controller = new AbortController()
    async function loadSecurityDetails() {
      try {
        const formId = report.formId.replace('#', '')
        const response = await fetch(
          `${API_BASE_URL}/api/reports/${formId}/`,
          { credentials: 'include', signal: controller.signal },
        )

        if (response.status === 401 || response.status === 403) return
        if (!response.ok) throw new Error('Authorized report details could not be loaded.')

        const data = await response.json()
        if (!controller.signal.aborted) setSecurityReport(data)
      } catch (error) {
        if (error.name !== 'AbortError' && !controller.signal.aborted) {
          setSecurityError(
            error instanceof TypeError
              ? 'Unable to connect to the report service. Public item information is still available.'
              : error.message || 'Authorized report details could not be loaded.',
          )
        }
      }
    }

    loadSecurityDetails()
    return () => controller.abort()
  }, [report?.formId])

  useEffect(() => {
    if (!session?.authenticated || session?.role === 'campusSecurity') {
      return
    }

    let cancelled = false
    const foundCategory = report?.category

    async function fetchLostReports() {
      try {
        const reports = await loadMyReports(fetch)

        if (!cancelled) {
          const openLost = reports.filter(
            (item) => item.reportType === 'lost' && item.isActive !== false
          )
          setLostReports(openLost.filter((item) => !linkProblem(item, { category: foundCategory })))
          setUnlinkableReports(
            openLost
              .map((item) => ({ ...item, problem: linkProblem(item, { category: foundCategory }) }))
              .filter((item) => item.problem)
          )
          setLostReportsLoaded(true)
        }
      } catch {
        if (!cancelled) {
          setLostReports([])
          setUnlinkableReports([])
          setLostReportsLoaded(true)
        }
      }
    }

    fetchLostReports()

    return () => {
      cancelled = true
    }
  }, [session?.authenticated, session?.role, report?.category])

  useEffect(() => {
    const images = securityReport?.images || []
    if (!images.length) return undefined

    let active = true
    const objectUrls = []

    Promise.allSettled(images.map(async image => {
      const response = await fetch(image.url, { credentials: 'include' })
      if (!response.ok) throw new Error('A protected report photo could not be loaded.')
      const objectUrl = URL.createObjectURL(await response.blob())
      objectUrls.push(objectUrl)
      return { id: image.id, url: objectUrl }
    })).then(results => {
      if (!active) return

      const loadedPhotos = results
        .filter(result => result.status === 'fulfilled')
        .map(result => result.value)
      setSecurityPhotos(loadedPhotos)
      if (loadedPhotos.length !== images.length) {
        setPhotoError('One or more protected report photos could not be loaded.')
      }
    })

    return () => {
      active = false
      objectUrls.forEach(objectUrl => URL.revokeObjectURL(objectUrl))
    }
  }, [securityReport])

  if (!report) {
    return (
      <section className="item-details-page">
        <h1>Item Not Selected</h1>
        <p>Please select an item from the search page.</p>

        <button onClick={() => onNavigate('search')}>
          Back to Search
        </button>
      </section>
    )
  }

  const isFound = report.reportType === 'found'

  const canClaim = isFound
    && session?.role !== 'campusSecurity'
    && ['reported', 'possible_match'].includes(report.status)
  const statusLabels = {
    reported: 'Reported',
    possible_match: 'Possible match',
    under_verification: 'Under verification',
    ready_for_pickup: 'Ready for pickup',
    returned: 'Returned',
    closed: 'Closed',
    cancelled: 'Cancelled',
  }
  const statusLabel = statusLabels[report.status] || 'Open'

  async function submitClaim(event) {
    event.preventDefault()
    setMessage('')
    setSubmitting(true)

    try {
      const formId = report.formId.replace('#', '')

      // The session's token (set at sign-in); ask the backend if it is missing.
      const csrfToken = session?.csrfToken || await getCsrfToken()

      const response = await fetch(
        `${API_BASE_URL}/api/reports/${formId}/claim/`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(csrfToken ? { 'X-CSRFToken': csrfToken } : {}),
          },
          body: JSON.stringify({
            ownership_proof: ownershipProof,
            lost_report_form_id: selectedLostReport,
          }),
        }
      )

      const data = await response.json().catch(() => ({}))

      if (response.status === 403 && isCsrfFailure(data)) {
        setMessage('Your session needs a refresh. Reload the page and try again.')
        return
      }

      if (response.status === 401 || response.status === 403) {
        setMessage('Claim could not be submitted. Authentication or permission check failed.')
        return
      }

      if (!response.ok) {
        setMessage(
          data.error ||
          data.ownership_proof?.[0] ||
          'Unable to submit your claim.'
        )
        return
      }

      setSubmitted(true)
      setShowClaimForm(false)
      setMessage(
        'Your claim has been submitted to Campus Security for verification.'
      )
    } catch {
      setMessage('Unable to connect to the server. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="item-details-page">
      <button
        type="button"
        className="item-back-button"
        onClick={() => onNavigate('search')}
      >
        Back to Search
      </button>

      <div className="item-details-card">
        <header className="item-details-header">
          <div>
            <span className={`item-status ${report.reportType}`}>
              {isFound ? 'Found Item' : 'Lost Item'}
            </span>
            <h1>{report.itemName}</h1>
          </div>
          <span className={`item-report-status item-report-status--${report.status || 'reported'}`}>
            {statusLabel}
          </span>
        </header>

        <div className="item-details-info">
          <p>
            <strong>Category:</strong> {report.category}
          </p>

          <p>
            <strong>Campus Location:</strong>{' '}
            {report.campusLocation || 'Not specified'}
          </p>

          <p>
            <strong>{isFound ? 'Date Found:' : 'Date Lost:'}</strong>{' '}
            {report.incidentDate
              ? new Date(`${report.incidentDate}T12:00:00`).toLocaleDateString('en-US', {
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })
              : 'Not specified'}
          </p>

          <p>
            <strong>Report Status:</strong> {statusLabel}
          </p>

          <p>
            <strong>Report ID:</strong> {report.formId}
          </p>
        </div>

        {securityReport ? (
          <section className="item-security-details" aria-labelledby="security-details-title">
            <h2 id="security-details-title">Campus Security details</h2>
            <dl>
              <div><dt>Reporter</dt><dd>{securityReport.fullName || 'Not provided'}</dd></div>
              <div><dt>Email</dt><dd>{securityReport.email || 'Not provided'}</dd></div>
              <div><dt>Phone</dt><dd>{securityReport.phone || 'Not provided'}</dd></div>
              <div><dt>RAM ID</dt><dd>{securityReport.studentId || 'Not provided'}</dd></div>
              <div><dt>Description</dt><dd>{securityReport.description || 'No description provided'}</dd></div>
              <div><dt>Exact location</dt><dd>{securityReport.locationDetails || 'Not specified'}</dd></div>
            </dl>

            <section className="item-security-photos" aria-labelledby="security-photos-title">
              <h3 id="security-photos-title">Report photos</h3>
              {securityReport.images?.length > 0 && !securityPhotos && (
                <p role="status">Loading protected photos…</p>
              )}
              {photoError && <p className="claim-message" role="alert">{photoError}</p>}
              {securityPhotos?.length > 0 && (
                <div className="item-security-photo-grid">
                  {securityPhotos.map((photo, index) => (
                    <img
                      key={photo.id}
                      src={photo.url}
                      alt={`Authorized report photo ${index + 1} of ${report.itemName}`}
                    />
                  ))}
                </div>
              )}
              {!securityReport.images?.length && <p>No photos were attached.</p>}
            </section>
          </section>
        ) : (
          <>
            <p className="item-public-note">
              Public item information only. Descriptions, contact information, and photos are restricted to Campus Security.
            </p>
            {securityError && <p className="claim-message" role="status">{securityError}</p>}
          </>
        )}

        {canClaim && (
          <div className="item-claim-section">
            <h2>Is this your item?</h2>

            {!submitted && (
              <p>
                Provide proof of ownership so Campus Security can verify your claim.
              </p>
            )}

            {!showClaimForm && !submitted && (
              <button
                type="button"
                className="claim-item-button"
                onClick={() => setShowClaimForm(true)}
              >
                Claim Item
              </button>
            )}

            {showClaimForm && !submitted && (
              <form
                className="claim-form"
                onSubmit={submitClaim}
              >
                <h3>Ownership Verification</h3>

                <label htmlFor="ownership-proof">
                  Describe identifying features that prove
                  this item belongs to you.
                </label>

                <textarea
                  id="ownership-proof"
                  value={ownershipProof}
                  onChange={(event) =>
                    setOwnershipProof(event.target.value)
                  }
                  placeholder="Describe unique markings, scratches, contents, or other identifying features."
                  minLength={10}
                  maxLength={1500}
                  rows={5}
                  required
                />

                <label htmlFor="lost-report-select">
                  Link one of your lost reports (optional)
                </label>

                <select
                  id="lost-report-select"
                  value={selectedLostReport}
                  onChange={(event) => setSelectedLostReport(event.target.value)}
                >
                  <option value="">No lost report selected</option>
                  {lostReports.map((item) => (
                    <option key={item.formId} value={item.formId}>
                      {item.formId} — {item.itemName}
                    </option>
                  ))}
                </select>

                {lostReportsLoaded && (
                  <div className="claim-link-help">
                    {lostReports.length === 0 && unlinkableReports.length === 0 && (
                      <p>
                        You have no open lost reports. Only lost reports you submitted
                        while signed in to this account can be linked.
                      </p>
                    )}
                    {unlinkableReports.length > 0 && (
                      <>
                        <p>These lost reports can't be linked to this item:</p>
                        <ul>
                          {unlinkableReports.map((item) => (
                            <li key={item.formId}>
                              <strong>{item.formId} — {item.itemName}:</strong> {item.problem}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                )}

                <div className="claim-form-actions">
                  <button
                    type="submit"
                    className="claim-item-button"
                    disabled={submitting}
                  >
                    {submitting
                      ? 'Submitting...'
                      : 'Submit Claim'}
                  </button>

                  <button
                    type="button"
                    className="claim-cancel-button"
                    onClick={() => setShowClaimForm(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {message && (
              <p className={`claim-message${submitted ? ' is-success' : ''}`} role="status">
                {message}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  )
}