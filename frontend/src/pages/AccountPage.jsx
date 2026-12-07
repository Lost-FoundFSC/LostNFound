import { useEffect, useState } from 'react'
import { ACTIVE_STATUSES, REPORT_STATUS_LABELS, formatDate } from '../data/reportStatus'
import {
  SignedOutError, bestMatch, describeScorer, loadAccount, loadMyReportMatches, loadMyReports,
} from '../utils/accountApi'
import './AccountPage.css'

/**
 * Student Account Dashboard.
 *
 * Shows the reports (lost and found) submitted with the signed-in student's
 * email. Nothing here signs anyone in: if nobody is signed in, the page asks
 * them to. Once the team's sign-in is connected, this page fills in by itself.
 */

const initials = name => name.split(/\s+/).filter(Boolean).map(part => part[0]).slice(0, 2).join('').toUpperCase() || '?'

export function StatusBadge({ status }) {
  return <span className={`account-badge account-badge--${status}`}>{REPORT_STATUS_LABELS[status] || 'Unknown'}</span>
}

export function TypeTag({ type }) {
  return <span className={`account-type account-type--${type}`}>{type === 'found' ? 'Found' : 'Lost'}</span>
}

/** Best AI match score for an active lost report, shown on its card. */
function MatchScore({ report, loader }) {
  const [state, setState] = useState({ loading: true })

  useEffect(() => {
    let cancelled = false
    loader(report.formId)
      .then(result => { if (!cancelled) setState({ result }) })
      .catch(() => { if (!cancelled) setState({ error: true }) })
    return () => { cancelled = true }
  }, [report.formId, loader])

  if (state.loading) return <span className="account-score account-score--muted">Checking matches…</span>
  if (state.error) return <span className="account-score account-score--muted">Matches unavailable</span>
  const best = bestMatch(state.result)
  if (!best) return <span className="account-score account-score--muted">No matches yet</span>
  const scorer = describeScorer(state.result)
  return <span className="account-score" title={scorer.long}>
    <strong>{best.score}% match</strong>
    {scorer.short && <small className={scorer.isAi ? 'account-ai-tag' : undefined}>{scorer.short}</small>}
  </span>
}

function ReportRow({ report, onOpen, matchLoader }) {
  const active = report.isActive && ACTIVE_STATUSES.has(report.status)
  const details = [report.category, report.campusLocation, formatDate(report.incidentDate || report.submittedAt)].filter(Boolean)
  return <li>
    <button type="button" className="account-report" onClick={() => onOpen(report)} aria-label={`Open ${report.itemName} (${report.formId})`}>
      <span className="account-report-main">
        <span className="account-report-name"><TypeTag type={report.reportType}/> <strong>{report.itemName}</strong></span>
        <span className="account-report-details">{details.join(' · ')}</span>
        {!active && report.cancelReasonLabel && <span className="account-report-details">Reason: {report.cancelReasonLabel}</span>}
      </span>
      <span className="account-report-side">
        {active && report.reportType === 'lost' && <MatchScore report={report} loader={matchLoader}/>}
        <StatusBadge status={report.status}/>
        <span className="account-report-arrow" aria-hidden="true">›</span>
      </span>
    </button>
  </li>
}

function ReportList({ reports, empty, onOpen, matchLoader }) {
  if (!reports.length) return <p className="account-empty">{empty}</p>
  return <ul className="account-report-list">
    {reports.map(report => <ReportRow key={report.formId} report={report} onOpen={onOpen} matchLoader={matchLoader}/>)}
  </ul>
}

export function SignInPrompt({ onNavigate, message = 'Sign in with your FSC account to see the lost and found reports you submitted.' }) {
  return <div className="account-signin">
    <h2>You're not signed in</h2>
    <p>{message}</p>
    <button type="button" className="account-button-dark" onClick={() => onNavigate('sign-in')}>Go to Sign In</button>
  </div>
}

export default function AccountPage({
  onNavigate,
  onOpenReport,
  accountLoader = loadAccount,
  reportsLoader = loadMyReports,
  matchLoader = loadMyReportMatches,
}) {
  const [state, setState] = useState({ status: 'loading' })
  const [showPast, setShowPast] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([accountLoader(), reportsLoader()])
      .then(([account, reports]) => { if (!cancelled) setState({ status: 'ready', account, reports }) })
      .catch(error => {
        if (cancelled) return
        setState({ status: error instanceof SignedOutError ? 'signed-out' : 'error' })
      })
    return () => { cancelled = true }
  }, [accountLoader, reportsLoader])

  const header = <header className="account-page-top">
  <h1 id="account-title">My Account</h1>
  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
    <button className="account-button-dark" type="button" onClick={() => onNavigate('forms')}>
      + Report an item
    </button>

    {state.status === 'ready' && (
      <button className="account-button-secondary" type="button" onClick={() => onNavigate('logout')}>
        Logout
      </button>
    )}
  </div>
</header>

  if (state.status !== 'ready') {
    return <section className="account-page page-card" aria-labelledby="account-title" aria-busy={state.status === 'loading'}>
      {header}
      {state.status === 'loading' && <p className="account-empty">Loading your reports…</p>}
      {state.status === 'signed-out' && <SignInPrompt onNavigate={onNavigate}/>}
      {state.status === 'error' && <p className="account-error" role="alert">We couldn't load your account. Check your connection and try again.</p>}
    </section>
  }

  const { account, reports } = state
  const active = reports.filter(r => r.isActive && ACTIVE_STATUSES.has(r.status))
  const past = reports.filter(r => !(r.isActive && ACTIVE_STATUSES.has(r.status)))
  const returned = past.filter(r => r.status === 'returned').length

  return <section className="account-page page-card" aria-labelledby="account-title">
    {header}

    <div className="account-profile">
      <span className="account-avatar" aria-hidden="true">{initials(account.name)}</span>
      <div className="account-profile-info"><strong>{account.name}</strong><span>{account.email}</span></div>
      <dl className="account-stats" aria-label="Report summary">
        <div><dt>Active</dt><dd>{active.length}</dd></div>
        <div><dt>Returned</dt><dd>{returned}</dd></div>
        <div><dt>Closed</dt><dd>{past.length - returned}</dd></div>
      </dl>
    </div>

    <section className="account-section" aria-labelledby="active-title">
      <div className="account-section-heading">
        <h2 id="active-title">Active reports</h2>
        <span>Select a report to see its details and possible matches.</span>
      </div>
      <ReportList reports={active} onOpen={onOpenReport} matchLoader={matchLoader}
        empty="You have no active reports. Lost something or found something? Use “Report an item”."/>
    </section>

    <section className="account-section" aria-labelledby="past-title">
      <h2 id="past-title" className="account-past-heading">
        <button type="button" className="account-past-toggle" aria-expanded={showPast} onClick={() => setShowPast(v => !v)}>
          <span>Past reports <small>({past.length})</small></span>
          <span aria-hidden="true">{showPast ? '▴' : '▾'}</span>
        </button>
      </h2>
      {showPast && <>
        <p className="account-hint">Returned, closed, and cancelled reports are kept in your archive. Nothing is deleted.</p>
        <ReportList reports={past} onOpen={onOpenReport} matchLoader={matchLoader} empty="No past reports yet."/>
      </>}
    </section>
  </section>
}
