import json

from django.contrib.auth import get_user_model
from django.test import TestCase, Client


class AuthenticationTests(TestCase):

    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)
        self.user = get_user_model().objects.create_user(
            username="R12345678",
            email="teststudent@farmingdale.edu",
            password="LocalTest!2026"
        )

    def login_request(self, login_id, password, role="student"):
        csrf_response = self.client.get("/api/auth/csrf/")
        csrf_token = csrf_response.json()["csrfToken"]

        return self.client.post(
            "/api/auth/login/",
            data=json.dumps({
                "loginId": login_id,
                "password": password,
                "role": role
            }),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=csrf_token
        )

    def test_student_email_login(self):
        response = self.login_request(
            "teststudent@farmingdale.edu",
            "LocalTest!2026"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["role"], "student")

    def test_student_ram_id_login(self):
        response = self.login_request(
            "R12345678",
            "LocalTest!2026"
        )
        self.assertEqual(response.status_code, 200)

    def test_invalid_password(self):
        response = self.login_request(
            "teststudent@farmingdale.edu",
            "WrongPassword"
        )
        self.assertEqual(response.status_code, 401)

    def test_non_fsc_email(self):
        response = self.login_request(
            "teststudent@gmail.com",
            "LocalTest!2026"
        )
        self.assertEqual(response.status_code, 400)

    def test_unauthorized_role(self):
        response = self.login_request(
            "teststudent@farmingdale.edu",
            "LocalTest!2026",
            role="campus-security"
        )
        self.assertEqual(response.status_code, 403)

    def test_authenticated_session(self):
        self.login_request(
            "R12345678",
            "LocalTest!2026"
        )

        response = self.client.get("/api/auth/me/")
        self.assertTrue(response.json()["authenticated"])

    def test_logout(self):
        self.login_request(
            "R12345678",
            "LocalTest!2026"
        )

        csrf_response = self.client.get("/api/auth/csrf/")
        csrf_token = csrf_response.json()["csrfToken"]

        response = self.client.post(
            "/api/auth/logout/",
            HTTP_X_CSRFTOKEN=csrf_token
        )

        self.assertEqual(response.status_code, 200)

        session = self.client.get("/api/auth/me/")
        self.assertFalse(session.json()["authenticated"])