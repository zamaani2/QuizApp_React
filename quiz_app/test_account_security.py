import json
import re
import smtplib
import time
from datetime import date
from urllib.parse import urlsplit
from unittest.mock import patch

from django.core import mail
from django.core.cache import cache
from django.contrib import admin as django_admin
from django.test import RequestFactory, TestCase, override_settings
from django.urls import reverse

from .rate_limiting import AUTH_RATE_LIMITS
from .account_security import (
    TEMP_PASSWORD_LOGIN_FRESH_SECONDS,
    TEMP_PASSWORD_LOGIN_SESSION_KEY,
    UNAMBIGUOUS_PASSWORD_ALPHABET,
)
from .models import (
    AcademicYear,
    Class,
    SchoolInformation,
    Student,
    StudentClass,
    Teacher,
    User,
)


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    SITE_URL="https://quiz.example.test",
)
class AccountSetupAndPasswordResetTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.school = SchoolInformation.objects.create(
            name="Account Test School",
            short_name="Account",
            slug="account-test-school",
            address="Test address",
            phone_number="5550100",
        )
        cls.school_admin = User.objects.create_user(
            username="account-test-admin",
            email="account-test-admin@example.test",
            password="Admin-Test-Password-837!",
            full_name="Account Test Admin",
            role="admin",
            school=cls.school,
        )
        cls.superadmin = User.objects.create_user(
            username="account-test-superadmin",
            email="account-test-superadmin@example.test",
            full_name="Account Test Superadmin",
            role="superadmin",
        )
        cls.superadmin.set_password("Superadmin-Test-Password-837!")
        cls.superadmin.save(update_fields=["password"])

    def setUp(self):
        cache.clear()

    def test_password_change_rejects_wrong_current_password(self):
        self.client.force_login(self.school_admin)
        response = self.client.post(
            "/api/v1/me/password/",
            data=json.dumps({
                "current_password": "not-the-current-password",
                "new_password": "Strong-New-Password-941!",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["code"], "INVALID_CURRENT_PASSWORD")

    def test_password_change_rejects_a_weak_password(self):
        self.client.force_login(self.school_admin)
        response = self.client.post(
            "/api/v1/me/password/",
            data=json.dumps({
                "current_password": "Admin-Test-Password-837!",
                "new_password": "short",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["code"], "WEAK_PASSWORD")
        self.assertIn("new_password", response.json()["fields"])

    def test_password_change_keeps_the_current_session_valid(self):
        self.client.force_login(self.school_admin)
        response = self.client.post(
            "/api/v1/me/password/",
            data=json.dumps({
                "current_password": "Admin-Test-Password-837!",
                "new_password": "Strong-New-Password-942!",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.client.session.get("_auth_user_id"), str(self.school_admin.pk))
        self.assertEqual(self.client.get("/api/v1/me/").status_code, 200)
        self.school_admin.refresh_from_db()
        self.assertTrue(self.school_admin.check_password("Strong-New-Password-942!"))

    def test_password_change_attempts_are_rate_limited(self):
        self.client.force_login(self.school_admin)
        with patch.dict(AUTH_RATE_LIMITS, {"password_change": {"ip": (1, 900)}}):
            for _ in range(1):
                self.client.post(
                    "/api/v1/me/password/",
                    data=json.dumps({
                        "current_password": "wrong",
                        "new_password": "Strong-New-Password-943!",
                    }),
                    content_type="application/json",
                )
            response = self.client.post(
                "/api/v1/me/password/",
                data=json.dumps({
                    "current_password": "wrong",
                    "new_password": "Strong-New-Password-943!",
                }),
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.json()["code"], "RATE_LIMITED")

    def get_reset_link_path(self):
        self.assertEqual(len(mail.outbox), 1)
        match = re.search(r"https?://[^\s]+", mail.outbox[0].body)
        self.assertIsNotNone(match)
        return urlsplit(match.group(0)).path

    def get_valid_confirm_path(self, link_path):
        response = self.client.get(link_path)
        self.assertEqual(response.status_code, 302)
        self.assertEqual(urlsplit(response.url).path, "/")
        self.assertIn("flow=password-reset-confirm", response.url)
        return link_path

    def set_password_from_link(self, confirm_path, password):
        return self.client.post(
            confirm_path,
            {
                "new_password1": password,
                "new_password2": password,
            },
            HTTP_ACCEPT="application/json",
        )

    def test_login_json_mode_returns_generic_error_for_invalid_credentials(self):
        response = self.client.post(
            reverse("quiz_app:login") + "?next=%2Fapp%2F",
            {"username": "missing-user", "password": "wrong-password"},
            HTTP_ACCEPT="application/json",
        )

        self.assertEqual(response.status_code, 401)
        self.assertEqual(
            response.json(),
            {
                "code": "INVALID_CREDENTIALS",
                "message": "Invalid username or password. Please try again.",
            },
        )

    def test_login_json_mode_creates_session_and_returns_validated_next(self):
        response = self.client.post(
            reverse("quiz_app:login") + "?next=%2Fapp%2Fteacher%2Fdashboard",
            {
                "username": self.school_admin.username,
                "password": "Admin-Test-Password-837!",
            },
            HTTP_ACCEPT="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                "success": True,
                "redirect_url": "/app/teacher/dashboard",
            },
        )
        self.assertEqual(
            self.client.session.get("_auth_user_id"), str(self.school_admin.pk)
        )

    def test_temporary_password_login_allows_fresh_forced_change_without_reentry(self):
        temporary_password = "Temporary-Password-837!"
        user = User.objects.create_user(
            username="forced-login-user",
            email="forced-login@example.test",
            password=temporary_password,
            full_name="Forced Login User",
            role="admin",
            school=self.school,
            must_change_password=True,
        )

        login_response = self.client.post(
            reverse("quiz_app:login"),
            {"username": user.username, "password": temporary_password},
            HTTP_ACCEPT="application/json",
        )

        self.assertEqual(login_response.status_code, 200)
        self.assertEqual(login_response.json()["redirect_url"], "/app/account")
        me_response = self.client.get("/api/v1/me/")
        self.assertFalse(me_response.json()["password_change"]["current_password_required"])

        change_response = self.client.post(
            "/api/v1/me/password/",
            data=json.dumps({
                "current_password": "",
                "new_password": "Strong-New-Password-1001!",
            }),
            content_type="application/json",
        )

        self.assertEqual(change_response.status_code, 200, change_response.content)
        user.refresh_from_db()
        self.assertFalse(user.must_change_password)
        self.assertTrue(user.check_password("Strong-New-Password-1001!"))
        self.assertNotIn(TEMP_PASSWORD_LOGIN_SESSION_KEY, self.client.session)

    def test_temporary_password_bypass_expires_and_requires_current_password(self):
        user = User.objects.create_user(
            username="expired-forced-login-user",
            email="expired-forced-login@example.test",
            password="Temporary-Password-838!",
            full_name="Expired Forced Login User",
            role="admin",
            school=self.school,
            must_change_password=True,
        )
        self.client.force_login(user)
        session = self.client.session
        session[TEMP_PASSWORD_LOGIN_SESSION_KEY] = {
            "user_id": str(user.pk),
            "authenticated_at": time.time() - TEMP_PASSWORD_LOGIN_FRESH_SECONDS - 1,
        }
        session.save()

        me_response = self.client.get("/api/v1/me/")
        self.assertTrue(me_response.json()["password_change"]["current_password_required"])
        change_response = self.client.post(
            "/api/v1/me/password/",
            data=json.dumps({
                "current_password": "",
                "new_password": "Strong-New-Password-1002!",
            }),
            content_type="application/json",
        )

        self.assertEqual(change_response.status_code, 400)
        self.assertEqual(change_response.json()["code"], "CURRENT_PASSWORD_REQUIRED")

    def test_login_json_mode_rejects_external_next_destination(self):
        response = self.client.post(
            reverse("quiz_app:login") + "?next=https%3A%2F%2Fevil.example%2F",
            {
                "username": self.school_admin.username,
                "password": "Admin-Test-Password-837!",
            },
            HTTP_ACCEPT="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["redirect_url"], "/app/admin/dashboard"
        )

    def test_login_without_json_accept_redirects_to_react_auth(self):
        response = self.client.post(
            reverse("quiz_app:login"),
            {"username": "missing-user", "password": "wrong-password"},
        )

        self.assertRedirects(
            response,
            "/",
            fetch_redirect_response=False,
        )

    def test_superadmin_login_route_always_opens_react_portal(self):
        response = self.client.get(
            reverse("quiz_app:superadmin_login")
            + "?next=%2Fapp%2Fsuperadmin%2Fadmins"
        )
        self.assertRedirects(
            response,
            "/?portal=superadmin&next=%2Fapp%2Fsuperadmin%2Fadmins",
            fetch_redirect_response=False,
        )

        classic_response = self.client.get(
            reverse("quiz_app:superadmin_login") + "?classic=1"
        )
        self.assertRedirects(
            classic_response,
            "/?portal=superadmin",
            fetch_redirect_response=False,
        )

    def test_superadmin_json_login_enforces_role_and_sets_superadmin_session(self):
        response = self.client.post(
            reverse("quiz_app:superadmin_login")
            + "?next=%2Fapp%2Fsuperadmin%2Fadmins",
            {
                "username": self.superadmin.username,
                "password": "Superadmin-Test-Password-837!",
            },
            HTTP_ACCEPT="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                "success": True,
                "redirect_url": "/app/superadmin/admins",
            },
        )
        self.assertEqual(
            self.client.session.get("_auth_user_id"),
            str(self.superadmin.pk),
        )
        self.assertTrue(self.client.session.get("is_superadmin"))

    def test_superadmin_temporary_password_login_marks_fresh_change_session(self):
        self.superadmin.must_change_password = True
        self.superadmin.save(update_fields=["must_change_password"])

        response = self.client.post(
            reverse("quiz_app:superadmin_login"),
            {
                "username": self.superadmin.username,
                "password": "Superadmin-Test-Password-837!",
            },
            HTTP_ACCEPT="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["redirect_url"], "/app/account")
        me_response = self.client.get("/api/v1/me/")
        self.assertFalse(me_response.json()["password_change"]["current_password_required"])

    def test_school_admin_cannot_sign_in_through_superadmin_json_portal(self):
        response = self.client.post(
            reverse("quiz_app:superadmin_login"),
            {
                "username": self.school_admin.username,
                "password": "Admin-Test-Password-837!",
            },
            HTTP_ACCEPT="application/json",
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["code"], "SUPERADMIN_LOGIN_REQUIRED")
        self.assertNotIn("_auth_user_id", self.client.session)

    def create_student(self, email):
        return Student.objects.create(
            admission_number="SETUPST01",
            full_name="Setup Student",
            date_of_birth=date(2010, 1, 1),
            gender="F",
            parent_contact="5550101",
            admission_date=date(2026, 1, 1),
            email=email,
            school=self.school,
        )

    def create_teacher(self, email):
        return Teacher.objects.create(
            full_name="Setup Teacher",
            contact_number="5550102",
            email=email,
            school=self.school,
        )

    def test_student_creation_sends_a_password_setup_link(self):
        with self.captureOnCommitCallbacks(execute=True):
            student = self.create_student("setup-student@example.test")

        user = User.objects.get(student_profile=student)
        self.assertEqual(user.role, "student")
        self.assertEqual(user.school, self.school)
        self.assertTrue(user.has_usable_password())
        self.assertFalse(hasattr(student, "temp_password"))
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("password-reset/", mail.outbox[0].body)
        self.assertNotIn("password is", mail.outbox[0].body.lower())
        self.assertNotIn(user.password, mail.outbox[0].body)

    def test_siblings_can_share_a_parent_email(self):
        shared_email = "siblings-parent@example.test"
        students = [
            Student.objects.create(
                admission_number=admission_number,
                full_name=name,
                date_of_birth=date(2010, 1, 1),
                gender="F",
                parent_contact="5550101",
                admission_date=date(2026, 1, 1),
                email=shared_email,
                school=self.school,
            )
            for admission_number, name in (
                ("SIBLING01", "Sibling One"),
                ("SIBLING02", "Sibling Two"),
            )
        ]

        first_user = User.objects.get(student_profile=students[0])
        second_user = User.objects.get(student_profile=students[1])
        self.assertEqual(first_user.email, shared_email)
        self.assertEqual(second_user.email, "SIBLING02@example.com")
        self.assertNotEqual(first_user.email, second_user.email)

    def test_teacher_creation_sends_a_password_setup_link(self):
        with self.captureOnCommitCallbacks(execute=True):
            teacher = self.create_teacher("setup-teacher@example.test")

        user = User.objects.get(teacher_profile=teacher)
        self.assertEqual(user.role, "teacher")
        self.assertEqual(user.school, self.school)
        self.assertTrue(user.has_usable_password())
        self.assertFalse(hasattr(teacher, "temp_password"))
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("password-reset/", mail.outbox[0].body)
        self.assertNotIn("password is", mail.outbox[0].body.lower())
        self.assertNotIn(user.password, mail.outbox[0].body)

    def test_admin_created_user_receives_a_setup_link_without_password_input(self):
        self.client.force_login(self.school_admin)
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                "/api/v1/users/",
                data=json.dumps({
                    "username": "setup-user",
                    "email": "setup-user@example.test",
                    "full_name": "Setup User",
                    "role": "teacher",
                    "school_id": self.school.pk,
                }),
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 201, response.content)
        user = User.objects.get(username="setup-user")
        self.assertEqual(user.role, "teacher")
        self.assertEqual(user.school, self.school)
        self.assertTrue(user.has_usable_password())
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("password-reset/", mail.outbox[0].body)
        self.assertNotIn("0000", mail.outbox[0].body)

    def test_superadmin_created_account_receives_a_setup_link(self):
        superadmin = User.objects.create_user(
            username="setup-superadmin",
            email="setup-superadmin@example.test",
            password="Superadmin-Test-Password-837!",
            full_name="Setup Superadmin",
            role="superadmin",
        )
        self.client.force_login(superadmin)

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                reverse("quiz_app:superadmin_admin_create"),
                {
                    "username": "setup-school-admin",
                    "email": "setup-school-admin@example.test",
                    "full_name": "Setup School Admin",
                    "school": self.school.pk,
                },
            )

        self.assertEqual(response.status_code, 200, response.content)
        user = User.objects.get(username="setup-school-admin")
        self.assertEqual(user.role, "admin")
        self.assertEqual(user.school, self.school)
        self.assertTrue(user.is_active)
        self.assertTrue(user.has_usable_password())
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("password-reset/", mail.outbox[0].body)

    def test_django_admin_created_account_receives_a_setup_link(self):
        admin_actor = User.objects.create_user(
            username="django-admin-actor",
            email="django-admin-actor@example.test",
            password="Django-Admin-Actor-Password-837!",
            full_name="Django Admin Actor",
            role="superadmin",
            is_staff=True,
            is_superuser=True,
        )
        new_user = User(
            username="django-admin-created",
            email="django-admin-created@example.test",
            full_name="Django Admin Created",
            role="admin",
            school=self.school,
        )
        new_user.set_password("Admin-Entered-Password-837!")
        request = RequestFactory().post("/admin/quiz_app/user/add/")
        request.user = admin_actor

        with self.captureOnCommitCallbacks(execute=True):
            django_admin.site._registry[User].save_model(
                request, new_user, form=None, change=False
            )

        self.assertTrue(User.objects.filter(pk=new_user.pk).exists())
        self.assertEqual(new_user.role, "admin")
        self.assertEqual(new_user.school, self.school)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("password-reset/", mail.outbox[0].body)
        self.assertNotIn("Admin-Entered-Password-837!", mail.outbox[0].body)

    def test_valid_setup_link_sets_password_and_cannot_be_reused(self):
        with self.captureOnCommitCallbacks(execute=True):
            student = self.create_student("activate-student@example.test")
        user = User.objects.get(student_profile=student)
        link_path = self.get_reset_link_path()
        confirm_path = self.get_valid_confirm_path(link_path)

        response = self.set_password_from_link(
            confirm_path, "New-Student-Password-938!"
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["success"])
        user.refresh_from_db()
        self.assertTrue(user.check_password("New-Student-Password-938!"))

        reused_response = self.set_password_from_link(
            link_path, "Another-Student-Password-939!"
        )
        self.assertEqual(reused_response.status_code, 400)
        self.assertEqual(reused_response.json()["code"], "INVALID_RESET_LINK")

    def test_expired_setup_link_is_rejected(self):
        with self.captureOnCommitCallbacks(execute=True):
            student = self.create_student("expired-student@example.test")
        link_path = self.get_reset_link_path()

        with override_settings(PASSWORD_RESET_TIMEOUT=-1):
            response = self.set_password_from_link(
                link_path, "New-Expired-Password-940!"
            )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["code"], "INVALID_RESET_LINK")

    def test_invalid_setup_link_is_rejected(self):
        with self.captureOnCommitCallbacks(execute=True):
            student = self.create_student("invalid-student@example.test")
        link_path = self.get_reset_link_path()
        path_parts = link_path.rstrip("/").split("/")
        invalid_path = "/".join(path_parts[:-1] + ["invalid-token"]) + "/"

        response = self.set_password_from_link(
            invalid_path, "New-Invalid-Password-941!"
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["code"], "INVALID_RESET_LINK")

    def test_password_reset_sends_link_and_updates_existing_account(self):
        user = User.objects.create_user(
            username="reset-existing-user",
            email="reset-existing@example.test",
            password="Old-Existing-Password-845!",
            full_name="Existing User",
            role="student",
            school=self.school,
        )

        response = self.client.post(
            reverse("quiz_app:password_reset"),
            {"email": user.email},
            HTTP_ACCEPT="application/json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["success"])
        link_path = self.get_reset_link_path()
        confirm_path = self.get_valid_confirm_path(link_path)
        response = self.set_password_from_link(
            confirm_path, "New-Existing-Password-946!"
        )
        self.assertEqual(response.status_code, 200, response.content)
        user.refresh_from_db()
        self.assertFalse(user.check_password("Old-Existing-Password-845!"))
        self.assertTrue(user.check_password("New-Existing-Password-946!"))

    def test_password_reset_response_does_not_disclose_account_existence(self):
        existing_user = User.objects.create_user(
            username="enumeration-test-user",
            email="enumeration-test@example.test",
            password="Existing-Password-845!",
            full_name="Enumeration Test User",
            role="student",
            school=self.school,
        )

        existing_response = self.client.post(
            reverse("quiz_app:password_reset"),
            {"email": existing_user.email},
            HTTP_ACCEPT="application/json",
        )
        unknown_response = self.client.post(
            reverse("quiz_app:password_reset"),
            {"email": "unknown-account@example.test"},
            HTTP_ACCEPT="application/json",
        )

        self.assertEqual(existing_response.status_code, 200)
        self.assertEqual(unknown_response.status_code, 200)
        self.assertEqual(existing_response.json(), unknown_response.json())

    def test_bulk_password_reset_sends_links_without_changing_passwords(self):
        user = User.objects.create_user(
            username="bulk-reset-user",
            email="bulk-reset@example.test",
            password="Bulk-Existing-Password-845!",
            full_name="Bulk Reset User",
            role="student",
            school=self.school,
        )
        original_password_hash = user.password
        self.client.force_login(self.school_admin)

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                "/api/v1/users/bulk-password-reset/",
                data=json.dumps({"user_ids": [user.pk], "school_id": self.school.pk}),
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 200, response.content)
        user.refresh_from_db()
        self.assertEqual(user.password, original_password_hash)
        self.assertEqual(len(mail.outbox), 1)

    def test_email_failure_keeps_created_account_and_does_not_log_secrets(self):
        with override_settings(
            EMAIL_BACKEND="django.core.mail.backends.smtp.EmailBackend",
            EMAIL_HOST="smtp.example.test",
        ):
            with patch(
                "django.core.mail.backends.smtp.EmailBackend.send_messages",
                side_effect=smtplib.SMTPException(
                    "private-password-reset-token"
                ),
            ):
                with self.assertLogs(
                    "quiz_app.account_security", level="WARNING"
                ) as captured_logs:
                    with self.captureOnCommitCallbacks(execute=True):
                        student = self.create_student(
                            "mail-failure@example.test"
                        )

        user = User.objects.get(student_profile=student)
        self.assertTrue(user.has_usable_password())
        self.assertTrue(user.is_active)
        self.assertTrue(
            any("delivery failed" in line for line in captured_logs.output)
        )
        self.assertNotIn(
            "private-password-reset-token", "\n".join(captured_logs.output)
        )

    def test_password_change_clears_must_change_password_flag(self):
        user = User.objects.create_user(
            username="forced-change-user",
            email="forced-change@example.test",
            password="Initial-Password-123!",
            full_name="Forced Change User",
            role="teacher",
            school=self.school,
            must_change_password=True,
        )
        self.assertTrue(user.must_change_password)
        self.client.force_login(user)

        response = self.client.post(
            "/api/v1/me/password/",
            data=json.dumps({
                "current_password": "Initial-Password-123!",
                "new_password": "Strong-New-Password-999!",
            }),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        user.refresh_from_db()
        self.assertFalse(user.must_change_password)
        self.assertTrue(user.check_password("Strong-New-Password-999!"))

    def test_me_api_returns_must_change_password_flag(self):
        user = User.objects.create_user(
            username="me-flag-user",
            email="me-flag@example.test",
            password="Initial-Password-123!",
            full_name="Me Flag User",
            role="admin",
            school=self.school,
            must_change_password=True,
        )
        self.client.force_login(user)
        response = self.client.get("/api/v1/me/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["user"]["must_change_password"])

        user.must_change_password = False
        user.save(update_fields=["must_change_password"])
        response2 = self.client.get("/api/v1/me/")
        self.assertFalse(response2.json()["user"]["must_change_password"])

    def test_bulk_password_reset_truthful_counts_with_placeholder_emails(self):
        student_with_email = Student.objects.create(
            admission_number="RESETST01",
            full_name="Student With Email",
            date_of_birth=date(2010, 1, 1),
            gender="F",
            parent_contact="5550101",
            admission_date=date(2026, 1, 1),
            email="real-student@example.test",
            school=self.school,
        )
        user_with_email = User.objects.get(student_profile=student_with_email)

        student_no_email = Student.objects.create(
            admission_number="RESETST02",
            full_name="Student No Email",
            date_of_birth=date(2010, 1, 1),
            gender="M",
            parent_contact="5550102",
            admission_date=date(2026, 1, 1),
            email=None,
            school=self.school,
        )
        user_no_email = User.objects.get(student_profile=student_no_email)

        mail.outbox.clear()
        self.client.force_login(self.school_admin)

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                "/api/v1/users/bulk-password-reset/",
                data=json.dumps({
                    "user_ids": [user_with_email.pk, user_no_email.pk],
                    "school_id": self.school.pk,
                }),
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()
        self.assertEqual(data["sent"], 1)
        self.assertEqual(data["skipped_no_email"], 1)
        self.assertEqual(data["failed"], 0)
        self.assertIn("1 skipped (no email)", data["message"])
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["real-student@example.test"])

    def test_generate_temporary_passwords_creates_unambiguous_credentials_and_csv(self):
        import csv
        import io

        year = AcademicYear.objects.create(
            name="2026/2027",
            start_date=date(2026, 1, 1),
            end_date=date(2026, 12, 31),
            is_current=True,
            school=self.school,
        )
        target_class = Class.objects.create(
            class_id="CL-TEST1",
            name="1Science",
            academic_year=year,
            school=self.school,
        )
        student = Student.objects.create(
            admission_number="TEMPST01",
            full_name="Temp Student",
            date_of_birth=date(2010, 1, 1),
            gender="F",
            parent_contact="5550101",
            admission_date=date(2026, 1, 1),
            email=None,
            school=self.school,
        )
        StudentClass.objects.create(
            student=student,
            assigned_class=target_class,
            school=self.school,
            is_active=True,
        )
        student_user = User.objects.get(student_profile=student)

        teacher = Teacher.objects.create(
            full_name="Temp Teacher",
            contact_number="5550103",
            email="temp-teacher@example.test",
            school=self.school,
        )
        teacher_user = User.objects.get(teacher_profile=teacher)

        self.client.force_login(self.school_admin)
        response = self.client.post(
            "/api/v1/users/temporary-passwords/",
            data=json.dumps({
                "user_ids": [student_user.pk, teacher_user.pk],
                "school_id": self.school.pk,
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response["Content-Type"].startswith("text/csv"))
        self.assertIn("attachment; filename=", response["Content-Disposition"])

        content = b"".join(response.streaming_content).decode("utf-8")
        lines = [line.strip() for line in content.strip().splitlines() if line.strip()]
        self.assertEqual(len(lines), 3)  # header + 2 users
        self.assertEqual(lines[0], "username,full_name,role,class,temporary_password")

        reader = csv.DictReader(io.StringIO(content))
        rows = list(reader)
        self.assertEqual(len(rows), 2)

        student_row = next(r for r in rows if r["username"] == student_user.username)
        self.assertEqual(student_row["role"], "student")
        self.assertEqual(student_row["class"], "1Science")
        student_temp_pw = student_row["temporary_password"]
        self.assertEqual(len(student_temp_pw), 10)
        self.assertTrue(all(c in UNAMBIGUOUS_PASSWORD_ALPHABET for c in student_temp_pw))

        teacher_row = next(r for r in rows if r["username"] == teacher_user.username)
        self.assertEqual(teacher_row["role"], "teacher")
        self.assertEqual(teacher_row["class"], "")
        teacher_temp_pw = teacher_row["temporary_password"]
        self.assertEqual(len(teacher_temp_pw), 10)
        self.assertTrue(all(c in UNAMBIGUOUS_PASSWORD_ALPHABET for c in teacher_temp_pw))

        student_user.refresh_from_db()
        teacher_user.refresh_from_db()
        self.assertTrue(student_user.must_change_password)
        self.assertTrue(teacher_user.must_change_password)
        self.assertNotEqual(student_user.password, student_temp_pw)
        self.assertTrue(student_user.check_password(student_temp_pw))
        self.assertTrue(teacher_user.check_password(teacher_temp_pw))

    def test_generate_temporary_passwords_accepts_one_custom_password_for_selected_users(self):
        import csv
        import io

        custom_password = "Custom-Temporary-Password-928!"
        users = [
            User.objects.create_user(
                username=f"custom-temp-{index}",
                email=f"custom-temp-{index}@example.test",
                password=f"Original-Password-{index}-827!",
                full_name=f"Custom Temp User {index}",
                role="student",
                school=self.school,
            )
            for index in (1, 2)
        ]
        self.client.force_login(self.school_admin)

        response = self.client.post(
            "/api/v1/users/temporary-passwords/",
            data=json.dumps({
                "user_ids": [user.pk for user in users],
                "school_id": self.school.pk,
                "custom_password": custom_password,
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        content = b"".join(response.streaming_content).decode("utf-8")
        rows = list(csv.DictReader(io.StringIO(content)))
        self.assertEqual(
            [row["temporary_password"] for row in rows],
            [custom_password, custom_password],
        )

        for user in users:
            user.refresh_from_db()
            self.assertTrue(user.check_password(custom_password))
            self.assertNotEqual(user.password, custom_password)
            self.assertTrue(user.must_change_password)

    def test_generate_temporary_passwords_rejects_weak_custom_password_without_changes(self):
        user = User.objects.create_user(
            username="weak-custom-temp",
            email="weak-custom-temp@example.test",
            password="Original-Password-829!",
            full_name="Weak Custom Temp User",
            role="student",
            school=self.school,
        )
        self.client.force_login(self.school_admin)

        response = self.client.post(
            "/api/v1/users/temporary-passwords/",
            data=json.dumps({
                "user_ids": [user.pk],
                "school_id": self.school.pk,
                "custom_password": "short",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["code"], "WEAK_PASSWORD")
        self.assertIn("custom_password", response.json()["fields"])
        user.refresh_from_db()
        self.assertTrue(user.check_password("Original-Password-829!"))
        self.assertFalse(user.must_change_password)

    def test_generate_temporary_passwords_caps_at_100_users(self):
        self.client.force_login(self.school_admin)
        response = self.client.post(
            "/api/v1/users/temporary-passwords/",
            data=json.dumps({
                "user_ids": list(range(1, 121)),
                "school_id": self.school.pk,
            }),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)
        data = response.json()
        self.assertEqual(data["code"], "VALIDATION_ERROR")
        self.assertEqual(data["message"], "Cannot process more than 100 users per request.")
        self.assertIn("user_ids", data["fields"])

    def test_generate_temporary_passwords_permissions_and_scoping(self):
        other_school = SchoolInformation.objects.create(
            name="Other School",
            short_name="Other",
            slug="other-school",
            phone_number="5550200",
        )
        other_user = User.objects.create_user(
            username="other-school-user",
            email="other@example.test",
            password="Password-123!",
            role="teacher",
            school=other_school,
        )

        # Anonymous: 401
        self.client.logout()
        res_anon = self.client.post(
            "/api/v1/users/temporary-passwords/",
            data=json.dumps({"user_ids": [other_user.pk]}),
            content_type="application/json",
        )
        self.assertEqual(res_anon.status_code, 401)

        # Student: 403
        student = User.objects.create_user(
            username="perm-student",
            email="perm-student@example.test",
            password="Password-123!",
            role="student",
            school=self.school,
        )
        self.client.force_login(student)
        res_student = self.client.post(
            "/api/v1/users/temporary-passwords/",
            data=json.dumps({"user_ids": [other_user.pk]}),
            content_type="application/json",
        )
        self.assertEqual(res_student.status_code, 403)

        # Admin targeting user in another school: 404
        self.client.force_login(self.school_admin)
        res_cross = self.client.post(
            "/api/v1/users/temporary-passwords/",
            data=json.dumps({"user_ids": [other_user.pk]}),
            content_type="application/json",
        )
        self.assertEqual(res_cross.status_code, 404)

        # Admin targeting self: 404
        res_self = self.client.post(
            "/api/v1/users/temporary-passwords/",
            data=json.dumps({"user_ids": [self.school_admin.pk]}),
            content_type="application/json",
        )
        self.assertEqual(res_self.status_code, 404)

        # Superadmin can target users with school_id: 200
        self.client.force_login(self.superadmin)
        res_super = self.client.post(
            "/api/v1/users/temporary-passwords/",
            data=json.dumps({
                "user_ids": [other_user.pk],
                "school_id": other_school.pk,
            }),
            content_type="application/json",
        )
        self.assertEqual(res_super.status_code, 200)
