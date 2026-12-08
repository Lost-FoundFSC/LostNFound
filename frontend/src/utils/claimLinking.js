const LINKABLE_STATUSES = ['reported', 'possible_match']

const STATUS_NAMES = {
  under_verification: 'Under verification',
  ready_for_pickup: 'Ready for pickup',
}

/** Why one of the student's lost reports can't be linked to this found item
 * (same rules the backend checks), or '' if it can. */
export function linkProblem(lostReport, foundReport) {
  if (!LINKABLE_STATUSES.includes(lostReport.status)) {
    const name = STATUS_NAMES[lostReport.status] || lostReport.status
    return `it is ${name}. Only reports that are Reported or Possible match can be linked.`
  }
  if (lostReport.matchedFormId) {
    return 'it is already matched to another found item.'
  }
  if (foundReport?.category && lostReport.category !== foundReport.category) {
    return `it is in ${lostReport.category}, but this item is in ${foundReport.category}. Only reports in the same category can be linked.`
  }
  return ''
}
