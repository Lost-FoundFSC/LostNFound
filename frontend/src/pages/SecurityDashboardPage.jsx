
import { useState, useEffect } from 'react'
import API_BASE_URL from '../config/api'
import { getCsrfToken } from '../utils/csrf'
import { CLAIM_STATUS_LABELS, claimFilterOptions, filterClaims } from '../utils/claimSearch'
import './SecurityDashboardPage.css'

const SECTIONS = [
  { key: 'lost', label: 'Lost Reports' },
  { key: 'found', label: 'Found Reports' },
  { key: 'claims', label: 'Ownership Claims' },
  { key: 'archive', label: 'Archived Reports' },
]

export default function SecurityDashboardPage({
  onOpenReport,
  onOpenClaim,
}) {
  const [section, setSection] = useState('lost')
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [semester, setSemester] = useState('')
  const [claimFilters, setClaimFilters] = useState({ search: '', status: '', category: '', semester: '' })

  useEffect(() => {
    const controller = new AbortController()

    async function loadRecords() {
      setLoading(true)
      setError('')
      setRecords([])

      try {
        const query = section === 'archive' && semester.trim()
          ? `?semester=${encodeURIComponent(semester.trim())}`
          : ''

        const response = await fetch(
          `${API_BASE_URL}/api/reports/${section}/${query}`,
          {
            credentials: 'include',
            signal: controller.signal,
          }
        )

        if (response.status === 401 || response.status === 403) {
          throw new Error(
            'You must sign in as Campus Security to access this dashboard.'
          )
        }

        if (!response.ok) {
          throw new Error('Unable to load records.')
        }

        const data = await response.json()

        if (!controller.signal.aborted) {
          setRecords(Array.isArray(data) ? data : data.results || [])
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

    loadRecords()

    return () => controller.abort()
  }, [section, semester])

  async function handleReopenArchived(record) {
  if (!window.confirm(`Reopen ${record.formId} so it can be claimed/verified?`)) return
  const cleanId = record.formId.replace('#', '')
  try {
    const csrfToken = await getCsrfToken()
    const res = await fetch(`${API_BASE_URL}/api/reports/${cleanId}/`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'X-CSRFToken': csrfToken } : {}),
      },
      body: JSON.stringify({ status: 'under_verification' }),
    })
    if (!res.ok) throw new Error('Unable to reopen report.')
    setRecords(prev => prev.filter(r => r.formId !== record.formId))
  } catch (err) {
    setError(err.message)
  }
}

  const shownRecords = section === 'claims' ? filterClaims(records, claimFilters) : records

  return (
    <section className="security-dashboard">
      <header className="security-header">
        <h1>Campus Security Dashboard</h1>
        <p>
          Manage lost and found reports, verify ownership
          claims, and access archived records.
        </p>
      </header>

      <nav className="security-tabs" aria-label="Dashboard sections">
        {SECTIONS.map(tab => (
          <button
            key={tab.key}
            type="button"
            className={section === tab.key ? 'active' : ''}
            aria-pressed={section === tab.key}
            onClick={() => setSection(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="security-content">
        <h2>
          {SECTIONS.find(tab => tab.key === section)?.label}
        </h2>

        {section === 'archive' && (
  <div className="security-filter">
    <label htmlFor="archive-semester">Filter by semester</label>
    <select
      id="archive-semester"
      value={semester}
      onChange={event => setSemester(event.target.value)}
    >
      <option value="">All Semesters</option>
      <option value="Fall 2026">Fall 2026</option>
      <option value="Summer 2026">Summer 2026</option>
      <option value="Spring 2026">Spring 2026</option>
      <option value="Fall 2025">Fall 2025</option>
      <option value="Spring 2025">Spring 2025</option>
    </select>
  </div>
)}

        {section === 'claims' && !loading && !error && records.length > 0 && (
          <div className="security-claim-filters">
            <label className="security-claim-search">
              <span>Search claims</span>
              <input
                type="search"
                value={claimFilters.search}
                placeholder="Item name, student, or report ID"
                onChange={event => setClaimFilters(current => ({ ...current, search: event.target.value }))}
              />
            </label>
            <label>
              <span>Status</span>
              <select value={claimFilters.status} onChange={event => setClaimFilters(current => ({ ...current, status: event.target.value }))}>
                <option value="">All statuses</option>
                {Object.entries(CLAIM_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>
              <span>Category</span>
              <select value={claimFilters.category} onChange={event => setClaimFilters(current => ({ ...current, category: event.target.value }))}>
                <option value="">All categories</option>
                {claimFilterOptions(records, 'category').map(value => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label>
              <span>Semester</span>
              <select value={claimFilters.semester} onChange={event => setClaimFilters(current => ({ ...current, semester: event.target.value }))}>
                <option value="">All semesters</option>
                {claimFilterOptions(records, 'semester').map(value => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          </div>
        )}

        {loading && <p>Loading records...</p>}

        {error && (
          <p className="security-error" role="alert">
            {error}
          </p>
        )}

        {!loading && !error && records.length === 0 && (
          <p>No records found.</p>
        )}

        {section === 'claims' && !loading && !error && records.length > 0 && shownRecords.length === 0 && (
          <p>No claims match your search.</p>
        )}

        {!loading && !error && shownRecords.length > 0 && (
          <div className="security-records">
            {shownRecords.map(record => (
              <article
                className="security-record"
                key={record.id ?? record.formId}
              >
                {section === 'claims' ? (
                  <>
                    <h3>{record.item_name || 'Unknown item'}</h3>
                    <p>Report: {record.report_form_id}</p>
                    {record.category && <p>Category: {record.category}</p>}
                    <p>Student: {record.claimant_name || record.claimant_username}</p>
                    <p>Status: {CLAIM_STATUS_LABELS[record.status] || record.status}</p>
                    {record.semester && <p>Semester: {record.semester}</p>}
                    <p className="security-muted">Claim #{record.id}</p>

                    <button
                      type="button"
                      onClick={() => onOpenClaim(record)}
                    >
                      Review Claim
                    </button>
                  </>
                ) : (
                  <>
                    <h3>{record.itemName}</h3>
                    <p>Report: {record.formId}</p>
                    <p>Category: {record.category}</p>
                    <p>Location: {record.campusLocation}</p>
                    <p>Date: {record.incidentDate}</p>
                    <p>Status: {record.status}</p>

                    {record.archiveSemester && (
                      <p>Semester: {record.archiveSemester}</p>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenReport(record)}
                    >
                      View Report
                    </button>
                    {section === 'archive' && (
  <button
    type="button"
    onClick={() => handleReopenArchived(record)}
    style={{ marginLeft: '0.5rem' }}
  >
    Enable Claim / Reopen
  </button>
)}
                  </>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
