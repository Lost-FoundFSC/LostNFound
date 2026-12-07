from rest_framework.permissions import BasePermission

CAMPUS_SECURITY_GROUP = 'Campus Security'


def is_campus_security(user):
    if not (user and user.is_authenticated):
        return False
    return user.is_superuser or user.groups.filter(name=CAMPUS_SECURITY_GROUP).exists()


def is_report_owner(user, report):
    """True if this report has the signed-in user's email on it (any case).

    Works for lost and found reports: the person who lost the item and the
    person who found it can each see the report they put their email on.
    """
    if not (user and user.is_authenticated and user.email and report.email):
        return False
    return user.email.strip().casefold() == report.email.strip().casefold()


class IsCampusSecurity(BasePermission):
    """Allows access only to Campus Security accounts (and superusers)."""

    message = 'Only Campus Security can view reports.'

    def has_permission(self, request, view):
        return is_campus_security(request.user)
