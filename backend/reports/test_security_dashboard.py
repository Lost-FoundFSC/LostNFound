
import json

from django.contrib.auth.models import User, Group
from django.test import TestCase, Client
from rest_framework.test import APITestCase

from reports.models import ItemClaim


class SecurityDashboardTests(APITestCase):

    def setUp(self):
        self.student = User.objects.create_user(
            username='R01234567',
            email='studenttest@farmingdale.edu',
            password='TestPassword123!'
        )

        self.security = User.objects.create_user(
            username='securitytest',
            email='securitytest@farmingdale.edu',
            password='TestPassword123!'
        )

        group, _ = Group.objects.get_or_create(
            name='Campus Security'
        )
        self.security.groups.add(group)

        self.claim = ItemClaim.objects.create(
            report_form_id='F#800000001',
            claimant=self.student,
            ownership_proof='The item has a red bicycle sticker.'
        )

        self.list_url = '/api/reports/claims/'
        self.detail_url = f'/api/reports/claims/{self.claim.id}/'

    def test_anonymous_cannot_view_claims(self):
        response = self.client.get(self.list_url)
        self.assertIn(response.status_code, [401, 403])

    def test_student_cannot_view_claims(self):
        self.client.force_authenticate(user=self.student)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 403)

    def test_security_can_view_claims(self):
        self.client.force_authenticate(user=self.security)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)

    def test_security_can_view_claim_details(self):
        self.client.force_authenticate(user=self.security)
        response = self.client.get(self.detail_url)
        self.assertEqual(response.status_code, 200)

    def test_security_can_approve_claim(self):
        self.client.force_authenticate(user=self.security)

        response = self.client.patch(
            self.detail_url,
            {
                'status': 'approved',
                'security_notes': 'Ownership verified.'
            },
            format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.claim.refresh_from_db()
        self.assertEqual(self.claim.status, 'approved')

    def test_student_cannot_approve_claim(self):
        self.client.force_authenticate(user=self.student)

        response = self.client.patch(
            self.detail_url,
            {'status': 'approved'},
            format='json'
        )

        self.assertEqual(response.status_code, 403)
        self.claim.refresh_from_db()
        self.assertEqual(self.claim.status, 'pending')

    def test_invalid_claim_status_rejected(self):
        self.client.force_authenticate(user=self.security)

        response = self.client.patch(
            self.detail_url,
            {'status': 'invalid'},
            format='json'
        )

        self.assertEqual(response.status_code, 400)

    def test_original_ownership_proof_is_preserved(self):
        self.client.force_authenticate(user=self.security)

        response = self.client.patch(
            self.detail_url,
            {
                'status': 'approved',
                'ownership_proof': 'Modified evidence'
            },
            format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.claim.refresh_from_db()
        self.assertEqual(
            self.claim.ownership_proof,
            'The item has a red bicycle sticker.'
        )


class AuthenticationTests(TestCase):

    def setUp(self):
        self.student = User.objects.create_user(
            username='R01234567',
            email='studenttest@farmingdale.edu',
            password='TestPassword123!'
        )

        self.security = User.objects.create_user(
            username='securitytest',
            email='securitytest@farmingdale.edu',
            password='TestPassword123!'
        )

        group, _ = Group.objects.get_or_create(
            name='Campus Security'
        )
        self.security.groups.add(group)

        self.client = Client(enforce_csrf_checks=True)

    def sign_in(self, login_id, role, password='TestPassword123!'):
        csrf = self.client.get('/api/auth/csrf/').json()['csrfToken']

        return self.client.post(
            '/api/auth/login/',
            data=json.dumps({
                'loginId': login_id,
                'password': password,
                'role': role
            }),
            content_type='application/json',
            HTTP_X_CSRFTOKEN=csrf
        )

    def test_security_login(self):
        response = self.sign_in(
            'securitytest@farmingdale.edu',
            'campusSecurity'
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['role'], 'campusSecurity')

    def test_student_login_with_ram_id(self):
        response = self.sign_in('R01234567', 'student')
        self.assertEqual(response.status_code, 200)

    def test_student_cannot_impersonate_security(self):
        response = self.sign_in(
            'studenttest@farmingdale.edu',
            'campusSecurity'
        )
        self.assertEqual(response.status_code, 403)

    def test_invalid_email_domain_rejected(self):
        response = self.sign_in(
            'securitytest@example.com',
            'campusSecurity'
        )
        self.assertEqual(response.status_code, 400)

    def test_wrong_password_rejected(self):
        response = self.sign_in(
            'securitytest@farmingdale.edu',
            'campusSecurity',
            password='WrongPassword'
        )
        self.assertEqual(response.status_code, 401)

    def test_login_requires_csrf(self):
        response = self.client.post(
            '/api/auth/login/',
            data=json.dumps({
                'loginId': 'securitytest@farmingdale.edu',
                'password': 'TestPassword123!',
                'role': 'campusSecurity'
            }),
            content_type='application/json'
        )
        self.assertEqual(response.status_code, 403)

    def test_logout_terminates_session(self):
        response = self.sign_in(
            'securitytest@farmingdale.edu',
            'campusSecurity'
        )
        self.assertEqual(response.status_code, 200)

        session = self.client.get('/api/auth/session/')
        self.assertTrue(session.json()['authenticated'])

        csrf = self.client.get('/api/auth/csrf/').json()['csrfToken']

        response = self.client.post(
            '/api/auth/logout/',
            HTTP_X_CSRFTOKEN=csrf
        )
        self.assertEqual(response.status_code, 200)

        session = self.client.get('/api/auth/session/')
        self.assertFalse(session.json()['authenticated'])
