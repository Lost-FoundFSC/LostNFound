"""Tests for the public Forms page (report form): saving reports, photos,
the campus map / GPS pin, and the list of campus locations."""
import json
import re
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework.test import APITestCase

from .locations import CAMPUS_BOUNDS, CAMPUS_LOCATIONS, is_on_campus
from .models import (
    ArchivedReport, FoundReport, FoundReportImage, LostReport, LostReportImage,
    RejectedSubmission,
)
from .tests import TempMediaMixin, UsersMixin, make_photo

ON_CAMPUS = {'mapLatitude': '40.752114', 'mapLongitude': '-73.427983'}
FRONTEND_LOCATIONS = (
    Path(__file__).resolve().parents[2] / 'frontend' / 'src' / 'data' / 'campusLocations.js'
)


class FormsPageTestCase(TempMediaMixin, UsersMixin, APITestCase):
    def setUp(self):
        super().setUp()
        self.make_users()
        self.client.force_authenticate(user=self.student)

    def security_view(self, form_id):
        self.client.force_authenticate(self.security)
        data = self.client.get(reverse('report-detail', args=[form_id])).data
        self.client.force_authenticate(None)
        return data


# ------------------------------------------- 1. reports saved in the database

class ReportStorageTests(FormsPageTestCase):

    def test_lost_report_from_form_is_saved_with_every_field(self):
        response = self.submit(
            images=[], estimatedValue='25.50', incidentTime='14:30',
            campusLocation='Hale Hall', locationDetails='Room 228C', **ON_CAMPUS,
        )
        self.assertEqual(response.status_code, 201, response.data)
        report = LostReport.objects.get(form_id=response.data['formId'])
        self.assertEqual(report.full_name, 'Jane Doe')
        self.assertEqual(report.email, 'doej@farmingdale.edu')
        self.assertEqual(report.phone, '(516) 555-1234')
        self.assertEqual(report.item_name, 'Black AirPods case')
        self.assertEqual(str(report.estimated_value), '25.50')
        self.assertEqual(report.incident_time.strftime('%H:%M'), '14:30')
        self.assertEqual(report.campus_location, 'Hale Hall')
        self.assertEqual(report.location_details, 'Room 228C')
        self.assertTrue(report.liability_accepted)
        self.assertFalse(FoundReport.objects.exists())

    def test_found_report_from_form_goes_to_found_table(self):
        response = self.submit(images=[], reportType='found', fullName='', email='', phone='')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertTrue(response.data['formId'].startswith('F#'))
        self.assertTrue(FoundReport.objects.filter(form_id=response.data['formId']).exists())
        self.assertFalse(LostReport.objects.exists())

    def test_found_report_can_be_sent_while_signed_out(self):
        self.client.force_authenticate(user=None)
        response = self.submit(
            [make_photo()], reportType='found', fullName='', email='', phone='',
        )
        self.assertEqual(response.status_code, 201, response.data)
        report = FoundReport.objects.get(form_id=response.data['formId'])
        self.assertIsNone(report.submitted_by)
        self.assertEqual(report.images.count(), 1)

    def test_lost_report_needs_sign_in(self):
        self.client.force_authenticate(user=None)
        response = self.submit(images=[])
        self.assertEqual(response.status_code, 401)
        self.assertFalse(LostReport.objects.exists())

    def test_date_and_time_are_required(self):
        for blank in ({'incidentDate': ''}, {'incidentTime': ''}):
            response = self.submit(images=[], **blank)
            self.assertEqual(response.status_code, 400)
            self.assertIn(next(iter(blank)), response.data)
        self.assertFalse(LostReport.objects.exists())

    def test_map_pin_still_optional(self):
        response = self.submit(images=[], mapLatitude='', mapLongitude='')
        self.assertEqual(response.status_code, 201, response.data)

    def test_rejected_report_is_not_saved(self):
        response = self.submit(images=[], itemName='')
        self.assertEqual(response.status_code, 400)
        self.assertFalse(LostReport.objects.exists())
        self.assertEqual(RejectedSubmission.objects.count(), 1)  # kept for security instead

    def test_public_search_handles_reports_without_a_date(self):
        # Date is required now, but reports saved before that can have none.
        self.submit(itemName='Dated item')
        LostReport.objects.create(category='Other', item_name='Undated item', description='Old report')
        response = self.client.get(reverse('public-report-search'))
        self.assertEqual(response.status_code, 200)
        results = response.data['results']
        self.assertEqual([item['itemName'] for item in results], ['Dated item', 'Undated item'])
        self.assertIsNone(results[1]['incidentDate'])


