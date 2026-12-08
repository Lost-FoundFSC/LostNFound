from django.db import transaction
from django.http import FileResponse, Http404, request
from django.db.models import Q
from django.utils import timezone
from rest_framework import generics, permissions, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ParseError, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from django.conf import settings

from django.middleware.csrf import get_token

from .archive import (
    CancelError,
    MatchError,
    can_student_cancel,
    cancel_own_report,
    change_status,
    find_report,
    match_reports,
    reports_for_email,
    unmatch_report,
)
from .images import MAX_IMAGES_PER_REPORT, ImageUploadError, clean_image
from .rejections import record_rejection
from .locations import CAMPUS_BOUNDS, CAMPUS_BUILDINGS, CAMPUS_OTHER_LOCATIONS
from .models import (
    CANCEL_REASONS_BY_TYPE,
    OPEN_STATUSES,
    ArchivedReport,
    FoundReport,
    FoundReportImage,
    LostReport,
    LostReportImage,
    RejectionReason,
    ReportType,
    semester_for,
)
from .matching import calculate_match_score
from .permissions import IsCampusSecurity, is_campus_security, is_report_owner
from .serializers import (
    ArchivedReportSerializer,
    FoundReportSerializer,
    LostReportSerializer,
    CancelReportSerializer,
    OwnReportSerializer,
    PotentialMatchSerializer,
    ProgressSerializer,
    StatusUpdateSerializer,
    full_report_data,
)

SERIALIZERS = {
    ReportType.LOST: LostReportSerializer,
    ReportType.FOUND: FoundReportSerializer,
}
IMAGE_MODELS = {ReportType.LOST: LostReportImage, ReportType.FOUND: FoundReportImage}


# ---------------------------------------------------------------- students


