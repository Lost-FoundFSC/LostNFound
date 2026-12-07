import { useEffect, useState } from 'react'
import API_BASE_URL from '../config/api'
import './ReportConfirmationPage.css'

const MATCH_API_URL = `${API_BASE_URL}/api/match/`

function matchingStatus(source) {
  if (source === 'claude') return 'Claude AI compared this report with open found-item reports.'
  if (source === 'fallback') return "Claude wasn't available, so the backup scorer compared this report with open found-item reports."
  return 'There are no open found-item reports available to compare yet.'
}

function noMatchesMessage(source) {
  if (source === 'claude') return 'Claude did not find any likely matches.'
  if (source === 'fallback') return "Claude couldn't complete the check. The backup scorer ran and found no likely matches."
  return 'No found-item reports are available to compare yet.'
}

/**
 * Page 5 — report confirmation.
 *
 * `submission` is the backend's reply to POST /api/reports/, for example
 * { formId: 'L#591829326', reportType: 'lost', status: 'reported' }.
 * Without it (page opened directly or refreshed), the design preview with a
 * clearly labeled sample ID is shown instead. Never show a sample ID as real.
 */
export default function ReportConfirmationPage({ onNavigate, onViewMatches, submission }) {
  const formId = submission?.formId
  const isReal = Boolean(formId)
  const isLostReport = isReal && submission?.reportType === 'lost'
  const typeLabel = submission?.reportType === 'found' ? 'found item' : 'lost item'
  const photoCount = submission?.imageCount ?? 0
  const photoNote = photoCount ? ` with ${photoCount} photo${photoCount === 1 ? '' : 's'}` : ''
  const [matchAttempt, setMatchAttempt] = useState(0)
  const [matchResult, setMatchResult] = useState(null)
  const [matchError, setMatchError] = useState('')
  const [matching, setMatching] = useState(false)

  useEffect(() => {
    if (!isLostReport) return undefined

    const controller = new AbortController()
    async function checkMatches() {
      setMatching(true)
      setMatchError('')
      setMatchResult(null)

      try {
        const response = await fetch(MATCH_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ form_id: formId }),
          signal: controller.signal,
        })

        let data
        try {
          data = await response.json()
        } catch (error) {
          if (error instanceof SyntaxError) {
            throw new Error('The matching service returned an unreadable response.', { cause: error })
          }
          throw error
        }

        if (!response.ok) {
          throw new Error(data.error || data.detail || 'Unable to check for possible matches.')
        }
        if (!Array.isArray(data.matches) || !['claude', 'fallback', 'none'].includes(data.source)) {
          throw new Error('The matching service returned an unexpected response.')
        }

        const matches = data.matches
          .filter(match => match && typeof match.form_id === 'string'
            && typeof match.score === 'number' && Number.isFinite(match.score)
            && match.score >= 0 && match.score <= 100)
          .map(match => ({
            formId: match.form_id,
            score: Math.round(match.score),
            reason: typeof match.reason === 'string' ? match.reason : '',
          }))
        setMatchResult({ source: data.source, matches })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setMatchError(error instanceof TypeError
            ? 'Unable to connect to the matching service. Check your connection and try again.'
            : error.message || 'Unable to check for possible matches.')
        }
      } finally {
        if (!controller.signal.aborted) setMatching(false)
      }
    }

    checkMatches()
    return () => controller.abort()
  }, [formId, isLostReport, matchAttempt])

  return (
    <section className="confirmation-page" aria-labelledby="confirmation-title">
      <header className="confirmation-page-heading">
        <div>
          <h1 id="confirmation-title">Lost and Found Report</h1>
          <p>{isReal ? 'Submission confirmation' : 'Submission confirmation — frontend preview'}</p>
        </div>
        <div className="confirmation-page-heading-actions" aria-label={isReal ? 'Submission status' : 'Prototype status'}>
          <span className="confirmation-notification">♧ &nbsp; {isReal ? 'Report submitted' : 'No reports submitted'}</span>
          <span className="confirmation-demo-user"><span className="confirmation-avatar">JD</span> Demo user</span>
        </div>
      </header>

      <div className="confirmation-center">
        <div className="confirmation-card">
          <div className="confirmation-success-icon" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 17 7 7L27 9" /></svg>
          </div>
          <div className="confirmation-main-copy">
            {isReal ? (
              <>
                <h2>Report submitted</h2>
                <p>Your {typeLabel} report{photoNote} was received and saved.</p>
              </>
            ) : (
              <>
                <h2>Report confirmation preview</h2>
                <p>This is how the confirmation will appear after a successful report submission. No report has been submitted yet.</p>
              </>
            )}
          </div>

          <div className="confirmation-reference">
            {isReal ? (
              <>
                <div className="confirmation-reference-heading">
                  <span>Your form ID</span>
                </div>
                <strong data-testid="confirmation-form-id">{formId}</strong>
                <p>Save this ID. You can use it to check the progress of your report.</p>
              </>
            ) : (
              <>
                <div className="confirmation-reference-heading">
                  <span>Sample report ID</span>
                  <span className="confirmation-sample-pill">SAMPLE</span>
                </div>
                <strong>LF-2026-001847</strong>
                <p>Example reference only. A real report ID will be assigned by the backend after submission.</p>
              </>
            )}
          </div>

          <div className="confirmation-next">
            <div className="confirmation-next-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2 19 5v6c0 5-3 8-7 11-4-3-7-6-7-11V5l7-3Z"/><path d="m9 12 2 2 4-4"/></svg>
            </div>
            <div>
              <h3>What happens next?</h3>
              <p>{isReal
                ? 'Campus Security will review your report and coordinate follow-up. You can track status updates from your account.'
                : 'After a real report is submitted, Campus Security will review its details and coordinate follow-up. Students will be able to track status updates from their account.'}</p>
            </div>
          </div>

          {isLostReport && (
            <section className="confirmation-matching" aria-labelledby="confirmation-matching-title">
              <div className="confirmation-matching-heading">
                <div>
                  <h3 id="confirmation-matching-title">Potential found-item matches</h3>
                  <p>Your report ID is saved with the details you submitted for Campus Security to review.</p>
                </div>
                <button
                  type="button"
                  className="confirmation-button confirmation-button--secondary"
                  onClick={() => setMatchAttempt(attempt => attempt + 1)}
                  disabled={matching}
                >
                  {matching ? 'Checking…' : matchResult ? 'Check again' : 'Check matches'}
                </button>
              </div>

              {matching && <p className="confirmation-matching-status" role="status">Comparing your report with found-item reports…</p>}
              {matchError && <p className="confirmation-matching-error" role="alert">{matchError}</p>}
              {matchResult && (
                <div className="confirmation-matching-results">
                  <p className="confirmation-matching-status">{matchingStatus(matchResult.source)}</p>
                  {matchResult.matches.length ? (
                    <>
                      <ul className="confirmation-match-list">
                        {matchResult.matches.map(match => (
                          <li className="confirmation-match" key={match.formId}>
                            <div className="confirmation-match-score">
                              <strong>{match.score}%</strong>
                              <span>comparison score</span>
                            </div>
                            <div className="confirmation-match-copy">
                              <strong>Found report {match.formId}</strong>
                              <p>{match.reason || 'The matching service did not provide an explanation.'}</p>
                            </div>
                          </li>
                        ))}
                      </ul>
                      <p className="confirmation-matching-disclaimer">Scores are comparisons, not probabilities or proof of ownership. Campus Security must verify a match.</p>
                    </>
                  ) : (
                    <p className="confirmation-matching-empty">{noMatchesMessage(matchResult.source)}</p>
                  )}
                </div>
              )}
            </section>
          )}

          {isReal && submission?.reportType === 'found' && (
            <p className="confirmation-found-note">
              Your report ID is saved with the details you submitted. Campus Security can use it to review the found item and coordinate follow-up.
            </p>
          )}

          <div className="confirmation-actions">
            {isLostReport && <button type="button" className="confirmation-button confirmation-button--primary" onClick={() => onViewMatches?.(formId)}>View all potential matches</button>}
            <button type="button" className="confirmation-button confirmation-button--primary" onClick={() => onNavigate?.('home')}>Return to home</button>
            <button type="button" className="confirmation-button confirmation-button--secondary" onClick={() => onNavigate?.('forms')}>Submit another report</button>
          </div>
        </div>
        {!isReal && <p className="confirmation-disclaimer">Design preview only. The sample report ID does not represent a real submission.</p>}
        <img className="confirmation-brand" src="/images/branding/fsc-lost-found-horizontal.png" alt="FSC Lost & Found" />
      </div>
    </section>
  )
}
