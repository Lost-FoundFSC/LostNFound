import re

from django.urls import reverse
from django.utils import timezone
from rest_framework import serializers

from .archive import can_student_cancel
from .locations import CAMPUS_LOCATIONS, MAX_GPS_ACCURACY_METERS, is_on_campus
from .models import (
    ArchivedReport, CancelReason, FoundReport, LostReport, MapPinSource, ReportStatus,
)

# Same rule as frontend/src/auth/fscEmail.js: the letter R followed by 8 digits.
RAM_ID_PATTERN = re.compile(r'^R\d{8}$')

STATUS_LABELS = dict(ReportStatus.choices)

# Case-insensitive lookup so 'greenley library' is saved as 'Greenley Library'.
_LOCATIONS_BY_KEY = {location.casefold(): location for location in CAMPUS_LOCATIONS}


def image_links(report, request=None):
    """Links to a report's photos. The photo view checks who may open them."""
    images = []
    for image in report.images.all():
        url = reverse('report-image', args=[report.form_id, image.pk])
        images.append({
            'id': image.pk,
            'url': request.build_absolute_uri(url) if request else url,
            'uploadedAt': image.uploaded_at,
        })
    return images


class ReportSerializer(serializers.ModelSerializer):
    """Full report. Accepts the camelCase payload from ReportPage.jsx and is
    what Campus Security sees."""

    formId = serializers.CharField(source='form_id', read_only=True)
    reportType = serializers.CharField(source='report_type', read_only=True)
    # Contact details are required on lost reports. FoundReportSerializer
    # makes them optional.
    fullName = serializers.CharField(source='full_name', max_length=100)
    email = serializers.EmailField(max_length=150)
    studentId = serializers.CharField(
        source='student_id', max_length=20, required=False, allow_blank=True,
    )
    phone = serializers.CharField(max_length=25)
    itemName = serializers.CharField(source='item_name', max_length=120)
    estimatedValue = serializers.DecimalField(
        source='estimated_value', max_digits=9, decimal_places=2,
        min_value=0, required=False, allow_null=True,
    )
    # Date and time are required so Campus Security knows how recent the
    # report is. A best guess is fine.
    incidentDate = serializers.DateField(
        source='incident_date',
        error_messages={'required': 'Enter the date (a best guess is OK).',
                        'null': 'Enter the date (a best guess is OK).'},
    )
    incidentTime = serializers.TimeField(
        source='incident_time',
        error_messages={'required': 'Enter the approximate time.',
                        'null': 'Enter the approximate time.'},
    )
    campusLocation = serializers.CharField(
        source='campus_location', max_length=100, required=False, allow_blank=True,
    )
    locationDetails = serializers.CharField(
        source='location_details', max_length=1000, required=False, allow_blank=True,
    )
    # Map pin from the campus map or device GPS. Optional; send both or neither.
    mapLatitude = serializers.DecimalField(
        source='map_latitude', max_digits=9, decimal_places=6,
        min_value=-90, max_value=90, required=False, allow_null=True,
        coerce_to_string=False,
    )
    mapLongitude = serializers.DecimalField(
        source='map_longitude', max_digits=9, decimal_places=6,
        min_value=-180, max_value=180, required=False, allow_null=True,
        coerce_to_string=False,
    )
    mapSource = serializers.ChoiceField(
        source='map_source', choices=MapPinSource.choices,
        required=False, allow_blank=True,
    )
    mapAccuracy = serializers.IntegerField(
        source='map_accuracy_m', min_value=0, max_value=MAX_GPS_ACCURACY_METERS,
        required=False, allow_null=True,
    )
    liabilityAccepted = serializers.BooleanField(source='liability_accepted')
    status = serializers.CharField(read_only=True)
    isActive = serializers.BooleanField(source='is_active', read_only=True)
    createdAt = serializers.DateTimeField(source='created_at', read_only=True)
    completedAt = serializers.DateTimeField(source='completed_at', read_only=True)
    archiveSemester = serializers.CharField(source='archive_semester', read_only=True)
    matchedFormId = serializers.CharField(source='matched_form_id', read_only=True)
    images = serializers.SerializerMethodField()

    class Meta:
        fields = [
            'formId', 'reportType', 'fullName', 'email', 'studentId', 'phone',
            'category', 'itemName', 'description', 'estimatedValue',
            'incidentDate', 'incidentTime', 'campusLocation', 'locationDetails',
            'mapLatitude', 'mapLongitude', 'mapSource', 'mapAccuracy', 'liabilityAccepted', 'status', 'isActive', 'createdAt',
            'completedAt', 'archiveSemester', 'matchedFormId', 'images',
        ]

    def to_internal_value(self, data):
        # Works for both JSON and multipart (form + photos) submissions.
        # Photos are handled separately in the view, so only text fields are kept.
        data = {key: data.get(key) for key in data if key != 'images'}
        # The HTML form sends '' for empty optional number/time inputs.
        for key in ('estimatedValue', 'incidentDate', 'incidentTime',
                    'mapLatitude', 'mapLongitude', 'mapAccuracy'):
            if data.get(key) == '':
                data[key] = None
        return super().to_internal_value(data)

    def get_images(self, report):
        return image_links(report, self.context.get('request'))

    def validate(self, attrs):
        has_latitude = attrs.get('map_latitude') is not None
        has_longitude = attrs.get('map_longitude') is not None
        if has_latitude != has_longitude:
            raise serializers.ValidationError(
                {'mapLatitude': ['Send both mapLatitude and mapLongitude, or neither.']}
            )
        if not has_latitude:
            # No pin: nothing to describe.
            attrs['map_source'] = ''
            attrs['map_accuracy_m'] = None
            return attrs
        if not is_on_campus(attrs['map_latitude'], attrs['map_longitude']):
            raise serializers.ValidationError(
                {'mapLatitude': ['The map pin must be on the Farmingdale State College campus.']}
            )
        if not attrs.get('map_source'):
            attrs['map_source'] = MapPinSource.MAP
        if attrs['map_source'] != MapPinSource.GPS:
            attrs['map_accuracy_m'] = None  # accuracy only applies to GPS readings
        return attrs

    def validate_campusLocation(self, value):
        value = value.strip()
        if not value:
            return ''
        location = _LOCATIONS_BY_KEY.get(value.casefold())
        if location is None:
            raise serializers.ValidationError(
                'Choose a campus location from the list, or Other / Unsure.'
            )
        return location

    def validate_phone(self, value):
        if not value.strip():
            return ''  # only reachable when phone is optional (found reports)
        digits = ''.join(ch for ch in value if ch.isdigit())
        if len(digits) == 11 and digits.startswith('1'):
            digits = digits[1:]
        if len(digits) != 10:
            raise serializers.ValidationError(
                'Enter a 10-digit phone number, like (516) 555-1234.'
            )
        return f'({digits[:3]}) {digits[3:6]}-{digits[6:]}'

    def validate_studentId(self, value):
        ram_id = value.strip().upper()
        if ram_id and not RAM_ID_PATTERN.match(ram_id):
            raise serializers.ValidationError(
                'A RAM ID is the letter R followed by 8 digits, like R01234567.'
            )
        return ram_id

    def validate_incidentDate(self, value):
        if value and value > timezone.localdate():
            raise serializers.ValidationError('Date cannot be in the future.')
        return value

    def validate_liabilityAccepted(self, value):
        if not value:
            raise serializers.ValidationError('You must acknowledge the liability notice.')
        return value