def _reject(request, reason, errors):
    """Refuse a submission (400) and keep a copy for Campus Security."""
    record_rejection(request, reason, errors)
    return Response(errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
def submit_report(request):
    """Single endpoint the report form posts to.

    Found reports can be sent without signing in; lost reports need a
    signed-in account so the student can follow them on their dashboard.

    Uses `reportType` ('lost' or 'found') to save into the matching table.
    Accepts JSON, or multipart/form-data with up to 5 photos under `images`.
    Returns the new form ID (L#... or F#...).
    A refused submission gets a 400, and a record (time, reason, failed
    fields, email, fields as filled in) is kept for Campus Security; see
    rejections.py.
    """
    # Public demo is read-only until account security is complete.
    if settings.PUBLIC_DEMO_MODE and not settings.DEMO_ALLOW_SUBMISSIONS:
        return Response(
            {
                "detail": (
                    "Report submissions are temporarily disabled "
                    "on the public demonstration website."
                )
            },
            status=status.HTTP_403_FORBIDDEN,
        )
    try:
        data = request.data
    except ParseError as error:  # broken JSON or form data
        return _reject(
            request, RejectionReason.UNREADABLE, {"detail": str(error.detail)}
        )
    report_type = data.get("reportType") if hasattr(data, "get") else None
    serializer_class = (
        SERIALIZERS.get(report_type) if isinstance(report_type, str) else None
    )
    if serializer_class is None:
        return _reject(
            request,
            RejectionReason.INVALID_TYPE,
            {"reportType": ["Must be 'lost' or 'found'."]},
        )
    if report_type == "lost" and not request.user.is_authenticated:
        return Response(
            {"detail": "Please sign in to report a lost item."},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    serializer = serializer_class(data=request.data)
    if not serializer.is_valid():
        return _reject(request, RejectionReason.INVALID_FIELDS, serializer.errors)

    # Check every photo before saving anything, so a bad photo
    # never leaves behind a half-saved report.
    uploads = request.FILES.getlist("images")
    if len(uploads) > MAX_IMAGES_PER_REPORT:
        return _reject(
            request,
            RejectionReason.INVALID_PHOTOS,
            {"images": [f"You can upload up to {MAX_IMAGES_PER_REPORT} photos."]},
        )
    cleaned, errors = [], []
    for upload in uploads:
        try:
            cleaned.append(clean_image(upload))
        except ImageUploadError as error:
            errors.append(str(error))
    if errors:
        return _reject(request, RejectionReason.INVALID_PHOTOS, {"images": errors})

    image_model = IMAGE_MODELS[report_type]
    with transaction.atomic():
        report = serializer.save(
            submitted_by=request.user if request.user.is_authenticated else None
        )
        for photo in cleaned:
            image_model.objects.create(report=report, image=photo)

        return Response(
            {
                "formId": report.form_id,
                "reportType": report_type,
                "status": report.status,
                "imageCount": len(cleaned),
            },
            status=status.HTTP_201_CREATED,
        )


class ReportProgress(APIView):
    """Anyone with a form ID can check its progress (no personal details).

    Rate limited so form IDs cannot be guessed by trying many in a row.
    """

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "report-progress"

    def get(self, request, form_id):
        report = find_report(form_id)
        if report is None:
            raise Http404
        return Response(ProgressSerializer(report).data)


class PotentialMatches(APIView):
    """Return limited, ranked found-report details for one lost report.

    Only the student who submitted the lost report, or Campus Security, can see them.
    """

    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "potential-matches"

    def get(self, request, form_id):
        lost_report = LostReport.objects.filter(form_id=form_id).first()
        if lost_report is None or not (
            is_campus_security(request.user) or is_report_owner(request.user, lost_report)
        ):
            raise Http404

        candidates = []
        found_reports = FoundReport.objects.filter(matched_form_id="").order_by(
            "-created_at"
        )
        for found_report in found_reports:
            found_report.match_score = calculate_match_score(lost_report, found_report)
            if found_report.match_score > 0:
                candidates.append(found_report)
        candidates.sort(key=lambda report: report.match_score, reverse=True)

        return Response(
            {
                "lostReport": {
                    "formId": lost_report.form_id,
                    "itemName": lost_report.item_name,
                    "category": lost_report.category,
                },
                "matches": PotentialMatchSerializer(candidates, many=True).data,
            }
        )


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def my_reports(request):
    """Return lost, found, and archived reports owned by the signed-in user."""
    reports = list(LostReport.objects.filter(submitted_by=request.user))
    reports += list(FoundReport.objects.filter(submitted_by=request.user))
    reports += list(ArchivedReport.objects.filter(submitted_by=request.user))

    reports.sort(key=lambda report: report.created_at, reverse=True)

    return Response(
        OwnReportSerializer(
            reports,
            many=True,
            context={'request': request},
        ).data
    )


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def my_report_detail(request, form_id):
    """The full report form for one of the signed-in user's own reports
    (lost or found, matched by email), so the dashboard can open it.
    Other people's reports answer 404 so form IDs cannot be probed."""
    report = _own_report(request, form_id)
    data = full_report_data(report, request)
    data["canCancel"] = can_student_cancel(report)
    data["cancelReasons"] = _cancel_reasons(report)
    return Response(data)


def _own_report(request, form_id):
    """Return only reports belonging to the authenticated account."""
    report = find_report(form_id)

    if report is None or report.submitted_by_id != request.user.pk:
        raise Http404

    return report


def _cancel_reasons(report):
    if not can_student_cancel(report):
        return []
    return [
        {"value": r.value, "label": r.label}
        for r in CANCEL_REASONS_BY_TYPE[report.report_type]
    ]


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def my_account(request):
    """Who is signed in, for the dashboard header.

    Works with any sign-in that creates a Django session (or any other DRF
    authentication added later). Also returns a CSRF token so the dashboard
    can send POST requests (like cancelling a report) from another origin.
    """
    user = request.user
    return Response(
        {
            "name": user.get_full_name() or user.get_username(),
            "email": user.email,
            "isCampusSecurity": is_campus_security(user),
            "csrfToken": get_token(request),
        }
    )


class MyReportMatches(APIView):
    """Possible matches for one of the signed-in student's own lost reports,
    with the matcher's score and its one-sentence explanation.

    Shows only public item details of found reports (no contact details or
    photos). Found reports get no matches: matching is for the owner.
    """

    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "my-report-matches"

    def get(self, request, form_id):
        # Imported here so the reports app does not depend on matching at import time.
        from matching.services import MODEL
        from matching.views import match_lost_report

        report = _own_report(request, form_id)
        base = {
            "formId": report.form_id,
            "confirmedMatchFormId": report.matched_form_id or None,
            "source": "none",
            "aiModel": None,
            "promptVersion": None,
            "matches": [],
        }
        if isinstance(report, ArchivedReport):
            return Response(
                {
                    **base,
                    "available": False,
                    "message": "This report is closed, so it is no longer being matched.",
                }
            )
        if report.report_type != ReportType.LOST:
            return Response(
                {
                    **base,
                    "available": False,
                    "message": "Found items are matched to their owners by Campus Security.",
                }
            )

        result = match_lost_report(report)
        found_by_id = {
            found.form_id: found
            for found in FoundReport.objects.filter(
                form_id__in=[m["form_id"] for m in result["matches"]]
            )
        }
        matches = []
        for match in result["matches"]:
            found = found_by_id.get(match["form_id"])
            # Skip found items Campus Security already matched to someone else.
            if found is None or (
                found.matched_form_id and found.matched_form_id != report.form_id
            ):
                continue
            matches.append(
                {
                    "formId": found.form_id,
                    "itemName": found.item_name,
                    "category": found.category,
                    "campusLocation": found.campus_location,
                    "incidentDate": (
                        found.incident_date.isoformat() if found.incident_date else None
                    ),
                    "score": match["score"],
                    "reason": match.get("reason", ""),
                }
            )
        return Response(
            {
                **base,
                "available": True,
                "message": "",
                "source": result["source"],
                "aiModel": MODEL if result["source"] == "claude" else None,
                "promptVersion": result.get("prompt_version"),
                "matches": matches,
            }
        )


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def cancel_my_report(request, form_id):
    """Cancel one of the signed-in student's own reports, with a reason.

    Body: {"reason": "found_it", "note": "optional, required for 'other'"}
    The report is not deleted: it moves to the archive as Cancelled.
    """
    report = _own_report(request, form_id)
    serializer = CancelReportSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        archived = cancel_own_report(
            report,
            serializer.validated_data["reason"],
            serializer.validated_data.get("note", ""),
        )
    except CancelError as error:
        return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
    data = full_report_data(find_report(archived.form_id), request)
    data["canCancel"] = False
    data["cancelReasons"] = []
    return Response(data)


# --------------------------------------------------------- Campus Security


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def public_report_search(request):
    """Return public reports, limiting dated lost reports to the current semester."""
    results = []
    today = timezone.localdate()
    if today.month <= 5:
        semester_start = today.replace(month=1, day=1)
    elif today.month <= 8:
        semester_start = today.replace(month=6, day=1)
    else:
        semester_start = today.replace(month=9, day=1)

    for report_type, model in (
        ("lost", LostReport),
        ("found", FoundReport),
    ):
        reports = model.objects.filter(status__in=OPEN_STATUSES)
        if report_type == "lost":
            reports = reports.filter(
                Q(incident_date__gte=semester_start) | Q(incident_date__isnull=True)
            )
        reports = reports.order_by("-created_at")[:50]

        for report in reports:
            results.append(
                {
                    "formId": report.form_id,
                    "reportType": report_type,
                    "status": report.status,
                    "itemName": report.item_name,
                    "category": report.category,
                    "campusLocation": report.campus_location,
                    "incidentDate": (
                        report.incident_date.isoformat()
                        if report.incident_date
                        else None
                    ),
                }
            )

    # Newest first; reports without a date go last.
    results.sort(key=lambda item: item["incidentDate"] or "", reverse=True)

    return Response({"results": results, "semester": semester_for(today)})


def _status_filter(request):
    wanted = request.query_params.get("status")
    if wanted and wanted not in OPEN_STATUSES:
        raise ValidationError(
            {"status": [f'Must be one of: {", ".join(OPEN_STATUSES)}.']}
        )
    return wanted


class OpenReportList(generics.ListAPIView):
    """Open lost or found reports. Optional filter: ?status=possible_match"""

    permission_classes = [IsCampusSecurity]

    def get_queryset(self):
        queryset = self.model.objects.prefetch_related("images")
        wanted = _status_filter(self.request)
        return queryset.filter(status=wanted) if wanted else queryset


class LostReportList(OpenReportList):
    model = LostReport
    serializer_class = LostReportSerializer


class FoundReportList(OpenReportList):
    model = FoundReport
    serializer_class = FoundReportSerializer


class ArchivedReportList(generics.ListAPIView):
    """Archived reports. Optional filters: ?type=lost|found  ?semester=Fall 2026"""

    permission_classes = [IsCampusSecurity]
    serializer_class = ArchivedReportSerializer

    def get_queryset(self):
        queryset = ArchivedReport.objects.prefetch_related("images")
        report_type = self.request.query_params.get("type")
        if report_type:
            queryset = queryset.filter(report_type=report_type)
        semester = self.request.query_params.get("semester")
        if semester:
            queryset = queryset.filter(archive_semester=semester)
        return queryset


class ReportDetail(APIView):
    """One report by form ID, open or archived.

    GET   -> full report
    PATCH -> {"status": "<new status>"}. Returned/closed/cancelled moves the
             report to the archive; an open status moves it back.
             {"matchedFormId": "F#123456789"} links a lost report and a found
             report to each other ("" removes the link). When matched reports
             are marked returned, both move to the archive together.
             Both keys can be sent at once; the match is saved first.
    """

    permission_classes = [IsCampusSecurity]

    def get_report(self, form_id):
        report = find_report(form_id)
        if report is None:
            raise Http404
        return report

    def get(self, request, form_id):
        return Response(full_report_data(self.get_report(form_id), request))

    def patch(self, request, form_id):
        report = self.get_report(form_id)
        serializer = StatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        with transaction.atomic():
            if "matchedFormId" in data:
                try:
                    if data["matchedFormId"].strip():
                        match_reports(report, data["matchedFormId"])
                    else:
                        unmatch_report(report)
                except MatchError as error:
                    return Response(
                        {"matchedFormId": [str(error)]},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                report = find_report(report.form_id)
            if "status" in data:
                report = change_status(report, data["status"])

        report = find_report(report.form_id)  # reload with photos
        return Response(full_report_data(report, request))


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def report_image(request, form_id, image_id):
    """Return one photo attached to a report.

    Campus Security can open any photo. A student can open photos only on
    reports that have their account's email on them (lost or found).
    """
    report = find_report(form_id)
    if report is None:
        raise Http404
    if not (is_campus_security(request.user) or is_report_owner(request.user, report)):
        raise PermissionDenied(
            "Only Campus Security or the person whose email is on this report can view its photos."
        )
    image = report.images.filter(pk=image_id).first()
    if image is None:
        raise Http404
    response = FileResponse(image.image.open("rb"))
    # Photos are private: browsers and proxies must not keep a copy.
    response["Cache-Control"] = "private, no-store"
    return response


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def campus_locations(request):
    """Locations the report form accepts, and the area a map pin must be in."""
    return Response(
        {
            "buildings": CAMPUS_BUILDINGS,
            "other": CAMPUS_OTHER_LOCATIONS,
            "mapBounds": {side: float(value) for side, value in CAMPUS_BOUNDS.items()},
        }
    )


from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status
from django.db import IntegrityError, transaction

from .models import ClaimStatus, ItemClaim, FoundReport, ReportStatus, normalize_form_id
from .serializers import ItemClaimSerializer


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def submit_item_claim(request, form_id):
    form_id = normalize_form_id(form_id)

    report = FoundReport.objects.filter(
        form_id=form_id,
        status__in=[
            ReportStatus.REPORTED,
            ReportStatus.POSSIBLE_MATCH,
        ],
    ).first()

    if report is None:
        return Response(
            {"error": "This item is not available for claiming."},
            status=status.HTTP_404_NOT_FOUND,
        )

    if report.submitted_by_id == request.user.pk:
        return Response(
            {"error": "You reported finding this item, so you can't claim it."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if is_campus_security(request.user):
        return Response(
            {"error": "Campus Security accounts can't claim items."},
            status=status.HTTP_403_FORBIDDEN,
        )

    existing = ItemClaim.objects.filter(
        report_form_id=report.form_id, claimant=request.user
    ).first()
    if existing is not None and existing.status != ClaimStatus.REJECTED:
        return Response(
            {"error": "You have already submitted a claim for this item."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    serializer = ItemClaimSerializer(
        instance=existing,
        data=request.data,
        context={
            "request": request,
            "found_report": report,
        },
    )

    serializer.is_valid(raise_exception=True)

    try:
        with transaction.atomic():
            if existing is not None:
                # A rejected claim can be tried again with new proof.
                previous = existing.security_notes
                serializer.save(
                    status=ClaimStatus.PENDING,
                    security_notes=(
                        f"Earlier claim was rejected. Previous notes: {previous}"
                        if previous else "Earlier claim was rejected."
                    ),
                )
            else:
                serializer.save(
                    claimant=request.user,
                    report_form_id=report.form_id,
                )
    except IntegrityError:
        return Response(
            {"error": "You have already submitted a claim for this item."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    return Response(
        serializer.data,
        status=status.HTTP_201_CREATED,
    )


from .serializers import SecurityClaimSerializer, claim_report_lookup
from .permissions import IsCampusSecurity
from .archive import ClaimError, approve_claim
from django.shortcuts import get_object_or_404


@api_view(["GET"])
@permission_classes([IsCampusSecurity])
def security_claim_list(request):
    """All claims, newest first, with the claimed item's name, category and
    semester so Campus Security can search and filter them.
    Optional filter: ?status=pending|approved|rejected"""
    claims = ItemClaim.objects.select_related("claimant").order_by("-created_at")

    claim_status = request.query_params.get("status")

    if claim_status:
        claims = claims.filter(status=claim_status)

    claims = list(claims)
    serializer = SecurityClaimSerializer(
        claims, many=True, context={"reports": claim_report_lookup(claims)}
    )

    return Response(serializer.data)


@api_view(["GET", "PATCH"])
@permission_classes([IsCampusSecurity])
def security_claim_detail(request, claim_id):
    """GET a claim. PATCH {"status": "approved"|"rejected", "security_notes": "..."}.

    Approving means the item was returned to the student: the found report
    (and the student's linked lost report) are marked Returned and archived,
    and other pending claims on the item are closed.
    """
    claim = get_object_or_404(
        ItemClaim.objects.select_related("claimant"),
        pk=claim_id,
    )

    if request.method == "PATCH":
        previous_status = claim.status
        serializer = SecurityClaimSerializer(
            claim,
            data=request.data,
            partial=True,
        )

        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                claim = serializer.save()
                if claim.status == ClaimStatus.APPROVED and previous_status != ClaimStatus.APPROVED:
                    approve_claim(claim)
        except ClaimError as error:
            return Response({"error": str(error)}, status=status.HTTP_400_BAD_REQUEST)

    claim.refresh_from_db()
    serializer = SecurityClaimSerializer(
        claim, context={"reports": claim_report_lookup([claim])}
    )

    return Response(serializer.data)