# ------------------------------------------------------------- 2. photos

class PhotoTests(FormsPageTestCase):

    def test_each_photo_is_linked_to_its_own_report(self):
        lost_id = self.submit([make_photo('a.jpg'), make_photo('b.png', 'PNG')]).data['formId']
        found_id = self.submit([make_photo('c.jpg')], reportType='found').data['formId']

        lost = LostReport.objects.get(form_id=lost_id)
        found = FoundReport.objects.get(form_id=found_id)
        self.assertEqual(lost.images.count(), 2)
        self.assertEqual(found.images.count(), 1)
        self.assertEqual(LostReportImage.objects.count(), 2)
        self.assertEqual(FoundReportImage.objects.count(), 1)

        lost_urls = [image['url'] for image in self.security_view(lost_id)['images']]
        found_urls = [image['url'] for image in self.security_view(found_id)['images']]
        self.assertTrue(all(lost_id.replace('#', '') in url for url in lost_urls))
        self.assertTrue(all(found_id.replace('#', '') in url for url in found_urls))

    def test_security_lists_include_photos(self):
        self.submit([make_photo()], reportType='found')
        self.client.force_authenticate(self.security)
        reports = self.client.get(reverse('found-report-list')).data
        self.assertEqual(len(reports[0]['images']), 1)

    def test_owner_sees_photos_on_their_own_reports(self):
        form_id = self.submit([make_photo()]).data['formId']  # submitted as doej@farmingdale.edu
        self.client.force_authenticate(self.student)            # account doej@farmingdale.edu
        mine = self.client.get(reverse('my-reports')).data
        self.assertEqual(mine[0]['formId'], form_id)
        self.assertEqual(len(mine[0]['images']), 1)
        photo = self.client.get(mine[0]['images'][0]['url'])
        self.assertEqual(photo.status_code, 200)
        self.assertEqual(photo['Cache-Control'], 'private, no-store')

    def test_owner_photos_stay_visible_after_archive(self):
        form_id = self.submit([make_photo()]).data['formId']
        self.set_status(form_id, 'returned')
        self.client.force_authenticate(self.student)
        mine = self.client.get(reverse('my-reports')).data
        self.assertEqual(self.client.get(mine[0]['images'][0]['url']).status_code, 200)

    def test_other_students_and_public_never_get_photos(self):
        form_id = self.submit([make_photo()]).data['formId']
        url = reverse('report-image', args=[form_id, LostReportImage.objects.get().id])

        self.client.force_authenticate(user=None)

        self.assertIn(self.client.get(url).status_code, (401, 403))  # not signed in
        progress = self.client.get(reverse('report-progress', args=[form_id])).data
        self.assertNotIn('images', progress)  # anyone with the form ID
        search = self.client.get(reverse('public-report-search')).data['results']
        self.assertNotIn('images', search[0])

        self.client.force_authenticate(self.other_student)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.assertEqual(self.client.get(reverse('my-reports')).data, [])

    def test_owner_still_cannot_use_security_pages(self):
        form_id = self.submit([make_photo()]).data['formId']
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(reverse('report-detail', args=[form_id])).status_code, 403)
        self.assertEqual(self.client.get(reverse('lost-report-list')).status_code, 403)

    def test_finder_who_gave_email_sees_found_report_photos(self):
        form_id = self.submit([make_photo()], reportType='found').data['formId']  # same email as self.student
        self.client.force_authenticate(self.student)
        mine = self.client.get(reverse('my-reports')).data
        self.assertEqual([report['formId'] for report in mine], [form_id])
        self.assertEqual(self.client.get(mine[0]['images'][0]['url']).status_code, 200)

        self.client.force_authenticate(self.other_student)
        url = reverse('report-image', args=[form_id, FoundReportImage.objects.get().id])
        self.assertEqual(self.client.get(url).status_code, 403)

    def test_found_report_without_email_photos_follow_account_ownership(self):
        form_id = self.submit(
            [make_photo()],
            reportType='found',
            fullName='',
            email='',
            phone=''
        ).data['formId']

        url = reverse(
            'report-image',
            args=[form_id, FoundReportImage.objects.get().id]
        )

        self.client.force_authenticate(user=self.other_student)
        self.assertEqual(self.client.get(url).status_code, 403)

        self.client.force_authenticate(user=self.student)
        self.assertEqual(self.client.get(url).status_code, 200)

        self.client.force_authenticate(user=self.security)
        self.assertEqual(self.client.get(url).status_code, 200)

    def test_large_phone_photo_is_shrunk_not_rejected(self):
        big = make_photo('48mp.jpg', size=(8064, 6048))  # 48.8 megapixels
        response = self.submit([big])
        self.assertEqual(response.status_code, 201, response.data)
        with LostReportImage.objects.get().image.open('rb') as stored:
            self.assertEqual(max(Image.open(stored).size), 4000)

    def test_owner_can_open_their_full_report_form(self):
        form_id = self.submit([make_photo()], mapSource='gps', mapAccuracy=5, **ON_CAMPUS).data['formId']
        url = reverse('my-report-detail', args=[form_id])
        self.client.force_authenticate(user=None)

        self.assertIn(self.client.get(url).status_code, (401, 403))

        self.client.force_authenticate(self.student)
        data = self.client.get(url).data
        self.assertEqual(data['formId'], form_id)
        self.assertEqual(data['itemName'], 'Black AirPods case')
        self.assertEqual(data['incidentTime'], '14:30:00')
        self.assertEqual(data['mapSource'], 'gps')
        self.assertEqual(len(data['images']), 1)

        self.client.force_authenticate(self.other_student)
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_students_cannot_change_their_report(self):
        form_id = self.submit().data['formId']
        changes = {'itemName': 'Changed', 'status': 'returned', 'matchedFormId': 'F#123456789'}
        self.client.force_authenticate(self.student)  # the person who submitted it
        own = reverse('my-report-detail', args=[form_id])
        for method in (self.client.put, self.client.patch, self.client.delete):
            self.assertEqual(method(own, changes, format='json').status_code, 405)
        detail = reverse('report-detail', args=[form_id])
        for method in (self.client.put, self.client.patch, self.client.delete):
            self.assertIn(method(detail, changes, format='json').status_code, (403, 405))
        report = LostReport.objects.get(form_id=form_id)
        self.assertEqual((report.item_name, report.status, report.matched_form_id), ('Black AirPods case', 'reported', ''))

    def test_finder_can_open_their_found_report_form(self):
        form_id = self.submit(reportType='found').data['formId']
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(reverse('my-report-detail', args=[form_id])).data['reportType'], 'found')

    def test_photo_response_is_not_cached(self):
        form_id = self.submit([make_photo()]).data['formId']
        self.client.force_authenticate(self.security)
        url = self.client.get(reverse('report-detail', args=[form_id])).data['images'][0]['url']
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'private, no-store')


