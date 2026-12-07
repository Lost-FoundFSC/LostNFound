import { useEffect, useState } from 'react'
import { REPORT_STAGES, REPORT_STATUS_LABELS, formatDate } from '../data/reportStatus'
import {
  SignedOutError, cancelMyReport, describeScorer, loadMyReport, loadMyReportMatches,
} from '../utils/accountApi'
import { SignInPrompt, StatusBadge, TypeTag } from './AccountPage'
import './AccountPage.css'

/**
 * One of the signed-in student's own reports, opened from My Account:
 * item details, status, possible matches with the AI's explanation, and
 * cancelling with a reason (the report moves to the archive, never deleted).
 */

function StageTracker({ status }) {
  const current = REPORT_STAGES.findIndex(stage => stage.id === status)
  return <ol className="myreport-stages" aria-label={`Status: ${REPORT_STATUS_LABELS[status] || status}`}>
    {REPORT_STAGES.map((stage, index) => <li key={stage.id}
      className={`${index <= current ? 'is-done' : ''} ${index === current ? 'is-current' : ''}`}
      aria-current={index === current ? 'step' : undefined}>{stage.label}</li>)}
  </ol>
}

function Detail({ label, children }) {
  if (children === '' || children == null) return null
  return <div><dt>{label}</dt><dd>{children}</dd></div>
}

function scoreLevel(score) {
  if (score >= 90) return 'Very likely'
  if (score >= 60) return 'Likely'
  return 'Possible'
}

function Matches({ report, matches }) {
  if (report.reportType !== 'lost') {
    return <p className="account-hint">Found items are matched to their owners by Campus Security. You'll be contacted if they need anything from you.</p>
  }
  if (!report.isActive) return <p className="account-hint">This report is closed, so it is no longer being matched.</p>
  if (matches.status === 'loading') return <p className="account-hint">Checking for matches…</p>
  if (matches.status === 'error') return <p className="account-hint">Matches couldn't be loaded right now. Try again later.</p>

  const result = matches.result
  const scorer = describeScorer(result)
  return <>
    {result.confirmedMatchFormId && <p className="myreport-confirmed">Campus Security linked this report to found item {result.confirmedMatchFormId}.</p>}
    {scorer.long && <p className={`myreport-scorer ${scorer.isAi ? 'is-ai' : ''}`}>{scorer.isAi && <span aria-hidden="true">✦ </span>}{scorer.long}</p>}
    {result.matches.length === 0
      ? <p className="account-hint">No found items look like yours yet. We check again every time you open this page.</p>
      : <ul className="myreport-matches">
        {result.matches.map(match => <li key={match.formId}>
          <div className="myreport-match-top">
            <div>
              <strong>{match.itemName}</strong>
              <span className="account-report-details">{[match.category, match.campusLocation, match.incidentDate && `Found ${formatDate(match.incidentDate)}`].filter(Boolean).join(' · ')}</span>
            </div>
            <div className="myreport-match-score"><strong>{match.score}%</strong><small>{scoreLevel(match.score)}</small></div>
          </div>
          <div className="myreport-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={match.score} aria-label={`Match score for ${match.itemName}`}><span style={{ width: `${match.score}%` }}/></div>
          {match.reason && <p className="myreport-reason"><strong>Why this match: </strong>{match.reason}</p>}
        </li>)}
      </ul>}
    <p className="account-hint">Scores are estimates. Campus Security checks proof of ownership before any item is returned.</p>
  </>
}

function CancelForm({ report, onCancelled, cancel }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  if (!open) {
    return <button type="button" className="account-danger" onClick={() => setOpen(true)}>Cancel this report</button>
  }

  async function submit(event) {
    event.preventDefault()
    if (!reason) { setError('Choose a reason.'); return }
    if (reason === 'other' && !note.trim()) { setError('Tell us why you are cancelling.'); return }
    setSending(true)
    setError('')
    try {
      onCancelled(await cancel(report.formId, reason, note.trim()))
    } catch (err) {
      setError(err instanceof SignedOutError ? 'You were signed out. Sign in again to cancel this report.' : err.message)
      setSending(false)
    }
  }

  return <form className="myreport-cancel" onSubmit={submit} noValidate>
    <fieldset disabled={sending}>
      <legend>Why are you cancelling this report?</legend>
      {report.cancelReasons.map(option => <label key={option.value} className="myreport-radio">
        <input type="radio" name="cancel-reason" value={option.value} checked={reason === option.value}
          onChange={() => { setReason(option.value); setError('') }}/>
        {option.label}
      </label>)}
      <label className="myreport-note">
        {reason === 'other' ? 'Tell us more (required)' : 'Anything else? (optional)'}
        <textarea value={note} maxLength={500} rows={3} onChange={e => { setNote(e.target.value); setError('') }}/>
      </label>
      <p className="account-hint">Cancelled reports move to your past reports. They are not deleted.</p>
      {error && <p className="account-error" role="alert">{error}</p>}
      <div className="myreport-actions">
        <button type="submit" className="account-danger">{sending ? 'Cancelling…' : 'Cancel report'}</button>
        <button type="button" className="account-button-secondary" onClick={() => { setOpen(false); setError('') }}>Keep report</button>
      </div>
    </fieldset>
  </form>
}

