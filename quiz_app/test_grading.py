"""
Tests for pass-mark rounding (Decimal ceiling) and the recompute_passing_marks management command.

Rules verified:
- 50% of 25 -> 13 (avoiding Python banker's rounding half-to-even which gives 12)
- 70% of 10 -> 7 (avoiding floating point precision error)
- 33% of 3  -> 1
- 0% of 25  -> 0
- 100% of 25 -> 25
- Management command updates Quiz.passing_marks without modifying QuizAttempt snapshots.
"""
from decimal import Decimal
import io
from django.core.management import call_command
from django.test import TestCase, Client
from django.urls import reverse
from django.utils import timezone

from quiz_app.models import (
    SchoolInformation,
    User,
    Teacher,
    Student,
    Class,
    StudentClass,
    Subject,
    AcademicYear,
    Term,
    Quiz,
    Question,
    QuizAttempt,
    QuizResponse,
)
from quiz_app.utils.grading import passing_marks_for
from quiz_app.services.assessment_management import save_quiz


class PassingMarksCalculationTests(TestCase):
    def test_passing_marks_for_core_cases(self):
        """
        Verify the required core rounding cases:
        50% of 25 -> 13
        70% of 10 -> 7
        33% of 3  -> 1
        0%        -> 0
        100%      -> total
        """
        self.assertEqual(passing_marks_for(25, 50), 13)
        self.assertEqual(passing_marks_for(10, 70), 7)
        self.assertEqual(passing_marks_for(3, 33), 1)
        self.assertEqual(passing_marks_for(25, 0), 0)
        self.assertEqual(passing_marks_for(25, 100), 25)

    def test_passing_marks_for_float_and_decimal_inputs(self):
        self.assertEqual(passing_marks_for(25, 50.0), 13)
        self.assertEqual(passing_marks_for(10, 70.0), 7)
        self.assertEqual(passing_marks_for(Decimal("25"), Decimal("50")), 13)

    def test_passing_marks_for_edge_cases(self):
        self.assertEqual(passing_marks_for(0, 50), 0)
        self.assertEqual(passing_marks_for(-10, 50), 0)
        self.assertEqual(passing_marks_for(25, -10), 0)
        self.assertEqual(passing_marks_for(None, 50), 0)
        self.assertEqual(passing_marks_for(25, None), 0)
        # Cap at total marks if percentage exceeds 100
        self.assertEqual(passing_marks_for(25, 120), 25)


class QuizModelPassingMarksTests(TestCase):
    def setUp(self):
        self.school = SchoolInformation.objects.create(
            name="Rounding Test School",
            short_name="RTS",
            slug="rounding-test-school",
            school_code="RTS01",
        )
        self.teacher = Teacher.objects.create(
            school=self.school,
            full_name="Rounding Teacher",
            contact_number="12345",
        )
        self.teacher_user = User.objects.get(teacher_profile=self.teacher)
        self.teacher_user.set_password("password123")
        self.teacher_user.save()
        self.academic_year = AcademicYear.objects.create(
            school=self.school,
            name="2026/2027",
            start_date=timezone.now().date(),
            end_date=timezone.now().date(),
        )
        self.term = Term.objects.create(
            school=self.school,
            academic_year=self.academic_year,
            term_number=1,
            start_date=timezone.now().date(),
            end_date=timezone.now().date(),
        )
        self.subject = Subject.objects.create(
            school=self.school,
            subject_name="Mathematics",
            subject_code="MATH101",
        )
        self.quiz = Quiz.objects.create(
            school=self.school,
            teacher=self.teacher,
            subject=self.subject,
            academic_year=self.academic_year,
            term=self.term,
            title="Rounding 25 Marks Quiz",
            pass_percentage=50.0,
            status="published",
        )

    def test_calculate_total_marks_uses_ceiling_passing_marks(self):
        """
        Quiz with 25 total marks and 50% pass percentage must have passing_marks = 13,
        not 12 (banker's rounding).
        """
        Question.objects.create(
            quiz=self.quiz,
            school=self.school,
            question_text="Q1",
            question_type="short_answer",
            marks=25,
            order=1,
        )
        total = self.quiz.calculate_total_marks()
        self.assertEqual(total, 25)
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.total_marks, 25)
        self.assertEqual(self.quiz.passing_marks, 13)

    def test_save_quiz_service_uses_ceiling_passing_marks(self):
        """
        save_quiz service helper sets passing_marks = 13 for 50% of 25.
        """
        self.quiz.total_marks = 25
        self.quiz.save(update_fields=["total_marks"])

        updated_quiz = save_quiz(
            user=self.teacher_user,
            school=self.school,
            data={
                "title": "Updated Rounding Quiz",
                "subject": self.subject.id,
                "academic_year": self.academic_year.id,
                "term": self.term.id,
                "pass_percentage": 50,
            },
            quiz=self.quiz,
        )
        updated_quiz.save()
        self.assertEqual(updated_quiz.passing_marks, 13)