# ------------------------------------- rejected submissions kept for security

class RejectedSubmissionTests(FormsPageTestCase):
    """Refused submissions keep: time, reason, report type, failed field
    names, email, and the fields as filled in. Files are not kept."""

    def test_short_record_is_kept(self):
        response = self.submit(itemName='', description='<script>alert(1)</script>', campusLocation='Hogwarts')
        self.assertEqual(response.status_code, 400)
        rejected = RejectedSubmission.objects.get()
        self.assertEqual(rejected.reason, 'invalid_fields')
        self.assertEqual(rejected.report_type, 'lost')
        self.assertEqual(rejected.email, 'doej@farmingdale.edu')
        self.assertEqual(sorted(rejected.failed_fields), ['campusLocation', 'itemName'])
        self.assertFalse(LostReport.objects.exists())

    def test_fields_are_kept_as_filled_in(self):
        self.submit(itemName='', description='<script>alert(1)</script>', phone='516-555-0000')
        filled_in = RejectedSubmission.objects.get().submitted_data
        self.assertEqual(filled_in['itemName'], '')
        self.assertEqual(filled_in['description'], '<script>alert(1)</script>')
        self.assertEqual(filled_in['phone'], '516-555-0000')
        self.assertEqual(filled_in['email'], 'doej@farmingdale.edu')

    def test_long_values_are_trimmed(self):
        self.submit(itemName='', description='A' * 20000)
        kept = RejectedSubmission.objects.get().submitted_data['description']
        self.assertLess(len(kept), 2100)
        self.assertTrue(kept.endswith('[trimmed]'))

    def test_account_email_used_when_signed_in(self):
        self.client.force_authenticate(self.student)
        self.submit(itemName='', email='typed@example.com')
        self.assertEqual(RejectedSubmission.objects.get().email, 'doej@farmingdale.edu')

    def test_found_report_without_email(self):
        self.submit(reportType='found', fullName='', email='', phone='', itemName='')
        rejected = RejectedSubmission.objects.get()
        self.assertEqual(
        (rejected.report_type, rejected.email),
        ('found', self.student.email)
    )

    def test_bad_photo_is_recorded_but_file_not_kept(self):
        fake = SimpleUploadedFile('cat.jpg', b'not a photo', content_type='image/jpeg')
        self.assertEqual(self.submit([fake]).status_code, 400)
        rejected = RejectedSubmission.objects.get()
        self.assertEqual((rejected.reason, rejected.failed_fields), ('invalid_photos', ['images']))
        self.assertEqual(rejected.submitted_data['_photos_sent'], 1)
        self.assertEqual(rejected.submitted_data['itemName'], 'Black AirPods case')
        self.assertNotIn('images', rejected.submitted_data)  # the file itself is not kept

    def test_unknown_type_and_broken_requests_are_recorded(self):
        self.client.post(reverse('report-submit'), {'reportType': 'stolen'}, format='json')
        self.client.post(reverse('report-submit'), '{"reportType": "lost",', content_type='application/json')
        response = self.client.post(reverse('report-submit'), [1, 2, 3], format='json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            sorted(RejectedSubmission.objects.values_list('reason', flat=True)),
            ['invalid_type', 'invalid_type', 'unreadable'],
        )

    def test_accepted_reports_are_not_recorded(self):
        self.assertEqual(self.submit([make_photo()]).status_code, 201)
        self.assertFalse(RejectedSubmission.objects.exists())

    @override_settings(STORAGES={
        'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
        'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
    })
    def test_admin_lists_rejected_submissions(self):
        self.submit(itemName='')
        self.client.force_login(get_user_model().objects.create_superuser('admin', password='x'))
        listing = self.client.get(reverse('admin:reports_rejectedsubmission_changelist'))
        self.assertContains(listing, 'doej@farmingdale.edu')
        self.assertContains(listing, 'Form fields failed checks')

    def test_security_group_can_review(self):
        self.assertTrue(self.security.has_perm('reports.change_rejectedsubmission'))
        self.assertFalse(self.student.has_perm('reports.view_rejectedsubmission'))