class LostReportSerializer(ReportSerializer):
    class Meta(ReportSerializer.Meta):
        model = LostReport


class FoundReportSerializer(ReportSerializer):
    """Found reports: the finder's name, email, and phone are optional,
    because Campus Security already has the item. If given, they are still
    checked (valid email, 10-digit phone)."""

    fullName = serializers.CharField(source='full_name', max_length=100, required=False, allow_blank=True)
    email = serializers.EmailField(max_length=150, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=25, required=False, allow_blank=True)

    class Meta(ReportSerializer.Meta):
        model = FoundReport


class ArchivedReportSerializer(ReportSerializer):
    cancelReason = serializers.CharField(source='cancel_reason', read_only=True)
    cancelReasonLabel = serializers.CharField(source='get_cancel_reason_display', read_only=True)
    cancelNote = serializers.CharField(source='cancel_note', read_only=True)

    class Meta(ReportSerializer.Meta):
        model = ArchivedReport
        fields = ReportSerializer.Meta.fields + ['cancelReason', 'cancelReasonLabel', 'cancelNote']


def full_report_data(report, request):
    """Serialize an open or archived report for Campus Security."""
    serializer_class = {
        LostReport: LostReportSerializer,
        FoundReport: FoundReportSerializer,
        ArchivedReport: ArchivedReportSerializer,
    }[type(report)]
    return serializer_class(report, context={'request': request}).data


