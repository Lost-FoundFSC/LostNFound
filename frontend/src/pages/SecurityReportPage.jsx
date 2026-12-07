
import { useState, useEffect } from 'react'
import API_BASE_URL from '../config/api'
import './SecurityDashboardPage.css'

export default function SecurityReportPage({
  report,
  onNavigate,
}) {
  const [details, setDetails] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const formId = report?.formId?.replace('#', '')

  useEffect(() => {
    if (!formId) return

    const controller = new AbortController()

    async function loadReport() {
      setLoading(true)
      setError('')
      setDetails(null)

      try {
        const response = await fetch(
          `${API_BASE_URL}/api/reports/${formId}/`,
          {
            credentials: 'include',
            signal: controller.signal,
          }
        )

        if (response.status === 401 || response.status === 403) {
          throw new Error('Campus Security access is required.')
        }

        if (!response.ok) {
          throw new Error('Unable to retrieve report.')
        }

        const data = await response.json()

        if (!controller.signal.aborted) {
          setDetails(data)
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

    loadReport()

    return () => controller.abort()
  }, [formId])

  return (
    <section className="security-dashboard">
      <div className="security-tabs">
        <button
          type="button"
          onClick={() => onNavigate('security-dashboard')}
        >
          Back to Dashboard
        </button>
      </div>

      <header className="security-header">
        <h1>Report Details</h1>
      </header>

      {!formId && <p>No report selected.</p>}

      {formId && loading && <p>Loading report...</p>}

      {error && (
        <p className="security-error" role="alert">
          {error}
        </p>
      )}

      {details && !loading && !error && (
        <div className="security-content">
          <h2>{details.itemName}</h2>

          <div className="security-records">
            <article className="security-record">
              <h3>Item Information</h3>
              <p>Report ID: {details.formId}</p>
              <p>Type: {details.reportType}</p>
              <p>Category: {details.category}</p>
              <p>Status: {details.status}</p>
              <p>Description: {details.description}</p>
              <p>Estimated Value: {details.estimatedValue ?? 'N/A'}</p>
            </article>

            <article className="security-record">
              <h3>Incident Information</h3>
              <p>Date: {details.incidentDate}</p>
              <p>Time: {details.incidentTime || 'N/A'}</p>
              <p>Location: {details.campusLocation}</p>
              <p>Location Details: {details.locationDetails || 'N/A'}</p>
            </article>

            <article className="security-record">
              <h3>Contact Information</h3>
              <p>Name: {details.fullName}</p>
              <p>Email: {details.email}</p>
              <p>Student ID: {details.studentId || 'N/A'}</p>
              <p>Phone: {details.phone || 'N/A'}</p>
            </article>

            <article className="security-record">
              <h3>Report History</h3>
              <p>Created: {details.createdAt}</p>
              <p>Completed: {details.completedAt || 'N/A'}</p>
              <p>Semester: {details.archiveSemester || 'Active report'}</p>
              <p>Matched Report: {details.matchedFormId || 'None'}</p>
            </article>
          </div>

          {details.images?.length > 0 && (
            <div className="security-record">
              <h3>Attached Photos</h3>
              {details.images.map(image => (
                <img
                  key={image.id}
                  src={new URL(image.url, API_BASE_URL).href}
                  alt="Attached report evidence"
                  style={{
                    maxWidth: '100%',
                    maxHeight: '250px',
                    margin: '10px',
                    borderRadius: '8px',
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
