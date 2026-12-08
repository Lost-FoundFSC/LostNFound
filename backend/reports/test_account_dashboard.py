"""Student Account Dashboard: who is signed in, AI matches with explanations,
and cancelling a report with a reason (moved to the archive, never deleted)."""
from unittest.mock import patch

from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APIClient, APITestCase

from .models import ArchivedReport, LostReport
from .tests import TempMediaMixin, UsersMixin

CLAUDE = 'matching.services._call_claude'


def claude_reply(form_id, score=91, reason='Same brand, colour and scratch on the lid.'):
    return f'{{"matches": [{{"form_id": "{form_id}", "score": {score}, "reason": "{reason}"}}]}}'


class MyAccountTests(UsersMixin, APITestCase):

    def setUp(self):
        self.make_users()
        self.url = reverse('my-account')

    def test_signed_out_is_refused(self):
        self.client.force_authenticate(user=None)
        self.assertIn(self.client.get(self.url).status_code, (401, 403))

    def test_returns_signed_in_user_and_csrf_token(self):
        self.student.first_name, self.student.last_name = 'Jane', 'Doe'
        self.student.save()
        self.client.force_authenticate(self.student)
        data = self.client.get(self.url).data
        self.assertEqual(data['name'], 'Jane Doe')
        self.assertEqual(data['email'], 'doej@farmingdale.edu')
        self.assertFalse(data['isCampusSecurity'])
        self.assertTrue(data['csrfToken'])

    def test_name_falls_back_to_username(self):
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(self.url).data['name'], 'student')


class MyReportMatchesTests(TempMediaMixin, UsersMixin, APITestCase):

    def setUp(self):
        super().setUp()
        self.make_users()
        self.client.force_authenticate(user=self.student)
        self.lost_id = self.submit().data['formId']
        self.found_id = self.submit(reportType='found', fullName='', email='', phone='',
                                    itemName='Black earbuds case').data['formId']
        self.url = reverse('my-report-matches', args=[self.lost_id])

    @override_settings(PUBLIC_DEMO_MODE=False)
    @patch.dict('os.environ', {'ANTHROPIC_API_KEY': 'test-key'})
    def test_shows_claude_score_explanation_and_model(self):
        self.client.force_authenticate(self.student)
        with patch(CLAUDE, return_value=claude_reply(self.found_id)):
            data = self.client.get(self.url).data
        self.assertTrue(data['available'])
        self.assertEqual(data['source'], 'claude')
        self.assertTrue(data['aiModel'])
        self.assertEqual(data['promptVersion'], 'v3')
        match = data['matches'][0]
        self.assertEqual(match['formId'], self.found_id)
        self.assertEqual(match['score'], 91)
        self.assertIn('scratch on the lid', match['reason'])
        self.assertEqual(match['itemName'], 'Black earbuds case')
        # Only public item details of the found report, never the finder's contact.
        self.assertEqual(set(match), {'formId', 'itemName', 'category', 'campusLocation',
                                      'incidentDate', 'score', 'reason'})

    @override_settings(PUBLIC_DEMO_MODE=False)
    def test_backup_scorer_is_labelled_without_a_model(self):
        self.client.force_authenticate(self.student)
        with patch(CLAUDE, side_effect=RuntimeError('no key')):
            data = self.client.get(self.url).data
        self.assertEqual(data['source'], 'fallback')
        self.assertIsNone(data['aiModel'])

    def test_other_students_get_404(self):
        self.client.force_authenticate(self.other_student)
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_signed_out_is_refused(self):
        from rest_framework.test import APIClient

        anonymous_client = APIClient()

        response = anonymous_client.get(self.url)
        self.assertIn(response.status_code, (401, 403))

    def test_found_report_has_no_matches(self):
        found_id = self.submit(reportType='found').data['formId']
        self.client.force_authenticate(self.student)
        data = self.client.get(reverse('my-report-matches', args=[found_id])).data
        self.assertFalse(data['available'])
        self.assertEqual(data['matches'], [])

    @override_settings(PUBLIC_DEMO_MODE=False)
    def test_hides_found_items_already_matched_to_someone_else(self):
        other_lost = self.submit(email='someoneelse@farmingdale.edu').data['formId']
        self.client.force_authenticate(self.security)
        self.client.patch(reverse('report-detail', args=[self.found_id]),
                          {'matchedFormId': other_lost}, format='json')
        self.client.force_authenticate(self.student)
        with patch(CLAUDE, return_value=claude_reply(self.found_id)):
            self.assertEqual(self.client.get(self.url).data['matches'], [])