# -------------------------------------------------- 3. campus map / GPS pin

class MapAndGpsTests(FormsPageTestCase):

    def test_pin_placed_on_map(self):
        form_id = self.submit(images=[], mapSource='map', **ON_CAMPUS).data['formId']
        data = self.security_view(form_id)
        self.assertEqual(data['mapSource'], 'map')
        self.assertIsNone(data['mapAccuracy'])

    def test_pin_without_source_counts_as_map_pin(self):
        form_id = self.submit(**ON_CAMPUS).data['formId']
        self.assertEqual(LostReport.objects.get(form_id=form_id).map_source, 'map')

    def test_gps_pin_saved_with_accuracy(self):
        form_id = self.submit(images=[], mapSource='gps', mapAccuracy='12', **ON_CAMPUS).data['formId']
        report = LostReport.objects.get(form_id=form_id)
        self.assertEqual(report.map_source, 'gps')
        self.assertEqual(report.map_accuracy_m, 12)
        data = self.security_view(form_id)
        self.assertEqual(data['mapSource'], 'gps')
        self.assertEqual(data['mapAccuracy'], 12)

    def test_accuracy_ignored_for_map_pins(self):
        form_id = self.submit(mapSource='map', mapAccuracy=30, **ON_CAMPUS).data['formId']
        self.assertIsNone(LostReport.objects.get(form_id=form_id).map_accuracy_m)

    def test_source_and_accuracy_cleared_without_pin(self):
        response = self.submit(images=[], mapLatitude='', mapLongitude='', mapSource='gps', mapAccuracy='8')
        self.assertEqual(response.status_code, 201, response.data)
        report = LostReport.objects.get()
        self.assertEqual(report.map_source, '')
        self.assertIsNone(report.map_accuracy_m)

    def test_off_campus_pin_rejected(self):
        # Republic Airport, outside the main campus map.
        response = self.submit(mapLatitude='40.728800', mapLongitude='-73.413400')
        self.assertEqual(response.status_code, 400)
        self.assertIn('mapLatitude', response.data)
        self.assertFalse(LostReport.objects.exists())

    def test_bad_source_and_accuracy_rejected(self):
        self.assertEqual(self.submit(mapSource='satellite', **ON_CAMPUS).status_code, 400)
        self.assertEqual(self.submit(mapSource='gps', mapAccuracy=-1, **ON_CAMPUS).status_code, 400)
        self.assertEqual(self.submit(mapSource='gps', mapAccuracy=999999, **ON_CAMPUS).status_code, 400)

    def test_gps_details_kept_in_archive(self):
        form_id = self.submit(mapSource='gps', mapAccuracy=9, **ON_CAMPUS).data['formId']
        self.set_status(form_id, 'returned')
        archived = ArchivedReport.objects.get(form_id=form_id)
        self.assertEqual((archived.map_source, archived.map_accuracy_m), ('gps', 9))

    def test_pin_not_public(self):
        form_id = self.submit(mapSource='gps', mapAccuracy=9, **ON_CAMPUS).data['formId']
        progress = self.client.get(reverse('report-progress', args=[form_id])).data
        self.assertNotIn('mapSource', progress)
        self.assertNotIn('mapAccuracy', progress)

    @override_settings(STORAGES={
        'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
        'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
    })
    def test_admin_shows_google_maps_link(self):
        form_id = self.submit(mapSource='gps', mapAccuracy=9, **ON_CAMPUS).data['formId']
        admin_user = get_user_model().objects.create_superuser('admin', password='x')
        self.client.force_login(admin_user)
        report = LostReport.objects.get(form_id=form_id)
        page = self.client.get(reverse('admin:reports_lostreport_change', args=[report.pk]))
        self.assertContains(page, 'https://www.google.com/maps/search/?api=1&amp;query=40.752114,-73.427983')
        self.assertContains(page, 'Device GPS (±9 m)')

    def test_campus_bounds_contain_campus_center(self):
        self.assertTrue(is_on_campus('40.7529', '-73.4266'))
        self.assertFalse(is_on_campus('40.7288', '-73.4134'))
        self.assertLess(CAMPUS_BOUNDS['south'], CAMPUS_BOUNDS['north'])
        self.assertLess(CAMPUS_BOUNDS['west'], CAMPUS_BOUNDS['east'])


