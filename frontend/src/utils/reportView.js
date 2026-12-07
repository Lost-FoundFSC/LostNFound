import API_BASE_URL from '../config/api'
import { INITIAL_REPORT } from '../data/reportFields'

/** Status codes from the backend and dashboard, as people read them. */
export const REPORT_STATUS_LABELS = Object.freeze({
  reported: 'Reported',
  possible_match: 'Possible match',
  under_verification: 'Under verification',
  ready_for_pickup: 'Ready for pickup',
  returned: 'Returned',
  closed: 'Closed',
  cancelled: 'Cancelled',
})

const text = value => (value == null ? '' : String(value))
const coordinate = value => (value == null || value === '' ? '' : Number(value).toFixed(6))

/** Backend report (GET /api/reports/mine/<form id>/) -> report form values. */
export function reportToFormValues(data) {
  return {
    ...INITIAL_REPORT,
    reportType: data.reportType === 'found' ? 'found' : 'lost',
    fullName: text(data.fullName),
    email: text(data.email),
    studentId: text(data.studentId),
    phone: text(data.phone),
    category: text(data.category),
    itemName: text(data.itemName),
    description: text(data.description),
    estimatedValue: text(data.estimatedValue),
    incidentDate: text(data.incidentDate),
    incidentTime: text(data.incidentTime).slice(0, 5), // "14:30:00" -> "14:30"
    campusLocation: text(data.campusLocation),
    locationDetails: text(data.locationDetails),
    mapLatitude: coordinate(data.mapLatitude),
    mapLongitude: coordinate(data.mapLongitude),
    mapSource: text(data.mapSource),
    mapAccuracy: text(data.mapAccuracy),
    liabilityAccepted: Boolean(data.liabilityAccepted),
  }
}

/** Report already shown on the dashboard -> report form values (used when the
 * full report can't be loaded). Accepts dashboard reports and older samples. */
export function demoReportToFormValues(report) {
  return {
    ...INITIAL_REPORT,
    reportType: (report.reportType || report.type) === 'found' ? 'found' : 'lost',
    category: text(report.category),
    itemName: text(report.itemName ?? report.title),
    description: text(report.description),
    incidentDate: text(report.incidentDate ?? report.reportedAt),
    campusLocation: text(report.campusLocation ?? report.location),
    liabilityAccepted: true,
  }
}

/** 'L#800000001' -> 'L800000001' ('#' cannot go in a URL path). */
export const formIdForUrl = formId => String(formId).replace('#', '')

/**
 * Loads what the Forms page shows for a report picked on the dashboard.
 * Asks the backend for the signed-in student's own report; if that is not
 * possible (sample report, not signed in, backend offline), falls back to the
 * details already on the dashboard and says so.
 * @returns {Promise<{ formId, status, statusLabel, values, images, fromBackend }>}
 */
export async function loadReportForView(report, fetchImpl = fetch) {
  const fallback = {
    formId: report.formId || report.id,
    status: report.status,
    statusLabel: REPORT_STATUS_LABELS[report.status] || report.status,
    values: demoReportToFormValues(report),
    images: [],
    fromBackend: false,
  }
  if (!report.formId) return fallback
  try {
    const response = await fetchImpl(`${API_BASE_URL}/api/reports/mine/${formIdForUrl(report.formId)}/`, {
      credentials: 'include', // send the signed-in session cookie
    })
    if (!response.ok) return fallback
    const data = await response.json()
    return {
      formId: data.formId,
      status: data.status,
      statusLabel: REPORT_STATUS_LABELS[data.status] || data.status,
      values: reportToFormValues(data),
      images: Array.isArray(data.images) ? data.images : [],
      fromBackend: true,
    }
  } catch {
    return fallback
  }
}