class ProgressSerializer(serializers.Serializer):
    """What the person who submitted a report can see: progress only.

    No contact details, RAM ID, description, or photos.
    """

    formId = serializers.CharField(source='form_id')
    reportType = serializers.CharField(source='report_type')
    itemName = serializers.CharField(source='item_name')
    category = serializers.CharField()
    campusLocation = serializers.CharField(source='campus_location')
    incidentDate = serializers.DateField(source='incident_date', allow_null=True)
    status = serializers.CharField()
    statusLabel = serializers.SerializerMethodField()
    isActive = serializers.BooleanField(source='is_active')
    submittedAt = serializers.DateTimeField(source='created_at')
    updatedAt = serializers.DateTimeField(source='updated_at')
    completedAt = serializers.DateTimeField(source='completed_at')
    archiveSemester = serializers.CharField(source='archive_semester')

    def get_statusLabel(self, report):
        return STATUS_LABELS.get(report.status, report.status)


class OwnReportSerializer(ProgressSerializer):
    """A signed-in student's own report on their dashboard: progress plus the
    photos they attached. Never used for other people's reports."""

    matchedFormId = serializers.CharField(source='matched_form_id', read_only=True)

    images = serializers.SerializerMethodField()
    description = serializers.CharField()
    canCancel = serializers.SerializerMethodField()
    cancelReasonLabel = serializers.SerializerMethodField()

    def get_images(self, report):
        return image_links(report, self.context.get('request'))

    def get_canCancel(self, report):
        return can_student_cancel(report)

    def get_cancelReasonLabel(self, report):
        reason = getattr(report, 'cancel_reason', '')
        return CancelReason(reason).label if reason else ''


class CancelReportSerializer(serializers.Serializer):
    """A student cancelling their own report from the dashboard."""

    reason = serializers.ChoiceField(choices=CancelReason.choices)
    note = serializers.CharField(max_length=500, required=False, allow_blank=True, trim_whitespace=True)


class PotentialMatchSerializer(serializers.ModelSerializer):
    """Public item details used to compare a lost report with found reports."""

    formId = serializers.CharField(source='form_id')
    itemName = serializers.CharField(source='item_name')
    campusLocation = serializers.CharField(source='campus_location')
    incidentDate = serializers.DateField(source='incident_date', allow_null=True)
    matchScore = serializers.IntegerField(source='match_score')

    class Meta:
        model = FoundReport
        fields = ['formId', 'itemName', 'category', 'campusLocation', 'incidentDate', 'matchScore']


class StatusUpdateSerializer(serializers.Serializer):
    """Used by Campus Security to update a report.

    status:        move the report to another stage
    matchedFormId: link this report to its lost/found match ('' removes the match)
    At least one is required.
    """

    status = serializers.ChoiceField(choices=ReportStatus.choices, required=False)
    matchedFormId = serializers.CharField(required=False, allow_blank=True, max_length=20)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError('Send a status, a matchedFormId, or both.')
        return attrs


from .models import ItemClaim


