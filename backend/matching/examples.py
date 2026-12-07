"""Confirmed lost/found pairs used as examples for the AI matcher.

When Campus Security links a lost report to a found report and marks them
Returned, both move to the archive, still pointing at each other. Those pairs
are real answers: they show how an owner describes an item (brand, model)
next to how a finder described the same item (what it looks like). A few of
them are added to the prompt so Claude can learn that pattern.

Only item details are sent: no names, emails, phone numbers, or RAM IDs.
"""
from reports.models import ArchivedReport, ReportStatus, ReportType

MAX_EXAMPLES = 5
EXAMPLE_FIELDS = ("category", "item_name", "description", "campus_location", "location_details")


def _item(report):
    data = {name: getattr(report, name) for name in EXAMPLE_FIELDS}
    data["incident_date"] = str(report.incident_date or "")
    return data


def confirmed_examples(category, limit=MAX_EXAMPLES):
    """Up to `limit` confirmed pairs in the same category as the lost report,
    newest first. Pairs from other categories are never sent (a Clothing
    report gets no Electronics examples). Returns [] if category is blank.

    Returns [{"lost": {...}, "found": {...}}, ...].
    """
    if not category:
        return []
    returned_lost = list(
        ArchivedReport.objects.filter(
            report_type=ReportType.LOST, status=ReportStatus.RETURNED, category=category,
        )
        .exclude(matched_form_id="")
        .order_by("-completed_at")[:50]
    )
    found_by_id = {
        report.form_id: report
        for report in ArchivedReport.objects.filter(
            report_type=ReportType.FOUND, status=ReportStatus.RETURNED, category=category,
            form_id__in=[lost.matched_form_id for lost in returned_lost],
        )
    }
    pairs = [
        (lost, found_by_id[lost.matched_form_id])
        for lost in returned_lost
        if lost.matched_form_id in found_by_id
        and found_by_id[lost.matched_form_id].matched_form_id == lost.form_id
    ]
    return [{"lost": _item(lost), "found": _item(found)} for lost, found in pairs[:limit]]