class CancelMyReportTests(TempMediaMixin, UsersMixin, APITestCase):

    def setUp(self):
        super().setUp()
        self.make_users()
        self.client.force_authenticate(user=self.student)
        self.lost_id = self.submit().data['formId']
        self.url = reverse('my-report-cancel', args=[self.lost_id])

    def cancel(self, user=None, **body):
        self.client.force_authenticate(user or self.student)
        return self.client.post(self.url, body or {'reason': 'found_it'}, format='json')

    def test_cancel_moves_report_to_archive_with_reason(self):
        response = self.cancel(reason='no_longer_searching', note='  Bought a new one.  ')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'cancelled')
        self.assertFalse(response.data['isActive'])
        self.assertEqual(response.data['cancelReasonLabel'], "I'm no longer looking for it")
        self.assertFalse(LostReport.objects.filter(form_id=self.lost_id).exists())
        archived = ArchivedReport.objects.get(form_id=self.lost_id)  # kept, not deleted
        self.assertEqual(archived.cancel_reason, 'no_longer_searching')
        self.assertEqual(archived.cancel_note, 'Bought a new one.')

    def test_still_listed_on_dashboard_after_cancelling(self):
        self.cancel()
        reports = self.client.get(reverse('my-reports')).data
        cancelled = next(r for r in reports if r['formId'] == self.lost_id)
        self.assertEqual(cancelled['status'], 'cancelled')
        self.assertEqual(cancelled['cancelReasonLabel'], 'I found it myself')
        self.assertFalse(cancelled['canCancel'])

    def test_other_reason_needs_a_note(self):
        response = self.cancel(reason='other')
        self.assertEqual(response.status_code, 400)
        self.assertTrue(LostReport.objects.filter(form_id=self.lost_id).exists())

    def test_unknown_reason_refused(self):
        self.assertEqual(self.cancel(reason='because').status_code, 400)

    def test_reason_must_fit_the_report_type(self):
        self.assertEqual(self.cancel(reason='returned_to_owner').status_code, 400)

    def test_other_students_cannot_cancel(self):
        self.assertEqual(self.cancel(user=self.other_student).status_code, 404)
        self.assertTrue(LostReport.objects.filter(form_id=self.lost_id).exists())

    def test_signed_out_cannot_cancel(self):
        response = APIClient().post(self.url, {'reason': 'found_it'}, format='json')
        self.assertIn(response.status_code, (401, 403))

    def test_cannot_cancel_once_security_is_verifying(self):
        self.set_status(self.lost_id, 'under_verification')
        response = self.cancel()
        self.assertEqual(response.status_code, 400)
        self.assertIn('Campus Security', response.data['detail'])

    def test_cannot_cancel_twice(self):
        self.cancel()
        self.assertEqual(self.cancel().status_code, 400)

    def test_detail_says_what_can_be_done(self):
        self.client.force_authenticate(self.student)
        data = self.client.get(reverse('my-report-detail', args=[self.lost_id])).data
        self.assertTrue(data['canCancel'])
        self.assertEqual([r['value'] for r in data['cancelReasons']],
                         ['found_it', 'no_longer_searching', 'submitted_by_mistake', 'other'])

    def test_found_report_has_its_own_reasons(self):
        found_id = self.submit(reportType='found').data['formId']
        self.client.force_authenticate(self.student)
        data = self.client.get(reverse('my-report-detail', args=[found_id])).data
        self.assertIn('returned_to_owner', [r['value'] for r in data['cancelReasons']])

    def test_csrf_is_enforced_for_real_sessions(self):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(self.student)
        response = client.post(self.url, {'reason': 'found_it'}, format='json')
        self.assertEqual(response.status_code, 403)
        token = client.get(reverse('my-account')).data['csrfToken']
        response = client.post(self.url, {'reason': 'found_it'}, format='json',
                               HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 200)
