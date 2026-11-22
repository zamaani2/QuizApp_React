"""
Tests for Rank 3 · P0-2: Finalising expired quiz attempts.
Verifies:
1. Expired attempt gets finalised and scored from saved answers.
2. Non-expired attempt is untouched.
3. 30s grace period enforcement.
4. Running twice is a no-op (idempotency).
5. Untimed attempts (time_limit == 0) are untouched.
6. Management command execution and --dry-run support.
7. Lazy finalisation in teacher_results_api_view, teacher_grading_api_view, and export.
"""
import os
import tempfile
import unittest.mock as mock
from io import StringIO
from django.test import TestCase, Client, override_settings
from django.utils import timezone
from django.core.management import call_command
from django.urls import reverse

from .models import (
    User,
    SchoolInformation,
    Teacher,
    Student,
    AcademicYear,
    Term,
    Subject,
    Class,
    Quiz,
    Question,
    AnswerChoice,
    QuizAttempt,
    QuizResponse,
    StudentClass,
    TeacherSubjectAssignment,
)
from .attempt_finalisation import (
    finalise_expired_attempts,
    finalise_expired_for_quiz,
    is_attempt_expired,
)


class ExpiredAttemptsFinalisationTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.password = "Secr3t-Pass!"

        self.school = SchoolInformation.objects.create(
            name="Hogwarts Academy",
            short_name="HOG",
            slug="hogwarts",
            school_code="HOG01",
            address="Highlands",
            phone_number="1234567890",
        )
        self.academic_year = AcademicYear.objects.create(
            name="2026/2027",
            start_date=timezone.now().date(),
            end_date=(timezone.now() + timezone.timedelta(days=365)).date(),
            school=self.school,
        )
        self.term = Term.objects.create(
            academic_year=self.academic_year,
            term_number=1,
            start_date=timezone.now().date(),
            end_date=(timezone.now() + timezone.timedelta(days=120)).date(),
            school=self.school,
        )
        self.subject = Subject.objects.create(
            subject_name="Transfiguration",
            subject_code="TRN101",
            school=self.school,
        )
        self.class_obj = Class.objects.create(
            name="Class 1A",
            school=self.school,
            academic_year=self.academic_year,
        )

        # Teacher
        self.teacher = Teacher.objects.create(
            full_name="Minerva McGonagall",
            contact_number="1111",
            school=self.school,
        )
        self.teacher_user = User.objects.get(teacher_profile=self.teacher)
        self.teacher_user.set_password(self.password)
        self.teacher_user.save()

        # Student
        self.student = Student.objects.create(
            admission_number="ADM-001",
            full_name="Harry Potter",
            date_of_birth="2010-07-31",
            gender="M",
            parent_contact="1111",
            school=self.school,
        )
        self.student_user = User.objects.get(student_profile=self.student)
        self.student_user.set_password(self.password)
        self.student_user.save()

        self.assignment = TeacherSubjectAssignment.objects.create(
            teacher=self.teacher,
            subject=self.subject,
            class_assigned=self.class_obj,
            academic_year=self.academic_year,
            school=self.school,
            is_active=True,
        )
        self.enrollment = StudentClass.objects.create(
            student=self.student,
            assigned_class=self.class_obj,
            school=self.school,
        )

        # Standard Timed Quiz (10 mins)
        self.timed_quiz = Quiz.objects.create(
            title="Transfiguration Pop Quiz",
            school=self.school,
            teacher=self.teacher,
            subject=self.subject,
            term=self.term,
            time_limit=10,
            passing_marks=5,
            total_marks=10,
            is_active=True,
        )

        # Add 2 Questions (5 marks each)
        self.q1 = Question.objects.create(
            quiz=self.timed_quiz,
            school=self.school,
            question_text="What is the incantation to turn a match into a needle?",
            question_type="multiple_choice",
            marks=5,
            order=1,
        )
        self.q1_c1 = AnswerChoice.objects.create(
            question=self.q1,
            school=self.school,
            choice_text="Acus",
            is_correct=True,
            order=1,
        )
        self.q1_c2 = AnswerChoice.objects.create(
            question=self.q1,
            school=self.school,
            choice_text="Ignis",
            is_correct=False,
            order=2,
        )

        self.q2 = Question.objects.create(
            quiz=self.timed_quiz,
            school=self.school,
            question_text="What branch of magic transforms objects?",
            question_type="multiple_choice",
            marks=5,
            order=2,
        )
        self.q2_c1 = AnswerChoice.objects.create(
            question=self.q2,
            school=self.school,
            choice_text="Transfiguration",
            is_correct=True,
            order=1,
        )
        self.q2_c2 = AnswerChoice.objects.create(
            question=self.q2,
            school=self.school,
            choice_text="Charms",
            is_correct=False,
            order=2,
        )

    def test_expired_attempt_finalised_and_scored_from_saved_answers(self):
        """
        An unsubmitted attempt past its deadline (+30s grace) is finalised and
        scored from answers saved before the student lost connection.
        """
        attempt = QuizAttempt.objects.create(
            quiz=self.timed_quiz,
            student=self.student,
            school=self.school,
            is_submitted=False,
            is_completed=False,
        )
        attempt.capture_configuration()

        # Student saved answer for Question 1 (correct, 5 marks)
        resp1 = QuizResponse.objects.create(
            attempt=attempt,
            question=self.q1,
            school=self.school,
            selected_choice=self.q1_c1,
        )
        resp1.selected_choices.add(self.q1_c1)

        # Started 20 minutes ago (time limit is 10 mins)
        started_time = timezone.now() - timezone.timedelta(minutes=20)
        QuizAttempt.objects.filter(pk=attempt.pk).update(started_at=started_time)
        attempt.refresh_from_db()

        self.assertTrue(is_attempt_expired(attempt))

        summary = finalise_expired_attempts()
        self.assertEqual(summary["finalised"], 1)
        self.assertIn(attempt.pk, summary["attempt_ids"])

        attempt.refresh_from_db()
        self.assertTrue(attempt.is_submitted)
        self.assertTrue(attempt.is_completed)
        self.assertIsNotNone(attempt.submitted_at)
        self.assertEqual(attempt.score, 5.0)
        self.assertEqual(attempt.percentage, 50.0)

    def test_non_expired_attempt_untouched(self):
        """
        An in-progress attempt within its time limit must NOT be finalised.
        """
        attempt = QuizAttempt.objects.create(
            quiz=self.timed_quiz,
            student=self.student,
            school=self.school,
            is_submitted=False,
            is_completed=False,
        )
        # Started 5 minutes ago (limit is 10 mins)
        started_time = timezone.now() - timezone.timedelta(minutes=5)
        QuizAttempt.objects.filter(pk=attempt.pk).update(started_at=started_time)
        attempt.refresh_from_db()

        self.assertFalse(is_attempt_expired(attempt))

        summary = finalise_expired_attempts()
        self.assertEqual(summary["finalised"], 0)

        attempt.refresh_from_db()
        self.assertFalse(attempt.is_submitted)
        self.assertFalse(attempt.is_completed)

    def test_grace_period_boundary(self):
        """
        Attempts within the 30-second grace window remain untouched.
        Attempts past deadline + 30 seconds are finalised.
        """
        # Attempt 1: 10 mins + 15 secs elapsed (within 30s grace)
        attempt_within_grace = QuizAttempt.objects.create(
            quiz=self.timed_quiz,
            student=self.student,
            school=self.school,
            is_submitted=False,
        )
        t1 = timezone.now() - timezone.timedelta(minutes=10, seconds=15)
        QuizAttempt.objects.filter(pk=attempt_within_grace.pk).update(started_at=t1)
        attempt_within_grace.refresh_from_db()

        # Attempt 2: 10 mins + 45 secs elapsed (past 30s grace)
        student2 = Student.objects.create(
            admission_number="ADM-002",
            full_name="Ron Weasley",
            date_of_birth="2010-03-01",
            gender="M",
            parent_contact="2222",
            school=self.school,
        )
        attempt_past_grace = QuizAttempt.objects.create(
            quiz=self.timed_quiz,
            student=student2,
            school=self.school,
            is_submitted=False,
        )
        t2 = timezone.now() - timezone.timedelta(minutes=10, seconds=45)
        QuizAttempt.objects.filter(pk=attempt_past_grace.pk).update(started_at=t2)
        attempt_past_grace.refresh_from_db()

        self.assertFalse(is_attempt_expired(attempt_within_grace, grace_seconds=30))
        self.assertTrue(is_attempt_expired(attempt_past_grace, grace_seconds=30))

        summary = finalise_expired_attempts(grace_seconds=30)
        self.assertEqual(summary["finalised"], 1)
        self.assertIn(attempt_past_grace.pk, summary["attempt_ids"])
        self.assertNotIn(attempt_within_grace.pk, summary["attempt_ids"])

        attempt_within_grace.refresh_from_db()
        self.assertFalse(attempt_within_grace.is_submitted)

        attempt_past_grace.refresh_from_db()
        self.assertTrue(attempt_past_grace.is_submitted)

    def test_running_twice_is_noop(self):
        """
        Finalising is idempotent. Running a second time touches 0 attempts.
        """
        attempt = QuizAttempt.objects.create(
            quiz=self.timed_quiz,
            student=self.student,
            school=self.school,
            is_submitted=False,
        )
        t = timezone.now() - timezone.timedelta(minutes=25)
        QuizAttempt.objects.filter(pk=attempt.pk).update(started_at=t)

        run1 = finalise_expired_attempts()
        self.assertEqual(run1["finalised"], 1)

        attempt.refresh_from_db()
        submitted_at_run1 = attempt.submitted_at

        run2 = finalise_expired_attempts()
        self.assertEqual(run2["finalised"], 0)

        attempt.refresh_from_db()
        self.assertEqual(attempt.submitted_at, submitted_at_run1)

    def test_untimed_attempts_are_untouched(self):
        """
        Untimed attempts (time_limit == 0) must never be finalised by expiration.
        """
        untimed_quiz = Quiz.objects.create(
            title="Untimed Practice Assignment",
            school=self.school,
            teacher=self.teacher,
            subject=self.subject,
            term=self.term,
            time_limit=0,
            passing_marks=5,
            total_marks=10,
            is_active=True,
        )
        attempt = QuizAttempt.objects.create(
            quiz=untimed_quiz,
            student=self.student,
            school=self.school,
            is_submitted=False,
        )
        # Started 7 days ago
        t = timezone.now() - timezone.timedelta(days=7)
        QuizAttempt.objects.filter(pk=attempt.pk).update(started_at=t)
        attempt.refresh_from_db()

        self.assertFalse(is_attempt_expired(attempt))

        summary = finalise_expired_attempts()
        self.assertEqual(summary["finalised"], 0)

        attempt.refresh_from_db()
        self.assertFalse(attempt.is_submitted)

    def test_dry_run_does_not_modify_database(self):
        """
        --dry-run flags expired attempts without submitting them.
        """
        attempt = QuizAttempt.objects.create(
            quiz=self.timed_quiz,
            student=self.student,
            school=self.school,
            is_submitted=False,
        )
        t = timezone.now() - timezone.timedelta(minutes=30)
        QuizAttempt.objects.filter(pk=attempt.pk).update(started_at=t)

        out = StringIO()
        call_command("finalise_expired_attempts", dry_run=True, stdout=out)
        output = out.getvalue()

        self.assertIn("[DRY RUN]", output)
        self.assertIn("would be finalised", output)

        attempt.refresh_from_db()
        self.assertFalse(attempt.is_submitted)

    def test_management_command_execution(self):
        """
        Executing management command successfully finalises expired attempts and prints summary.
        """
        attempt = QuizAttempt.objects.create(
            quiz=self.timed_quiz,
            student=self.student,
            school=self.school,
            is_submitted=False,
        )
        t = timezone.now() - timezone.timedelta(minutes=30)
        QuizAttempt.objects.filter(pk=attempt.pk).update(started_at=t)

        out = StringIO()
        call_command("finalise_expired_attempts", stdout=out)
        output = out.getvalue()

        self.assertIn("Finalised 1 expired attempt(s)", output)

        attempt.refresh_from_db()
        self.assertTrue(attempt.is_submitted)

    def test_management_command_heartbeat_and_cache(self):
        """
        Executing finalise_expired_attempts updates cache heartbeat and writes
        heartbeat timestamp to --heartbeat-file.
        """
        with tempfile.NamedTemporaryFile(delete=False) as tf:
            heartbeat_file = tf.name

        try:
            from django.core.cache import cache
            out = StringIO()
            call_command("finalise_expired_attempts", heartbeat_file=heartbeat_file, stdout=out)

            # Check cache
            cached_hb = cache.get("finaliser:heartbeat")
            self.assertIsNotNone(cached_hb)
            self.assertAlmostEqual(cached_hb, timezone.now().timestamp(), delta=10)

            # Check file
            with open(heartbeat_file, "r") as f:
                content = f.read().strip()
            self.assertTrue(content.isdigit())
            file_ts = float(content)
            self.assertAlmostEqual(file_ts, timezone.now().timestamp(), delta=10)
        finally:
            if os.path.exists(heartbeat_file):
                os.remove(heartbeat_file)

    def test_management_command_execution_with_debug_false_and_finaliser_env(self):
        """
        Rank 1 · N-1: The finaliser container runs with DEBUG=False and only the
        variables forwarded in docker-compose.yml (via x-app-env).
        Settings must not raise ImproperlyConfigured, and finalise_expired_attempts
        must execute successfully.
        """
        import importlib
        import quiz_system.settings
        from django.core.exceptions import ImproperlyConfigured

        finaliser_env = {
            "DJANGO_SETTINGS_MODULE": "quiz_system.settings",
            "DEBUG": "False",
            "SECRET_KEY": "test-secret-key-for-finaliser-container-must-be-long-enough",
            "ALLOWED_HOSTS": "localhost,127.0.0.1",
            "CSRF_TRUSTED_ORIGINS": "http://localhost:8000",
            "SESSION_COOKIE_SECURE": "False",
            "CSRF_COOKIE_SECURE": "False",
            "DB_HOST": "localhost",
            "DB_NAME": "quiz_system_db",
            "DB_USER": "postgres",
            "DB_PASSWORD": "password",
            "DB_PORT": "5432",
            "REDIS_URL": "redis://localhost:6379/1",
            "TRUSTED_PROXY_HEADER": "",
            "SITE_URL": "http://localhost:8000",
            "EMAIL_HOST": "localhost",
            "EMAIL_PORT": "25",
            "EMAIL_HOST_USER": "",
            "EMAIL_HOST_PASSWORD": "",
            "EMAIL_USE_TLS": "False",
            "EMAIL_USE_SSL": "False",
            "EMAIL_TIMEOUT": "10",
            "DEFAULT_FROM_EMAIL": "noreply@schoolsystem.com",
        }

        # 1. Verify that without ALLOWED_HOSTS (the pre-fix configuration), settings raise ImproperlyConfigured
        missing_hosts_env = {k: v for k, v in finaliser_env.items() if k != "ALLOWED_HOSTS"}
        missing_hosts_env["ALLOWED_HOSTS"] = ""
        try:
            with mock.patch("dotenv.load_dotenv", return_value=False):
                with mock.patch.dict(os.environ, missing_hosts_env, clear=True):
                    with self.assertRaises(ImproperlyConfigured):
                        importlib.reload(quiz_system.settings)

                # 2. With x-app-env (including ALLOWED_HOSTS), settings reload cleanly with DEBUG=False
                with mock.patch.dict(os.environ, finaliser_env, clear=True):
                    importlib.reload(quiz_system.settings)
                    self.assertEqual(quiz_system.settings.ALLOWED_HOSTS, ["localhost", "127.0.0.1"])
        finally:
            with mock.patch("dotenv.load_dotenv", return_value=False):
                importlib.reload(quiz_system.settings)

        # 3. Create expired attempt and execute call_command with DEBUG=False and finaliser env
        attempt = QuizAttempt.objects.create(
            quiz=self.timed_quiz,
            student=self.student,
            school=self.school,
            is_submitted=False,
        )
        t = timezone.now() - timezone.timedelta(minutes=30)
        QuizAttempt.objects.filter(pk=attempt.pk).update(started_at=t)

        out = StringIO()
        with override_settings(DEBUG=False, ALLOWED_HOSTS=["localhost", "127.0.0.1"]):
            with mock.patch.dict(os.environ, finaliser_env, clear=False):
                call_command("finalise_expired_attempts", stdout=out)

        output = out.getvalue()
        self.assertIn("Finalised 1 expired attempt(s)", output)

        attempt.refresh_from_db()
        self.assertTrue(attempt.is_submitted)

    def test_lazy_finalisation_in_teacher_results(self):
        """
        When teacher opens teacher_results_api_view, unsubmitted expired attempts
        are finalised lazily and included in the result list.
        """
        attempt = QuizAttempt.objects.create(
            quiz=self.timed_quiz,
            student=self.student,
            school=self.school,
            is_submitted=False,
        )
        t = timezone.now() - timezone.timedelta(minutes=25)
        QuizAttempt.objects.filter(pk=attempt.pk).update(started_at=t)

        self.client.force_login(self.teacher_user)
        response = self.client.get(
            reverse("quiz_app:api_teacher_results"),
            {"quiz_id": self.timed_quiz.pk},
        )
        self.assertEqual(response.status_code, 200)

        attempt.refresh_from_db()
        self.assertTrue(attempt.is_submitted)

        data = response.json()
        self.assertEqual(data["count"], 1)
        self.assertEqual(data["results"][0]["id"], attempt.pk)

    def test_lazy_finalisation_in_teacher_grading(self):
        """
        When teacher opens teacher_grading_api_view, unsubmitted expired attempts
        with pending essay questions are finalised and displayed for manual grading.
        """
        essay_q = Question.objects.create(
            quiz=self.timed_quiz,
            school=self.school,
            question_text="Describe Gamp's Law of Elemental Transfiguration.",
            question_type="essay",
            marks=10,
            order=3,
        )
        attempt = QuizAttempt.objects.create(
            quiz=self.timed_quiz,
            student=self.student,
            school=self.school,
            is_submitted=False,
        )
        attempt.capture_configuration()

        QuizResponse.objects.create(
            attempt=attempt,
            question=essay_q,
            school=self.school,
            text_answer="Food cannot be created out of nothing.",
            is_graded=False,
        )

        t = timezone.now() - timezone.timedelta(minutes=25)
        QuizAttempt.objects.filter(pk=attempt.pk).update(started_at=t)

        self.client.force_login(self.teacher_user)
        response = self.client.get(reverse("quiz_app:api_teacher_grading"))
        self.assertEqual(response.status_code, 200)

        attempt.refresh_from_db()
        self.assertTrue(attempt.is_submitted)

        data = response.json()
        self.assertTrue(any(item["id"] == attempt.pk for item in data.get("results", [])))

    def test_lazy_finalisation_in_teacher_results_export(self):
        """
        When teacher exports quiz results, unsubmitted expired attempts are finalised
        and included in the exported report.
        """
        attempt = QuizAttempt.objects.create(
            quiz=self.timed_quiz,
            student=self.student,
            school=self.school,
            is_submitted=False,
        )
        t = timezone.now() - timezone.timedelta(minutes=25)
        QuizAttempt.objects.filter(pk=attempt.pk).update(started_at=t)

        self.client.force_login(self.teacher_user)
        response = self.client.get(
            reverse("quiz_app:api_teacher_results_export"),
            {"quiz_id": self.timed_quiz.pk, "format": "csv"},
        )
        self.assertEqual(response.status_code, 200)

        attempt.refresh_from_db()
        self.assertTrue(attempt.is_submitted)

        content = b"".join(response.streaming_content).decode("utf-8")
        self.assertIn(self.student.admission_number, content)
