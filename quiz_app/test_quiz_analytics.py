import datetime
import time
from unittest import mock
from decimal import Decimal
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, Client
from django.test.utils import CaptureQueriesContext
from django.db import connection
from django.urls import reverse
from django.utils import timezone

from quiz_app.models import (
    SchoolInformation,
    AcademicYear,
    Term,
    Class,
    Subject,
    Teacher,
    Student,
    User,
    Quiz,
    Question,
    AnswerChoice,
    QuizAttempt,
    QuizResponse,
    QuizAnalytics,
    schedule_quiz_analytics_refresh,
)
from quiz_app.services.assessment_management import regrade_question, grade_response


class QuizAnalyticsTests(TestCase):
    def setUp(self):
        cache.clear()
        self.school = SchoolInformation.objects.create(
            name="Analytics Academy",
            short_name="AA",
            slug="analytics-academy",
            school_code="AA001",
            address="100 Test St",
            phone_number="1234567890",
        )
        self.academic_year = AcademicYear.objects.create(
            name="2026/2027",
            start_date=datetime.date(2026, 1, 1),
            end_date=datetime.date(2026, 12, 31),
            school=self.school,
            is_current=True,
        )
        self.term = Term.objects.create(
            academic_year=self.academic_year,
            term_number=1,
            start_date=datetime.date(2026, 1, 1),
            end_date=datetime.date(2026, 4, 30),
            school=self.school,
            is_current=True,
        )
        self.school.current_academic_year = self.academic_year
        self.school.current_term = self.term
        self.school.save()

        self.subject = Subject.objects.create(
            subject_name="Physics",
            subject_code="PHYS101",
            school=self.school,
        )
        self.teacher = Teacher.objects.create(
            full_name="Dr. Analytics",
            contact_number="9876543210",
            school=self.school,
        )
        self.user_teacher = User.objects.get(teacher_profile=self.teacher)

        self.quiz = Quiz.objects.create(
            title="Analytics Quiz",
            school=self.school,
            teacher=self.teacher,
            subject=self.subject,
            total_marks=10,
            passing_marks=6,
            academic_year=self.academic_year,
            term=self.term,
        )
        self.question = Question.objects.create(
            quiz=self.quiz,
            question_text="Q1 Text",
            question_type="multiple_choice",
            marks=10,
            school=self.school,
            config={"allow_multiple": False},
        )
        self.choice_correct = AnswerChoice.objects.create(
            question=self.question,
            choice_text="Correct Option",
            is_correct=True,
            school=self.school,
        )
        self.choice_incorrect = AnswerChoice.objects.create(
            question=self.question,
            choice_text="Wrong Option",
            is_correct=False,
            school=self.school,
        )
        self.quiz.calculate_total_marks()

        # Superuser for admin page testing
        self.admin_user = get_user_model().objects.create_superuser(
            username="admin_analytics",
            email="admin@analytics.com",
            password="adminpassword123",
            school=self.school,
            role="superadmin",
        )

    def test_submit_issues_no_quiz_analytics_queries(self):
        """A submit must issue zero queries against QuizAnalytics."""
        student = Student.objects.create(
            full_name="Alice Student",
            admission_number="STU-001",
            gender="F",
            school=self.school,
        )
        attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=student,
            school=self.school,
            attempt_number=1,
        )
        attempt.capture_configuration()
        QuizResponse.objects.create(
            attempt=attempt,
            question=self.question,
            selected_choice=self.choice_correct,
            school=self.school,
        )

        with CaptureQueriesContext(connection) as ctx:
            attempt.submit()

        analytics_queries = [
            q["sql"]
            for q in ctx.captured_queries
            if "quizanalytics" in q["sql"].lower() or "quiz_analytics" in q["sql"].lower()
        ]
        self.assertEqual(
            len(analytics_queries),
            0,
            f"Expected 0 QuizAnalytics queries during submit, got: {analytics_queries}",
        )

    def test_twenty_submits_cause_at_most_one_refresh(self):
        """20 submits for a quiz cause at most one analytics recalculation via cache lock."""
        students = [
            Student(
                full_name=f"Student {i}",
                admission_number=f"S{i:05d}",
                gender="M",
                school=self.school,
            )
            for i in range(1, 21)
        ]
        Student.objects.bulk_create(students)
        all_students = list(Student.objects.filter(school=self.school, admission_number__startswith="S00"))

        attempts = []
        for i, student in enumerate(all_students):
            att = QuizAttempt(
                quiz=self.quiz,
                student=student,
                school=self.school,
                attempt_id=f"AT{i+1:05d}",
                attempt_number=1,
                configuration_snapshot={"quiz": {"passing_marks": 6, "total_marks": 10}, "questions": {}},
            )
            attempts.append(att)
        QuizAttempt.objects.bulk_create(attempts)
        all_attempts = list(QuizAttempt.objects.filter(quiz=self.quiz, attempt_id__startswith="AT00"))

        responses = [
            QuizResponse(
                response_id=f"RS{i+1:05d}",
                attempt=att,
                question=self.question,
                selected_choice=self.choice_correct if i % 2 == 0 else self.choice_incorrect,
                school=self.school,
            )
            for i, att in enumerate(all_attempts)
        ]
        QuizResponse.objects.bulk_create(responses)

        cache.clear()
        with mock.patch.object(QuizAnalytics, "calculate_analytics", autospec=True) as mock_calc:
            for att in all_attempts:
                with self.captureOnCommitCallbacks(execute=True):
                    att.submit()

        self.assertEqual(
            mock_calc.call_count,
            1,
            f"Expected at most 1 calculate_analytics call from 20 submits, but got {mock_calc.call_count}",
        )

    def test_regrade_of_100_attempts_triggers_one_refresh(self):
        """Regrade of 100 attempts triggers exactly one analytics refresh."""
        students = [
            Student(
                full_name=f"Regrade Student {i}",
                admission_number=f"R{i:05d}",
                gender="F",
                school=self.school,
            )
            for i in range(1, 101)
        ]
        Student.objects.bulk_create(students)
        all_students = list(Student.objects.filter(school=self.school, admission_number__startswith="R00"))

        attempts = []
        for i, s in enumerate(all_students):
            att = QuizAttempt(
                quiz=self.quiz,
                student=s,
                school=self.school,
                attempt_id=f"RG{i+1:05d}",
                attempt_number=1,
                is_submitted=True,
                is_completed=True,
                configuration_snapshot={"quiz": {"passing_marks": 6, "total_marks": 10}, "questions": {}},
            )
            attempts.append(att)
        QuizAttempt.objects.bulk_create(attempts)
        all_attempts = list(QuizAttempt.objects.filter(quiz=self.quiz, attempt_id__startswith="RG00"))

        responses = [
            QuizResponse(
                response_id=f"RP{i+1:05d}",
                attempt=att,
                question=self.question,
                selected_choice=self.choice_correct if i % 2 == 0 else self.choice_incorrect,
                school=self.school,
                marks_awarded=10 if i % 2 == 0 else 0,
                is_correct=(i % 2 == 0),
            )
            for i, att in enumerate(all_attempts)
        ]
        QuizResponse.objects.bulk_create(responses)

        key_payload = {
            "choices": [
                {"id": self.choice_correct.pk, "text": "Correct Option", "is_correct": False},
                {"id": self.choice_incorrect.pk, "text": "Wrong Option", "is_correct": True},
            ],
            "config": {"allow_multiple": False},
        }

        cache.clear()
        with mock.patch.object(QuizAnalytics, "calculate_analytics", autospec=True) as mock_calc:
            with self.captureOnCommitCallbacks(execute=True):
                regrade_question(self.quiz, self.question.pk, self.user_teacher, key_payload)

        self.assertEqual(
            mock_calc.call_count,
            1,
            f"Expected exactly 1 analytics refresh from regrade of 100 attempts, but got {mock_calc.call_count}",
        )

    def test_analytics_page_shows_correct_numbers_and_snapshot_passing_marks(self):
        """The analytics page displays accurate metrics and uses snapshot passing marks for pass rate."""
        # Student 1: score = 8 (pass: 8 >= quiz passing marks 6)
        s1 = Student.objects.create(full_name="S1", admission_number="NUM-001", gender="M", school=self.school)
        a1 = QuizAttempt.objects.create(quiz=self.quiz, student=s1, school=self.school, attempt_number=1, is_submitted=True, is_completed=True, score=8.0, percentage=80.0, time_taken=timezone.timedelta(seconds=120))
        a1.capture_configuration()

        # Student 2: score = 4 (fail: 4 < quiz passing marks 6)
        s2 = Student.objects.create(full_name="S2", admission_number="NUM-002", gender="F", school=self.school)
        a2 = QuizAttempt.objects.create(quiz=self.quiz, student=s2, school=self.school, attempt_number=1, is_submitted=True, is_completed=True, score=4.0, percentage=40.0, time_taken=timezone.timedelta(seconds=180))
        a2.capture_configuration()

        # Student 3: score = 5. Quiz passing marks is currently 6, but snapshot was taken when passing marks was 5.
        # With snapshot passing marks = 5, Student 3 passes!
        s3 = Student.objects.create(full_name="S3", admission_number="NUM-003", gender="M", school=self.school)
        a3 = QuizAttempt.objects.create(quiz=self.quiz, student=s3, school=self.school, attempt_number=1, is_submitted=True, is_completed=True, score=5.0, percentage=50.0, time_taken=timezone.timedelta(seconds=150))
        a3.capture_configuration()
        config = a3.configuration_snapshot
        config["quiz"]["passing_marks"] = 5
        a3.configuration_snapshot = config
        a3.save(update_fields=["configuration_snapshot"])

        # Student 4: in-progress (not completed)
        s4 = Student.objects.create(full_name="S4", admission_number="NUM-004", gender="F", school=self.school)
        a4 = QuizAttempt.objects.create(quiz=self.quiz, student=s4, school=self.school, attempt_number=1, is_submitted=False, is_completed=False)
        a4.capture_configuration()

        analytics, _ = QuizAnalytics.objects.get_or_create(quiz=self.quiz, defaults={"school": self.school})
        analytics.calculate_analytics()

        # Assert participation metrics
        self.assertEqual(analytics.total_attempts, 4)
        self.assertEqual(analytics.completed_attempts, 3)
        self.assertEqual(analytics.unique_students, 4)

        # Assert score metrics
        # Scores: [4.0, 5.0, 8.0]. Average: (4 + 5 + 8)/3 = 5.67
        self.assertEqual(analytics.average_score, 5.67)
        self.assertEqual(analytics.highest_score, 8.0)
        self.assertEqual(analytics.lowest_score, 4.0)
        self.assertEqual(analytics.median_score, 5.0)

        # Pass rate: 2 out of 3 passed (Student 1 with score 8 >= 6, and Student 3 with score 5 >= snapshot passing marks 5)
        # Pass rate should be 2/3 * 100 = 66.67%
        self.assertEqual(analytics.pass_rate, 66.67)

        # Test refresh_if_stale
        # Immediately after calculate_analytics, it is fresh (age < 300s):
        refreshed = analytics.refresh_if_stale(max_age_seconds=300)
        self.assertFalse(refreshed)

        # Set last_calculated to 400 seconds ago (stale) via update() to bypass auto_now:
        QuizAnalytics.objects.filter(pk=analytics.pk).update(
            last_calculated=timezone.now() - datetime.timedelta(seconds=400)
        )
        analytics.refresh_from_db()
        refreshed = analytics.refresh_if_stale(max_age_seconds=300)
        self.assertTrue(refreshed)

        # Verify Django Admin page for QuizAnalytics displays numbers
        client = Client()
        client.force_login(self.admin_user)
        admin_url = reverse("admin:quiz_app_quizanalytics_change", args=[analytics.pk])
        response = client.get(admin_url)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "5.67")
        self.assertContains(response, "66.67")
