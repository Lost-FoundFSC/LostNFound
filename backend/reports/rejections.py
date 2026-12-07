"""Keeps a record of report form submissions the backend refuses.

The form page will not submit until everything required is filled in, so a
refused submission normally means someone went around the page. Campus
Security can review these in the admin (Rejected submissions).

Kept: the time, the reason, which fields failed, the report type, the email,
and the text fields as they were filled in (each trimmed to a safe length).
Uploaded files are not kept; only how many were sent.
"""
import json
import logging

from .models import RejectedSubmission

logger = logging.getLogger(__name__)

MAX_FIELDS = 40
MAX_VALUE_CHARS = 2000


def _request_data(request):
    try:
        return request.data
    except Exception:  # the body could not be read at all
        return None


def _text(data, key, limit):
    value = data.get(key) if hasattr(data, 'get') else None
    return value.strip()[:limit] if isinstance(value, str) else ''


def _trim(value):
    if value is None or isinstance(value, (bool, int, float)):
        return value
    text = value if isinstance(value, str) else json.dumps(value, default=str)
    return text if len(text) <= MAX_VALUE_CHARS else text[:MAX_VALUE_CHARS] + '…[trimmed]'


def _filled_in(request, data):
    if data is None:
        return {'_unreadable': True}
    if not hasattr(data, 'get') or not hasattr(data, 'keys'):
        return {'_body': _trim(data)}
    try:
        files = request.FILES
    except Exception:
        files = {}
    fields = {}
    for key in list(data.keys())[:MAX_FIELDS]:
        if key in files:
            continue
        fields[str(key)[:100]] = _trim(data.get(key))
    photo_count = sum(len(files.getlist(key)) for key in files) if files else 0
    if photo_count:
        fields['_photos_sent'] = photo_count
    return fields


def _email(request, data):
    user = getattr(request, 'user', None)
    if user is not None and user.is_authenticated and user.email:
        return user.email[:254]
    return _text(data, 'email', 254)


def record_rejection(request, reason, errors):
    """Save a record of the refused submission. Never raises: a problem here
    must not change the answer the person gets."""
    try:
        data = _request_data(request)
        failed = [str(name)[:100] for name in errors][:30] if isinstance(errors, dict) else []
        return RejectedSubmission.objects.create(
            reason=reason,
            report_type=_text(data, 'reportType', 20),
            email=_email(request, data),
            failed_fields=failed,
            submitted_data=_filled_in(request, data),
        )
    except Exception:
        logger.exception('Could not save a rejected report submission.')
        return None
