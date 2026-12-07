/** Report stages, same as ReportStatus in backend/reports/models.py. */
export { REPORT_STATUS_LABELS } from '../utils/reportView'

/** The stages an open report moves through, in order. */
export const REPORT_STAGES = [
  { id: 'reported', label: 'Reported' },
  { id: 'possible_match', label: 'Possible match' },
  { id: 'under_verification', label: 'Under verification' },
  { id: 'ready_for_pickup', label: 'Ready for pickup' },
  { id: 'returned', label: 'Returned' },
]

export const ACTIVE_STATUSES = new Set(['reported', 'possible_match', 'under_verification', 'ready_for_pickup'])

/** "2026-11-20" -> "Nov 20, 2026". Empty string for missing dates. */
export function formatDate(value) {
  if (!value) return ''
  const date = new Date(String(value).length === 10 ? `${value}T12:00:00` : value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