# ------------------------------------------------------ 4. campus locations

class CampusLocationTests(FormsPageTestCase):

    def test_every_listed_location_is_accepted(self):
        for location in CAMPUS_LOCATIONS:
            response = self.submit(campusLocation=location)
            self.assertEqual(response.status_code, 201, (location, response.data))
        self.assertEqual(
            sorted(LostReport.objects.values_list('campus_location', flat=True)),
            sorted(CAMPUS_LOCATIONS),
        )

    def test_location_name_is_saved_in_standard_form(self):
        form_id = self.submit(campusLocation='  greenley LIBRARY ').data['formId']
        self.assertEqual(LostReport.objects.get(form_id=form_id).campus_location, 'Greenley Library')

    def test_unknown_location_rejected(self):
        response = self.submit(campusLocation='Hogwarts')
        self.assertEqual(response.status_code, 400)
        self.assertIn('campusLocation', response.data)

    def test_no_duplicate_locations(self):
        self.assertEqual(len(CAMPUS_LOCATIONS), len({name.casefold() for name in CAMPUS_LOCATIONS}))

    def test_locations_endpoint(self):
        data = self.client.get(reverse('campus-locations')).data
        self.assertEqual(data['buildings'] + data['other'], CAMPUS_LOCATIONS)
        self.assertEqual(set(data['mapBounds']), {'north', 'south', 'east', 'west'})

    def test_frontend_list_matches_backend(self):
        if not FRONTEND_LOCATIONS.exists():
            self.skipTest('frontend folder not available')
        source = FRONTEND_LOCATIONS.read_text(encoding='utf-8')
        names = []
        for list_name in ('CAMPUS_BUILDINGS', 'CAMPUS_OTHER_LOCATIONS'):
            block = re.search(rf'{list_name} = Object\.freeze\(\[(.*?)\]\)', source, re.S).group(1)
            names += [json.loads(f'"{name}"') for name in re.findall(r'"((?:[^"\\]|\\.)*)"', block)]
        self.assertEqual(names, CAMPUS_LOCATIONS)
