import { useEffect, useState } from 'react'
import ReportPage from './ReportPage'
import { loadReportForView } from '../utils/reportView'

/**
 * Opens a report picked on the My Account dashboard in the Forms page,
 * filled in and read-only.
 */
export default function ReportViewPage({ report, onNavigate, loader = loadReportForView }) {
  const [view, setView] = useState(null)

  useEffect(() => {
    if (!report) return undefined
    let cancelled = false
    loader(report).then(result => { if (!cancelled) setView(result) })
    return () => { cancelled = true }
  }, [report, loader])

  if (!report) {
    return <section className="report-page">
      <p>Choose a report on your dashboard to open its form.</p>
      <button type="button" className="report-back" onClick={() => onNavigate?.('my-account')}>← Back to My Account</button>
    </section>
  }
  if (!view) return <section className="report-page" aria-busy="true"><p>Loading report…</p></section>
  return <ReportPage key={view.formId} onNavigate={onNavigate} viewReport={view} />
}
