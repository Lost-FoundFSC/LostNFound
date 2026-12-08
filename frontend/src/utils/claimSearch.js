/** Searching and filtering ownership claims on the Campus Security dashboard. */

export const CLAIM_STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved (returned)',
  rejected: 'Denied',
}

const SEASON_ORDER = { Fall: 3, Summer: 2, Spring: 1 }

function semesterKey(semester) {
  const [season, year] = String(semester).split(' ')
  return Number(year) * 10 + (SEASON_ORDER[season] || 0)
}

/** Distinct values for a filter dropdown, e.g. every category in the claims. */
export function claimFilterOptions(claims, field) {
  const values = [...new Set(claims.map(claim => claim[field]).filter(Boolean))]
  return field === 'semester'
    ? values.sort((a, b) => semesterKey(b) - semesterKey(a))
    : values.sort((a, b) => a.localeCompare(b))
}

/** Claims matching the search text and every chosen filter. */
export function filterClaims(claims, { search = '', status = '', category = '', semester = '' } = {}) {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return claims.filter(claim => {
    if (status && claim.status !== status) return false
    if (category && claim.category !== category) return false
    if (semester && claim.semester !== semester) return false
    if (!words.length) return true
    const text = [
      claim.item_name, claim.lost_item_name, claim.report_form_id, claim.lost_report_form_id,
      claim.claimant_name, claim.claimant_username, claim.claimant_email, claim.category,
      claim.campus_location,
    ].filter(Boolean).join(' ').toLowerCase()
    return words.every(word => text.includes(word))
  })
}