class RecomputePassingMarksCommandTests(TestCase):
    def setUp(self):
        self.school = SchoolInformation.objects.create(
            name="Command Test School",
            short_name="CTS",
            slug="command-test-school",
            school_code="CTS01",
        )
        self.teacher = Teacher.objects.create(
            school=self.school,
            full_name="Cmd Teacher",
            contact_number="12345",
        )
        self.teacher_user = User.objects.get(teacher_profile=self.teacher)
        self.teacher_user.set_password("password123")
        self.teacher_user.save()

        self.academic_year = AcademicYear.objects.create(
            school=self.school,
            name="2026/2027",
            start_date=timezone.now().date(),
            end_date=timezone.now().date(),
        )
        self.term = Term.objects.create(
            school=self.school,
            academic_year=self.academic_year,
            term_number=1,
            start_date=timezone.now().date(),
            end_date=timezone.now().date(),
        )
        self.subject = Subject.objects.create(
            school=self.school,
            subject_name="Science",
            subject_code="SCI101",
        )
        self.student = Student.objects.create(
            school=self.school,
            full_name="Cmd Student",
            admission_number="CMD001",
            date_of_birth=timezone.now().date(),
            gender="M",
            parent_contact="12345",
            admission_date=timezone.now().date(),
        )
        self.student_user = User.objects.get(student_profile=self.student)
        self.student_user.set_password("password123")
        self.student_user.save()
        # Create quiz with 25 total marks, 50% pass percentage, but old passing_marks = 12
        self.quiz = Quiz.objects.create(
            school=self.school,
            teacher=self.teacher,
            subject=self.subject,
            academic_year=self.academic_year,
            term=self.term,
            title="Quiz Needing Recomputation",
            total_marks=25,
            pass_percentage=50.0,
            passing_marks=12,  # Old banker's rounded value
            status="published",
        )
        # Create an attempt with a snapshot containing the old passing_marks
        self.attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school,
            attempt_number=1,
            score=12,
            configuration_snapshot={
                "quiz": {
                    "id": self.quiz.id,
                    "total_marks": 25,
                    "passing_marks": 12,
                    "pass_percentage": 50.0,
                }
            },
        )

    def test_recompute_passing_marks_dry_run_by_default(self):
        """
        By default, recompute_passing_marks does not modify the database.
        """
        out = io.StringIO()
        call_command("recompute_passing_marks", stdout=out)
        output = out.getvalue()

        self.assertIn("[DRY RUN]", output)
        self.assertIn("12 -> 13", output)

        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.passing_marks, 12)  # Untouched

        self.attempt.refresh_from_db()
        self.assertEqual(
            self.attempt.configuration_snapshot["quiz"]["passing_marks"], 12
        )

    def test_recompute_passing_marks_apply_writes_changes_and_preserves_snapshots(self):
        """
        When --apply is passed, Quiz.passing_marks is updated to 13,
        while QuizAttempt snapshots remain completely untouched.
        """
        out = io.StringIO()
        call_command("recompute_passing_marks", apply=True, stdout=out)
        output = out.getvalue()

        self.assertIn("Successfully updated", output)

        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.passing_marks, 13)

        # Confirm attempt configuration snapshot was NEVER modified
        self.attempt.refresh_from_db()
        self.assertEqual(
            self.attempt.configuration_snapshot["quiz"]["passing_marks"], 12
        )


class TeacherResultsPassedSnapshotTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.school = SchoolInformation.objects.create(
            name="Teacher Results School",
            short_name="TRS",
            slug="teacher-results-school",
            school_code="TRS01",
        )
        self.academic_year = AcademicYear.objects.create(
            school=self.school,
            name="2026/2027",
            start_date=timezone.now().date(),
            end_date=timezone.now().date(),
        )
        self.term = Term.objects.create(
            school=self.school,
            academic_year=self.academic_year,
            term_number=1,
            start_date=timezone.now().date(),
            end_date=timezone.now().date(),
        )
        self.subject = Subject.objects.create(
            school=self.school,
            subject_name="Physics",
            subject_code="PHYS101",
        )
        self.teacher = Teacher.objects.create(
            school=self.school,
            full_name="Results Teacher",
            contact_number="12345",
        )
        self.teacher_user = User.objects.get(teacher_profile=self.teacher)
        self.teacher_user.set_password("password123")
        self.teacher_user.save()

        self.student = Student.objects.create(
            school=self.school,
            full_name="Results Student",
            admission_number="RES001",
            date_of_birth=timezone.now().date(),
            gender="M",
            parent_contact="12345",
            admission_date=timezone.now().date(),
        )
        self.student_user = User.objects.get(student_profile=self.student)
        self.student_user.set_password("password123")
        self.student_user.save()
        self.class_a = Class.objects.create(
            school=self.school,
            name="Class 1A",
            academic_year=self.academic_year,
        )
        StudentClass.objects.create(
            student=self.student,
            assigned_class=self.class_a,
            school=self.school,
        )
        # Quiz was later updated to passing_marks = 13 (ceiling)
        self.quiz = Quiz.objects.create(
            school=self.school,
            teacher=self.teacher,
            subject=self.subject,
            academic_year=self.academic_year,
            term=self.term,
            title="Results Physics Quiz",
            total_marks=25,
            pass_percentage=50.0,
            passing_marks=13,
            status="published",
        )
        self.quiz.classes.add(self.class_a)

        # Student took quiz when passing_marks was 12, scored 12
        self.attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school,
            attempt_number=1,
            score=12,
            is_submitted=True,
            is_completed=True,
            submitted_at=timezone.now(),
            configuration_snapshot={
                "quiz": {
                    "id": self.quiz.id,
                    "total_marks": 25,
                    "passing_marks": 12,
                    "pass_percentage": 50.0,
                }
            },
        )

    def test_teacher_results_list_uses_snapshot_is_passed(self):
        """
        The teacher results list must use attempt.is_passed() (snapshot-based),
        so an attempt with score 12 against a snapshot passing_marks of 12 is passed,
        even though live quiz passing_marks is now 13.
        """
        self.client.force_login(self.teacher_user)
        url = reverse("quiz_app:api_teacher_results")
        response = self.client.get(url, {"quiz": self.quiz.id})
        self.assertEqual(response.status_code, 200)

        data = response.json()
        self.assertGreaterEqual(len(data["results"]), 1)
        attempt_result = next(
            (r for r in data["results"] if r["id"] == self.attempt.id), None
        )
        self.assertIsNotNone(attempt_result)
        self.assertTrue(attempt_result["is_passed"])

    def test_results_pagination_300_attempts_and_capped_page_size(self):
        now = timezone.now()
        more_attempts = [
            QuizAttempt(
                attempt_id=f"RATT{i:05d}",
                quiz=self.quiz,
                student=self.student,
                school=self.school,
                attempt_number=i + 2,
                score=15,
                percentage=60.0,
                is_submitted=True,
                is_completed=True,
                is_graded=True,
                submitted_at=now - timezone.timedelta(minutes=i + 1),
                academic_year=self.academic_year,
                term=self.term,
            )
            for i in range(299)
        ]
        QuizAttempt.objects.bulk_create(more_attempts)

        self.client.force_login(self.teacher_user)
        url = reverse("quiz_app:api_teacher_results")

        # 1. Page 1 with page_size=50
        resp = self.client.get(url, {"quiz": self.quiz.id, "attempt": "all", "page": "1", "page_size": "50"})
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["count"], 300)
        self.assertEqual(data["page"], 1)
        self.assertEqual(data["page_size"], 50)
        self.assertEqual(data["total_pages"], 6)
        self.assertEqual(len(data["results"]), 50)
        self.assertEqual(data["results"][0]["class_name"], "Class 1A")

        # 2. Page 2 with page_size=100
        resp = self.client.get(url, {"quiz": self.quiz.id, "attempt": "all", "page": "2", "page_size": "100"})
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["count"], 300)
        self.assertEqual(data["page"], 2)
        self.assertEqual(data["page_size"], 100)
        self.assertEqual(data["total_pages"], 3)
        self.assertEqual(len(data["results"]), 100)

        # 3. page_size is capped at 100
        resp = self.client.get(url, {"quiz": self.quiz.id, "attempt": "all", "page": "1", "page_size": "500"})
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["count"], 300)
        self.assertEqual(data["page_size"], 100)
        self.assertEqual(len(data["results"]), 100)

    def test_grading_queue_pagination_300_attempts_and_capped_page_size(self):
        essay = Question.objects.create(
            quiz=self.quiz,
            school=self.school,
            question_text="Essay question",
            question_type="essay",
            marks=10,
        )
        now = timezone.now()
        ungraded_attempts = [
            QuizAttempt(
                attempt_id=f"GATT{i:05d}",
                quiz=self.quiz,
                student=self.student,
                school=self.school,
                attempt_number=i + 1000,
                score=0,
                percentage=0,
                is_submitted=True,
                is_completed=True,
                is_graded=False,
                needs_grading=True,
                submitted_at=now - timezone.timedelta(minutes=i + 1),
                academic_year=self.academic_year,
                term=self.term,
            )
            for i in range(300)
        ]
        created_attempts = QuizAttempt.objects.bulk_create(ungraded_attempts)
        QuizResponse.objects.bulk_create([
            QuizResponse(
                response_id=f"GRES{i:05d}",
                attempt=att,
                question=essay,
                school=self.school,
                text_answer="Essay answer",
                is_graded=False,
            )
            for i, att in enumerate(created_attempts)
        ])

        self.client.force_login(self.teacher_user)
        url = reverse("quiz_app:api_teacher_grading")

        # 1. Page 1 with page_size=50
        resp = self.client.get(url, {"page": "1", "page_size": "50"})
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["count"], 300)
        self.assertEqual(data["page"], 1)
        self.assertEqual(data["page_size"], 50)
        self.assertEqual(data["total_pages"], 6)
        self.assertEqual(len(data["results"]), 50)
        self.assertEqual(data["results"][0]["class_name"], "Class 1A")
        self.assertEqual(data["results"][0]["ungraded_responses_count"], 1)

        # 2. Page 2 with page_size=100
        resp = self.client.get(url, {"page": "2", "page_size": "100"})
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["count"], 300)
        self.assertEqual(data["page"], 2)
        self.assertEqual(data["page_size"], 100)
        self.assertEqual(data["total_pages"], 3)
        self.assertEqual(len(data["results"]), 100)

        # 3. page_size is capped at 100
        resp = self.client.get(url, {"page": "1", "page_size": "500"})
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["count"], 300)
        self.assertEqual(data["page_size"], 100)
        self.assertEqual(len(data["results"]), 100)
