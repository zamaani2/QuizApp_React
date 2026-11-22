import datetime
import json
import math
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password, identify_hasher
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.test import TestCase, Client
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
    StudentClass,
    TeacherSubjectAssignment,
    User,
    Quiz,
    Question,
    AnswerChoice,
    QuizAttempt,
    QuizResponse,
    is_password_hashed,
)
from quiz_app.rate_limiting import (
    QUIZ_PASSWORD_LIMIT,
    clear_quiz_password_failures,
    is_quiz_password_rate_limited,
    record_quiz_password_failure,
)
from quiz_app.services.assessment_management import (
    _apply_grade,
    _float,
    grade_response,
    save_question,
    save_quiz,
)


class FloatNaNValidationTests(TestCase):
    def setUp(self):
        cache.clear()
        self.school = SchoolInformation.objects.create(
            name="NaN Test Academy",
            short_name="NTA",
            slug="nta",
            school_code="NTA01",
            address="123 Test St",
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
            is_current=True,
            school=self.school,
        )
        self.school.current_academic_year = self.academic_year
        self.school.current_term = self.term
        self.school.save()

        self.subject = Subject.objects.create(
            subject_name="Mathematics",
            subject_code="MATH101",
            school=self.school,
        )
        self.teacher = Teacher.objects.create(
            full_name="Prof Math",
            contact_number="1234567890",
            school=self.school,
        )
        self.teacher_user = User.objects.get(teacher_profile=self.teacher)
        self.quiz = Quiz.objects.create(
            title="Math Quiz",
            subject=self.subject,
            teacher=self.teacher,
            academic_year=self.academic_year,
            term=self.term,
            school=self.school,
            total_marks=10,
            passing_marks=5,
        )

    def test_float_helper_rejects_nan_and_inf(self):
        non_finite_values = [
            float("nan"),
            float("inf"),
            float("-inf"),
            "nan",
            "NaN",
            "inf",
            "-inf",
            "Infinity",
            "-Infinity",
        ]
        for val in non_finite_values:
            with self.subTest(val=val):
                with self.assertRaises(ValidationError) as ctx:
                    _float(val, "marks_awarded")
                self.assertIn("marks_awarded", ctx.exception.message_dict)
                self.assertIn("Enter a valid finite number.", ctx.exception.message_dict["marks_awarded"])

    def test_float_helper_accepts_valid_numbers(self):
        self.assertEqual(_float(0, "val"), 0.0)
        self.assertEqual(_float(5.5, "val"), 5.5)
        self.assertEqual(_float("3.25", "val"), 3.25)
        self.assertEqual(_float("", "val", default=1.0), 1.0)
        self.assertEqual(_float(None, "val", default=2.0), 2.0)

    def test_save_question_rejects_nan_negative_marks(self):
        data = {
            "question_text": "What is 2+2?",
            "question_type": "short_answer",
            "marks": 5,
            "negative_marks": "nan",
            "correct_answer_text": "4",
        }
        with self.assertRaises(ValidationError) as ctx:
            save_question(self.quiz, self.school, data)
        self.assertIn("negative_marks", ctx.exception.message_dict)

    def test_question_clean_rejects_nan_negative_marks(self):
        question = Question(
            quiz=self.quiz,
            school=self.school,
            question_text="What is 3+3?",
            question_type="short_answer",
            marks=5,
            negative_marks=float("nan"),
            correct_answer_text="6",
        )
        with self.assertRaises(ValidationError) as ctx:
            question.clean()
        self.assertIn("negative_marks", ctx.exception.message_dict)

    def test_apply_grade_rejects_nan_marks_awarded(self):
        student = Student.objects.create(
            full_name="Bob Student",
            admission_number="S9901",
            gender="M",
            school=self.school,
        )
        question = Question.objects.create(
            quiz=self.quiz,
            school=self.school,
            question_text="Describe photosynthesis",
            question_type="essay",
            marks=10,
        )
        attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=student,
            school=self.school,
            configuration_snapshot={"passing_marks": 5, "questions": {str(question.pk): {"marks": 10, "question_type": "essay"}}},
        )
        response = QuizResponse.objects.create(
            attempt=attempt,
            question=question,
            school=self.school,
            text_answer="Plants make food using sunlight",
        )
        with self.assertRaises(ValidationError) as ctx:
            _apply_grade(response, self.teacher_user, float("nan"), "Grading notes")
        self.assertIn("marks_awarded", ctx.exception.message_dict)

        with self.assertRaises(ValidationError) as ctx:
            grade_response(self.teacher_user, self.school, response.pk, float("inf"))
        self.assertIn("marks_awarded", ctx.exception.message_dict)


class QuizPasswordHashingTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = Client()
        self.school = SchoolInformation.objects.create(
            name="Password Academy",
            short_name="PA",
            slug="pa",
            school_code="PA01",
            address="123 Test St",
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
            is_current=True,
            school=self.school,
        )
        self.school.current_academic_year = self.academic_year
        self.school.current_term = self.term
        self.school.save()

        self.subject = Subject.objects.create(
            subject_name="Biology",
            subject_code="BIO101",
            school=self.school,
        )
        self.clazz = Class.objects.create(
            name="Bio Class 1",
            school=self.school,
            academic_year=self.academic_year,
        )
        self.teacher = Teacher.objects.create(
            full_name="Prof Bio",
            contact_number="1234567890",
            school=self.school,
        )
        self.teacher_user = User.objects.get(teacher_profile=self.teacher)
        TeacherSubjectAssignment.objects.create(
            teacher=self.teacher,
            subject=self.subject,
            class_assigned=self.clazz,
            academic_year=self.academic_year,
            school=self.school,
            is_active=True,
        )

    def test_quiz_password_stored_hashed_on_save(self):
        quiz = Quiz(
            title="Secure Biology Quiz",
            subject=self.subject,
            teacher=self.teacher,
            academic_year=self.academic_year,
            term=self.term,
            school=self.school,
            total_marks=20,
            passing_marks=10,
            require_password=True,
            quiz_password="SuperSecretPassword!",
        )
        quiz.save()
        self.assertTrue(is_password_hashed(quiz.quiz_password))
        self.assertNotEqual(quiz.quiz_password, "SuperSecretPassword!")
        self.assertTrue(quiz.verify_password("SuperSecretPassword!"))
        self.assertFalse(quiz.verify_password("WrongPassword"))

    def test_legacy_plaintext_password_backward_compatibility_and_migration(self):
        quiz = Quiz.objects.create(
            title="Legacy Password Quiz",
            subject=self.subject,
            teacher=self.teacher,
            academic_year=self.academic_year,
            term=self.term,
            school=self.school,
            total_marks=20,
            passing_marks=10,
            require_password=True,
            quiz_password="initial_hashed_pwd",
        )
        # Simulate legacy quiz with plaintext password in DB
        Quiz.objects.filter(pk=quiz.pk).update(quiz_password="plain_legacy_pass")
        quiz.refresh_from_db()

        self.assertFalse(is_password_hashed(quiz.quiz_password))
        self.assertEqual(quiz.quiz_password, "plain_legacy_pass")
        # Legacy verify_password should still succeed with plaintext
        self.assertTrue(quiz.verify_password("plain_legacy_pass"))
        self.assertFalse(quiz.verify_password("wrong_guess"))

        # When quiz is saved again, it should migrate to hashed
        quiz.save()
        quiz.refresh_from_db()
        self.assertTrue(is_password_hashed(quiz.quiz_password))
        self.assertNotEqual(quiz.quiz_password, "plain_legacy_pass")
        # Should still verify successfully with check_password
        self.assertTrue(quiz.verify_password("plain_legacy_pass"))
        self.assertFalse(quiz.verify_password("wrong_guess"))

    def test_teacher_quiz_detail_api_returns_password_set_only(self):
        quiz = Quiz.objects.create(
            title="Password Detail Quiz",
            subject=self.subject,
            teacher=self.teacher,
            academic_year=self.academic_year,
            term=self.term,
            school=self.school,
            total_marks=10,
            passing_marks=5,
            require_password=True,
            quiz_password="HashedSecret123",
        )
        self.client.force_login(self.teacher_user)
        session = self.client.session
        session["current_school_id"] = self.school.pk
        session.save()

        response = self.client.get(f"/api/v1/teacher/quizzes/{quiz.pk}/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("password_set", data)
        self.assertTrue(data["password_set"])
        self.assertNotIn("quiz_password", data)

    def test_save_quiz_password_lifecycle(self):
        # 1. Create quiz requiring password
        payload = {
            "title": "Quiz With Password",
            "subject_id": self.subject.pk,
            "require_password": True,
            "quiz_password": "InitialPassword123",
            "time_limit": 10,
            "passing_marks": 0,
        }
        quiz = save_quiz(self.teacher_user, self.school, payload)
        self.assertTrue(quiz.require_password)
        self.assertTrue(is_password_hashed(quiz.quiz_password))
        self.assertTrue(quiz.verify_password("InitialPassword123"))
        initial_hash = quiz.quiz_password

        # 2. Update quiz without changing password (quiz_password empty/omitted)
        payload_update = {
            "title": "Quiz With Password Updated Title",
            "subject_id": self.subject.pk,
            "require_password": True,
            "quiz_password": "",
            "time_limit": 15,
        }
        quiz = save_quiz(self.teacher_user, self.school, payload_update, quiz=quiz)
        self.assertEqual(quiz.title, "Quiz With Password Updated Title")
        self.assertEqual(quiz.quiz_password, initial_hash)
        self.assertTrue(quiz.verify_password("InitialPassword123"))

        # 3. Change password
        payload_change = {
            "title": "Quiz With Password Updated Title",
            "subject_id": self.subject.pk,
            "require_password": True,
            "quiz_password": "NewSecretPassword456",
        }
        quiz = save_quiz(self.teacher_user, self.school, payload_change, quiz=quiz)
        self.assertNotEqual(quiz.quiz_password, initial_hash)
        self.assertTrue(quiz.verify_password("NewSecretPassword456"))
        self.assertFalse(quiz.verify_password("InitialPassword123"))

        # 4. Disable password requirement
        payload_disable = {
            "title": "Quiz With Password Updated Title",
            "subject_id": self.subject.pk,
            "require_password": False,
        }
        quiz = save_quiz(self.teacher_user, self.school, payload_disable, quiz=quiz)
        self.assertFalse(quiz.require_password)
        self.assertIsNone(quiz.quiz_password)


class QuizPasswordRateLimitingTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = Client()
        self.school = SchoolInformation.objects.create(
            name="Rate Limit Academy",
            short_name="RLA",
            slug="rla",
            school_code="RLA01",
            address="123 Test St",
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
            is_current=True,
            school=self.school,
        )
        self.school.current_academic_year = self.academic_year
        self.school.current_term = self.term
        self.school.save()

        self.subject = Subject.objects.create(
            subject_name="Physics",
            subject_code="PHY101",
            school=self.school,
        )
        self.teacher = Teacher.objects.create(
            full_name="Prof Physics",
            contact_number="1234567890",
            school=self.school,
        )
        self.teacher_user = User.objects.get(teacher_profile=self.teacher)

        self.quiz = Quiz.objects.create(
            title="Protected Physics Quiz",
            subject=self.subject,
            teacher=self.teacher,
            academic_year=self.academic_year,
            term=self.term,
            school=self.school,
            status="published",
            is_active=True,
            total_marks=10,
            passing_marks=5,
            require_password=True,
            quiz_password="RightPassword123",
        )
        self.student1 = Student.objects.create(
            full_name="Student One",
            admission_number="S8801",
            gender="M",
            school=self.school,
        )
        self.student_user1 = User.objects.get(student_profile=self.student1)

        self.student2 = Student.objects.create(
            full_name="Student Two",
            admission_number="S8802",
            gender="F",
            school=self.school,
        )
        self.student_user2 = User.objects.get(student_profile=self.student2)

        self.clazz = Class.objects.create(
            name="Physics 101",
            school=self.school,
            academic_year=self.academic_year,
        )
        StudentClass.objects.create(
            student=self.student1,
            assigned_class=self.clazz,
            school=self.school,
            is_active=True,
        )
        StudentClass.objects.create(
            student=self.student2,
            assigned_class=self.clazz,
            school=self.school,
            is_active=True,
        )
        self.quiz.classes.add(self.clazz)

    def test_wrong_quiz_password_rate_limits_after_5_failures(self):
        self.client.force_login(self.student_user1)
        session = self.client.session
        session["current_school_id"] = self.school.pk
        session.save()

        url = f"/api/v1/student/quizzes/{self.quiz.pk}/start/"

        # 4 wrong password attempts return 400
        for i in range(4):
            response = self.client.post(
                url,
                data=json.dumps({"password": f"wrong_{i}"}),
                content_type="application/json",
            )
            self.assertEqual(response.status_code, 400, f"Attempt {i+1} should return 400")
            self.assertEqual(response.json().get("code"), "INVALID_PASSWORD")

        # 5th wrong attempt triggers rate limit 429
        response5 = self.client.post(
            url,
            data=json.dumps({"password": "wrong_5"}),
            content_type="application/json",
        )
        self.assertEqual(response5.status_code, 429)
        self.assertEqual(response5.json().get("code"), "TOO_MANY_REQUESTS")
        self.assertIn("Too many incorrect password attempts", response5.json().get("message", ""))

        # 6th attempt (even with right password) is immediately rejected with 429
        response6 = self.client.post(
            url,
            data=json.dumps({"password": "RightPassword123"}),
            content_type="application/json",
        )
        self.assertEqual(response6.status_code, 429)
        self.assertEqual(response6.json().get("code"), "TOO_MANY_REQUESTS")

        # Student 2 is NOT rate limited
        self.client.force_login(self.student_user2)
        session = self.client.session
        session["current_school_id"] = self.school.pk
        session.save()

        response_student2 = self.client.post(
            url,
            data=json.dumps({"password": "RightPassword123"}),
            content_type="application/json",
        )
        self.assertEqual(response_student2.status_code, 200)
        self.assertTrue(response_student2.json().get("success"))

    def test_successful_password_clears_failure_counter(self):
        self.client.force_login(self.student_user1)
        session = self.client.session
        session["current_school_id"] = self.school.pk
        session.save()

        url = f"/api/v1/student/quizzes/{self.quiz.pk}/start/"

        # 2 wrong attempts
        for _ in range(2):
            self.client.post(
                url,
                data=json.dumps({"password": "wrong"}),
                content_type="application/json",
            )
        self.assertFalse(is_quiz_password_rate_limited(self.student1.pk, self.quiz.pk))

        # Successful attempt clears the failures
        response = self.client.post(
            url,
            data=json.dumps({"password": "RightPassword123"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(is_quiz_password_rate_limited(self.student1.pk, self.quiz.pk))