class ItemClaimSerializer(serializers.ModelSerializer):
    ownership_proof = serializers.CharField(
        max_length=1500,
        min_length=10,
        trim_whitespace=True,
    )

    def validate_lost_report_form_id(self, value):
        from .models import LostReport, normalize_form_id
        from .permissions import is_report_owner

        if not value:
            return ''

        form_id = normalize_form_id(value)
        report = LostReport.objects.filter(form_id=form_id).first()

        if report is None:
            raise serializers.ValidationError(
                'Select a valid active lost report.'
            )

        if not is_report_owner(self.context['request'].user, report):
            raise serializers.ValidationError(
                'You can only link your own lost reports.'
            )

        if report.status not in ['reported', 'possible_match']:
            raise serializers.ValidationError(
                'Select an active lost report.'
            )

        found_report = self.context.get('found_report')
        if found_report and report.category != found_report.category:
            raise serializers.ValidationError(
                'The lost and found reports must have the same category.'
            )

        if report.matched_form_id:
            raise serializers.ValidationError(
                'This lost report is already matched.'
            )

        return form_id

    class Meta:
        model = ItemClaim
        fields = [
            'id',
            'report_form_id',
            'lost_report_form_id',
            'ownership_proof',
            'status',
            'created_at',
        ]

        read_only_fields = [
            'id',
            'report_form_id',
            'status',
            'created_at',
        ]


def claim_report_lookup(claims):
    """{form ID: report} for the found and lost reports these claims point to
    (open or archived), loaded in a few queries."""
    ids = set()
    for claim in claims:
        ids.add(claim.report_form_id)
        if claim.lost_report_form_id:
            ids.add(claim.lost_report_form_id)
    found = {}
    for model in (FoundReport, LostReport, ArchivedReport):
        for report in model.objects.filter(form_id__in=ids):
            found[report.form_id] = report
    return found


class SecurityClaimSerializer(serializers.ModelSerializer):
    """A claim as Campus Security sees it, with the claimed item's details
    (name, category, location, semester, status) for searching and filtering."""

    claimant_username = serializers.CharField(
        source='claimant.username',
        read_only=True,
    )
    claimant_name = serializers.SerializerMethodField()
    item_name = serializers.SerializerMethodField()
    category = serializers.SerializerMethodField()
    campus_location = serializers.SerializerMethodField()
    report_status = serializers.SerializerMethodField()
    lost_item_name = serializers.SerializerMethodField()
    semester = serializers.SerializerMethodField()

    claimant_email = serializers.EmailField(
        source='claimant.email',
        read_only=True,
    )

    class Meta:
        model = ItemClaim
        fields = [
            'id',
            'report_form_id',
            'lost_report_form_id',
            'claimant_username',
            'claimant_email',
            'ownership_proof',
            'status',
            'security_notes',
            'created_at',
            'updated_at',
            'claimant_name',
            'item_name',
            'category',
            'campus_location',
            'report_status',
            'lost_item_name',
            'semester',
        ]

        read_only_fields = [
            'id',
            'report_form_id',
            'lost_report_form_id',
            'claimant_username',
            'claimant_email',
            'ownership_proof',
            'created_at',
            'updated_at',
        ]

    def _report(self, form_id):
        if not form_id:
            return None
        reports = self.context.get('reports')
        if reports is None:
            from .archive import find_report
            return find_report(form_id)
        return reports.get(form_id)

    def get_claimant_name(self, claim):
        return claim.claimant.get_full_name() or claim.claimant.username

    def get_item_name(self, claim):
        report = self._report(claim.report_form_id)
        return report.item_name if report else ''

    def get_category(self, claim):
        report = self._report(claim.report_form_id)
        return report.category if report else ''

    def get_campus_location(self, claim):
        report = self._report(claim.report_form_id)
        return report.campus_location if report else ''

    def get_report_status(self, claim):
        report = self._report(claim.report_form_id)
        return report.status if report else ''

    def get_lost_item_name(self, claim):
        report = self._report(claim.lost_report_form_id)
        return report.item_name if report else ''

    def get_semester(self, claim):
        from .models import semester_for
        from django.utils import timezone
        return semester_for(timezone.localtime(claim.created_at))

    def validate_status(self, value):
        if value not in ['approved', 'rejected']:
            raise serializers.ValidationError(
                'Select approved or rejected.'
            )
        return value