export default function MyReportPage({
  report: picked,
  onNavigate,
  onViewForm,
  reportLoader = loadMyReport,
  matchLoader = loadMyReportMatches,
  cancel = cancelMyReport,
}) {
  const formId = picked?.formId
  const [state, setState] = useState({ status: 'loading' })
  const [matches, setMatches] = useState({ status: 'loading' })

  useEffect(() => {
    if (!formId) return undefined
    let cancelled = false
    reportLoader(formId)
      .then(report => { if (!cancelled) setState({ status: 'ready', report }) })
      .catch(error => { if (!cancelled) setState({ status: error instanceof SignedOutError ? 'signed-out' : 'error' }) })
    matchLoader(formId)
      .then(result => { if (!cancelled) setMatches({ status: 'ready', result }) })
      .catch(() => { if (!cancelled) setMatches({ status: 'error' }) })
    return () => { cancelled = true }
  }, [formId, reportLoader, matchLoader])

  const back = <button type="button" className="myreport-back" onClick={() => onNavigate('my-account')}>← Back to My Account</button>

  if (!formId) {
    return <section className="account-page page-card">{back}<p className="account-empty">Choose a report on My Account to see its details.</p></section>
  }
  if (state.status !== 'ready') {
    return <section className="account-page page-card" aria-busy={state.status === 'loading'}>
      {back}
      {state.status === 'loading' && <p className="account-empty">Loading report…</p>}
      {state.status === 'signed-out' && <SignInPrompt onNavigate={onNavigate} message="Sign in to see this report."/>}
      {state.status === 'error' && <p className="account-error" role="alert">This report couldn't be loaded. It may not be one of yours, or the server is unavailable.</p>}
    </section>
  }

  const report = state.report
  const open = report.isActive
  const when = [formatDate(report.incidentDate), report.incidentTime && String(report.incidentTime).slice(0, 5)].filter(Boolean).join(' at ')

  return <section className="account-page page-card myreport" aria-labelledby="myreport-title">
    {back}
    <header className="myreport-header">
      <div>
        <p className="myreport-kicker"><TypeTag type={report.reportType}/> Report {report.formId}</p>
        <h1 id="myreport-title">{report.itemName}</h1>
        <p className="account-report-details">Submitted {formatDate(report.createdAt)}</p>
      </div>
      <StatusBadge status={report.status}/>
    </header>

    <section className="myreport-card" aria-labelledby="status-title">
      <h2 id="status-title">Status</h2>
      {open
        ? <StageTracker status={report.status}/>
        : <p className="myreport-closed">
          {REPORT_STATUS_LABELS[report.status]} on {formatDate(report.completedAt)} · archived {report.archiveSemester}
          {report.cancelReasonLabel && <><br/>Reason: {report.cancelReasonLabel}{report.cancelNote && ` — “${report.cancelNote}”`}</>}
        </p>}
    </section>

    <section className="myreport-card" aria-labelledby="matches-title">
      <h2 id="matches-title">Possible matches</h2>
      <Matches report={report} matches={matches}/>
    </section>

    <section className="myreport-card" aria-labelledby="item-title">
      <h2 id="item-title">Item details</h2>
      <dl className="myreport-details">
        <Detail label="Category">{report.category}</Detail>
        <Detail label="Description">{report.description}</Detail>
        <Detail label="Estimated value">{report.estimatedValue && `$${report.estimatedValue}`}</Detail>
        <Detail label={report.reportType === 'found' ? 'Found' : 'Lost'}>{when}</Detail>
        <Detail label="Location">{report.campusLocation}</Detail>
        <Detail label="Location details">{report.locationDetails}</Detail>
      </dl>
      {report.images?.length > 0 && <ul className="myreport-photos" aria-label="Photos on this report">
        {report.images.map((image, index) => <li key={image.id}><img src={image.url} alt={`Photo ${index + 1} of ${report.itemName}`}/></li>)}
      </ul>}
      {onViewForm && <button type="button" className="account-button-secondary" onClick={() => onViewForm(report)}>View the submitted form</button>}
    </section>

    <section className="myreport-card" aria-labelledby="manage-title">
      <h2 id="manage-title">Manage report</h2>
      <p className="account-hint">Reports can't be edited after they're submitted, so the details Campus Security relies on stay accurate. To correct something, contact Campus Security.</p>
      {report.canCancel
        ? <CancelForm report={report} cancel={cancel}
          onCancelled={updated => setState({ status: 'ready', report: updated })}/>
        : open && <p className="account-hint">Campus Security is already working on this report. Contact them if you need to cancel it.</p>}
    </section>
  </section>
}
