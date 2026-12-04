import { useState } from 'react'
import API_BASE_URL from '../config/api'
import './ItemDetailsPage.css'

export default function ItemDetailsPage({ report, onNavigate }) {
  const [showClaimForm, setShowClaimForm] = useState(false)
  const [ownershipProof, setOwnershipProof] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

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

  const canClaim = isFound && ['reported', 'possible_match'].includes(report.status)

  async function submitClaim(event) {
    event.preventDefault()
    setMessage('')
    setSubmitting(true)

    try {
      const formId = report.formId.replace('#', '')

      const csrfToken = document.cookie
        .split('; ')
        .find(cookie => cookie.startsWith('csrftoken='))
        ?.split('=')[1]

      const response = await fetch(
        `${API_BASE_URL}/api/reports/${formId}/claim/`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(csrfToken
              ? { 'X-CSRFToken': csrfToken }
              : {}),
          },
          body: JSON.stringify({
            ownership_proof: ownershipProof,
          }),
        }
      )

      const data = await response.json()

      if (response.status === 401 || response.status === 403) {
        setMessage(
          'You must sign in before submitting a claim. If already signed in, your session may need to be refreshed.'
        )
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
        <span className={`item-status ${report.reportType}`}>
          {isFound ? 'Found Item' : 'Lost Item'}
        </span>

        <h1>{report.itemName}</h1>

        <div className="item-details-info">
          <p>
            <strong>Category:</strong> {report.category}
          </p>

          <p>
            <strong>Campus Location:</strong>{' '}
            {report.campusLocation || 'Not specified'}
          </p>

          <p>
            <strong>Incident Date:</strong>{' '}
            {report.incidentDate || 'Not specified'}
          </p>

          <p>
            <strong>Report ID:</strong> {report.formId}
          </p>
        </div>

        {canClaim && (
          <div className="item-claim-section">
            <h2>Is this your item?</h2>

            <p>
              You must sign in and provide proof of ownership
              before Campus Security can verify your claim.
            </p>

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
                  onClick={() => onNavigate('sign-in')}
                >
                  Sign In
                </button>

                <button
                  type="button"
                  onClick={() => setShowClaimForm(false)}
                >
                  Cancel
                </button>
              </form>
            )}

            {message && (
              <p className="claim-message" role="status">
                {message}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  )
}