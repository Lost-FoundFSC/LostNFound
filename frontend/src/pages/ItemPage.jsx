import { useEffect, useState } from 'react'
import './ItemPage.css'

const REPORTS_API_URL = 'http://localhost:8000/api/reports/'
const STATUS_LABELS = {
  reported: 'Reported',
  possible_match: 'Possible match',
  under_verification: 'Under verification',
  ready_for_pickup: 'Ready for pickup',
  returned: 'Returned',
  closed: 'Closed',
  cancelled: 'Cancelled',
}

function normalizeFormId(value) {
  if (typeof value !== 'string') return null
  const match = value.trim().match(/^([LF])#?(\d{9})$/i)
  return match ? `${match[1].toUpperCase()}#${match[2]}` : null
}

function formatDate(value) {
  if (!value) return 'Not specified'
  const date = new Date(`${value}T12:00:00`)
  return Number.isNaN(date.getTime())
    ? 'Not specified'
    : date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

function labelForStatus(status) {
  return STATUS_LABELS[status] || 'Open'
}

export default function ItemPage({ formId, onNavigate }) {
  const normalizedFormId = normalizeFormId(formId)
  const [publicReport, setPublicReport] = useState(null)
  const [securityReport, setSecurityReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [securityNotice, setSecurityNotice] = useState('')
  const [securityImages, setSecurityImages] = useState([])
  const [photosLoaded, setPhotosLoaded] = useState(false)
  const [photosError, setPhotosError] = useState('')
  const [claimOpen, setClaimOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    async function loadReport() {
      setLoading(true)
      setPublicReport(null)
      setSecurityReport(null)
      setErrorMessage('')
      setSecurityNotice('')
      setClaimOpen(false)

      if (!normalizedFormId) {
        setErrorMessage('This item link is invalid.')
        setLoading(false)
        return
      }

      try {
        const publicResponse = await fetch(`${REPORTS_API_URL}search/`, { signal: controller.signal })
        if (!publicResponse.ok) throw new Error('Unable to load public item information.')

        const publicData = await publicResponse.json()
        if (!Array.isArray(publicData.results)) {
          throw new Error('The server returned an unexpected item list.')
        }

        const item = publicData.results.find(report => normalizeFormId(report.formId) === normalizedFormId)
        if (!item) {
          setErrorMessage('This report is not available in public search. Only open reports from the current semester are listed.')
          return
        }

        setPublicReport(item)

        try {
          const detailResponse = await fetch(
            `${REPORTS_API_URL}${normalizedFormId.replace('#', '')}/`,
            { signal: controller.signal, credentials: 'include' },
          )
          if (detailResponse.status === 401 || detailResponse.status === 403) return
          if (detailResponse.status === 404) {
            setPublicReport(null)
            setErrorMessage('This report is no longer available.')
            return
          }
          if (!detailResponse.ok) {
            setSecurityNotice('Authorized report details could not be loaded. Showing public information only.')
            return
          }

          const detail = await detailResponse.json()
          setSecurityReport(detail)
        } catch (error) {
          if (error.name === 'AbortError') throw error
          setSecurityNotice('Authorized report details could not be loaded. Showing public information only.')
        }
      } catch (error) {
        if (error.name !== 'AbortError') {
          setErrorMessage(error instanceof TypeError
            ? 'Unable to connect to the report service. Check your connection and try again.'
            : error.message || 'Unable to load this report.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadReport()
    return () => controller.abort()
  }, [normalizedFormId])

  useEffect(() => {
    const images = securityReport?.images || []
    let active = true
    const createdUrls = []

    if (!images.length) return () => { active = false }

    Promise.allSettled(images.map(async image => {
      const response = await fetch(image.url, { credentials: 'include' })
      if (!response.ok) throw new Error('A protected report photo could not be loaded.')
      const url = URL.createObjectURL(await response.blob())
      createdUrls.push(url)
      return { id: image.id, url }
    })).then(results => {
      const loaded = results
        .filter(result => result.status === 'fulfilled')
        .map(result => result.value)

      if (!active) {
        createdUrls.forEach(url => URL.revokeObjectURL(url))
        return
      }
      setSecurityImages(loaded)
      if (loaded.length !== images.length) {
        setPhotosError('One or more protected report photos could not be loaded.')
      }
      setPhotosLoaded(true)
    })

    return () => {
      active = false
      createdUrls.forEach(url => URL.revokeObjectURL(url))
    }
  }, [securityReport])

  if (loading) {
    return <section className="item-page" aria-labelledby="item-page-title"><p role="status">Loading item…</p></section>
  }

  if (errorMessage || !publicReport) {
    return (
      <section className="item-page" aria-labelledby="item-page-title">
        <button className="item-back" type="button" onClick={() => onNavigate?.('search')}>← Back to search</button>
        <h1 id="item-page-title">Item details</h1>
        <p className="item-error" role="alert">{errorMessage || 'This report could not be found.'}</p>
      </section>
    )
  }

  const isSecurity = Boolean(securityReport)
  const status = labelForStatus(publicReport.status)

  return (
    <section className="item-page" aria-labelledby="item-page-title">
      <button className="item-back" type="button" onClick={() => onNavigate?.('search')}>← Back to search</button>

      <header className="item-header">
        <div>
          <p className="item-kicker">FSC LOST &amp; FOUND · {isSecurity ? 'CAMPUS SECURITY VIEW' : 'PUBLIC VIEW'}</p>
          <h1 id="item-page-title">{publicReport.itemName}</h1>
          <p>{publicReport.reportType === 'lost' ? 'Lost item' : 'Found item'} · Report {publicReport.formId}</p>
        </div>
        <span className={`item-status item-status--${publicReport.status || 'reported'}`}>{status}</span>
      </header>

      <div className="item-content-grid">
        <section className="item-detail-card" aria-labelledby="item-information-title">
          <h2 id="item-information-title">Item information</h2>
          <dl className="item-detail-list">
            <div><dt>Category</dt><dd>{publicReport.category}</dd></div>
            <div><dt>{publicReport.reportType === 'lost' ? 'Date lost' : 'Date found'}</dt><dd>{formatDate(publicReport.incidentDate)}</dd></div>
            <div><dt>Campus location</dt><dd>{publicReport.campusLocation || 'Not specified'}</dd></div>
            <div><dt>Report status</dt><dd>{status}</dd></div>
          </dl>
          {!isSecurity && (
            <p className="item-privacy-note">
              This public view shows limited report information. Contact details, descriptions, and photos are restricted to Campus Security.
            </p>
          )}
        </section>

        {isSecurity && (
          <section className="item-detail-card" aria-labelledby="security-information-title">
            <h2 id="security-information-title">Authorized report &amp; claimant information</h2>
            <dl className="item-detail-list">
              <div><dt>Claimant / reporter</dt><dd>{securityReport.fullName || 'Not provided'}</dd></div>
              <div><dt>Email</dt><dd>{securityReport.email || 'Not provided'}</dd></div>
              <div><dt>Phone</dt><dd>{securityReport.phone || 'Not provided'}</dd></div>
              <div><dt>RAM ID</dt><dd>{securityReport.studentId || 'Not provided'}</dd></div>
              <div><dt>Description</dt><dd>{securityReport.description || 'No description provided'}</dd></div>
              <div><dt>Exact location</dt><dd>{securityReport.locationDetails || 'Not specified'}</dd></div>
              <div><dt>Matched report</dt><dd>{securityReport.matchedFormId || 'Not matched'}</dd></div>
            </dl>
            <div className="item-security-photos">
              <h3>Report photos</h3>
              {securityReport.images?.length > 0 && !photosLoaded && <p role="status">Loading protected photos…</p>}
              {photosError && <p className="item-error" role="alert">{photosError}</p>}
              {securityImages.length > 0 && (
                <div className="item-photo-grid">
                  {securityImages.map((image, index) => (
                    <img key={image.id} src={image.url} alt={`Authorized report photo ${index + 1} of ${publicReport.itemName}`} />
                  ))}
                </div>
              )}
              {!securityReport.images?.length && <p>No photos were attached.</p>}
            </div>
          </section>
        )}
      </div>

      {securityNotice && <p className="item-security-notice" role="status">{securityNotice}</p>}

      {!isSecurity && publicReport.reportType === 'found' && (
        <section className="item-claim">
          <button
            className="item-claim-button"
            type="button"
            aria-expanded={claimOpen}
            aria-controls="item-claim-help"
            onClick={() => setClaimOpen(open => !open)}
          >
            {claimOpen ? 'Close claim information' : 'Claim this item'}
          </button>
          {claimOpen && (
            <div id="item-claim-help" className="item-claim-help">
              <h2>How to claim this item</h2>
              <p>Campus Security must verify ownership before an item is released. Use report ID {publicReport.formId} when contacting Campus Security. This prototype does not submit claim requests online.</p>
              <button type="button" onClick={() => onNavigate?.('forms')}>Submit a lost-item report</button>
            </div>
          )}
        </section>
      )}
    </section>
  )
}
