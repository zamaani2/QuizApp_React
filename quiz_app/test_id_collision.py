import json
from unittest import mock
import string
import secrets
from django.test import TestCase
from django.db import IntegrityError, transaction
from quiz_app.models import (
    SchoolInformation,
    User,
    AcademicYear,
    Term,
    Subject,
    TeacherSubjectAssignment,
    Quiz,
    Question,
    QuizAttempt,
    QuizResponse,
    Student,
    Teacher,
    Class,
    save_with_unique_id,
    generate_unique_id,
)
from quiz_app.services.assessment_management import save_quiz
from quiz_app.assessment_api_views import _handle


class IdCollisionAndRetryTests(TestCase):
    def setUp(self):
        self.school = SchoolInformation.objects.create(name="Collision Test School")
        self.year = AcademicYear.objects.create(
            school=self.school,
            name="2026/2027",
            start_date="2026-01-01",
            end_date="2026-12-31",
            is_current=True,
        )
        self.term = Term.objects.create(
            academic_year=self.year,
            term_number=1,
            start_date="2026-01-01",
            end_date="2026-04-30",
            school=self.school,
            is_current=True,
        )
        self.teacher = Teacher.objects.create(
            full_name="Jane Doe",
            contact_number="111",
            school=self.school,
        )
        self.teacher_user = User.objects.get(teacher_profile=self.teacher)
        self.teacher_user.set_password("Password123!")
        self.teacher_user.save(update_fields=["password"])

        self.student = Student.objects.create(
            full_name="Alice Smith",
            date_of_birth="2010-01-01",
            gender="F",
            parent_contact="222",
            admission_date="2026-01-01",
            school=self.school,
        )
        self.student_user = User.objects.get(student_profile=self.student)
        self.subject = Subject.objects.create(
            school=self.school,
            subject_name="Mathematics",
        )
        self.cls = Class.objects.create(
            name="Test Class",
            academic_year=self.year,
            school=self.school,
        )
        self.assignment = TeacherSubjectAssignment.objects.create(
            teacher=self.teacher,
            subject=self.subject,
            class_assigned=self.cls,
            academic_year=self.year,
            school=self.school,
            is_active=True,
        )
        self.quiz = Quiz.objects.create(
            school=self.school,
            title="Initial Test Quiz",
            subject=self.subject,
            teacher=self.teacher,
            academic_year=self.year,
            term=self.term,
        )
        self.question = Question.objects.create(
            quiz=self.quiz,
            question_text="What is 2+2?",
            question_type="essay",
            marks=2,
            school=self.school,
        )

    def test_simulate_collision_by_patching_generate_unique_id_retry_success(self):
        """Simulate collision by having the first generate call return an existing ID, then a new ID."""
        q1 = Question.objects.create(quiz=self.quiz, question_text="Question 1", marks=1, school=self.school)
        colliding_id = q1.question_id

        call_count = 0

        def fake_generate(entity_type=None, length=5):
            nonlocal call_count
            call_count += 1
            if call_count == 1:
                return colliding_id
            return "98765432"

        with mock.patch("quiz_app.models.generate_unique_id", side_effect=fake_generate):
            q2 = Question(quiz=self.quiz, question_text="Question 2", marks=1, school=self.school)
            q2.save()

        self.assertEqual(call_count, 2)
        self.assertEqual(q2.question_id, "98765432")
        self.assertNotEqual(q2.pk, q1.pk)
        self.assertTrue(Question.objects.filter(pk=q2.pk).exists())

    def test_simulate_collision_by_patching_secrets_choice_retry_success(self):
        """Simulate collision by patching secrets.choice for the first call (first 8 digits)."""
        quiz1 = Quiz.objects.create(school=self.school, title="Quiz One", subject=self.subject, teacher=self.teacher)
        colliding_id = quiz1.quiz_id  # 8 digits

        call_idx = 0

        def fake_choice(seq):
            nonlocal call_idx
            # Return characters matching colliding_id for the first attempt
            if call_idx < len(colliding_id):
                digit = colliding_id[call_idx]
                call_idx += 1
                return digit
            # For the retry attempt, return '7' for all digits -> '77777777'
            call_idx += 1
            return "7"

        with mock.patch("quiz_app.models.secrets.choice", side_effect=fake_choice):
            quiz2 = Quiz(school=self.school, title="Quiz Two", subject=self.subject, teacher=self.teacher)
            quiz2.save()

        self.assertEqual(quiz2.quiz_id, "77777777")
        self.assertNotEqual(quiz2.quiz_id, quiz1.quiz_id)
        self.assertTrue(Quiz.objects.filter(pk=quiz2.pk).exists())

    def test_retry_exhaustion_raises_clear_integrity_error(self):
        """When all 5 retries collide, an IntegrityError is raised indicating exhaustion."""
        q1 = Question.objects.create(quiz=self.quiz, question_text="Question 1", marks=1, school=self.school)
        colliding_id = q1.question_id

        with mock.patch("quiz_app.models.generate_unique_id", return_value=colliding_id):
            q2 = Question(quiz=self.quiz, question_text="Question 2", marks=1, school=self.school)
            with self.assertRaises(IntegrityError) as ctx:
                q2.save()
            self.assertIn("after 5 attempts", str(ctx.exception))

    def test_delete_quiz_in_middle_and_create_another_successfully(self):
        """Deleting a quiz other than newest must not cause collision on subsequent save_quiz creations."""
        q1 = save_quiz(self.teacher_user, self.school, {"title": "Quiz Alpha", "subject_id": self.subject.pk})
        q2 = save_quiz(self.teacher_user, self.school, {"title": "Quiz Beta", "subject_id": self.subject.pk})
        q3 = save_quiz(self.teacher_user, self.school, {"title": "Quiz Gamma", "subject_id": self.subject.pk})

        self.assertEqual(Quiz.objects.filter(school=self.school).count(), 4)  # including self.quiz

        # Delete the middle quiz
        q2.delete()
        self.assertEqual(Quiz.objects.filter(school=self.school).count(), 3)

        # Create another quiz via save_quiz - previously collided with count()+1
        q4 = save_quiz(self.teacher_user, self.school, {"title": "Quiz Delta", "subject_id": self.subject.pk})

        self.assertIsNotNone(q4.pk)
        self.assertIsNotNone(q4.quiz_id)

        # Ensure all existing quizzes have unique IDs
        all_ids = list(Quiz.objects.filter(school=self.school).values_list("quiz_id", flat=True))
        self.assertEqual(len(all_ids), len(set(all_ids)))

    def test_creating_2000_attempts_and_responses_does_not_fail(self):
        """Creating 2000 attempts and responses in a test does not fail due to collisions."""
        attempts = []
        responses = []
        attempt_ids = set()
        response_ids = set()

        for i in range(2000):
            attempt = QuizAttempt(
                quiz=self.quiz,
                student=self.student,
                school=self.school,
            )
            attempt.save()
            attempts.append(attempt)
            attempt_ids.add(attempt.attempt_id)

            response = QuizResponse(
                attempt=attempt,
                question=self.question,
                text_answer="B",
                is_graded=True,
                school=self.school,
            )
            response.save()
            responses.append(response)
            response_ids.add(response.response_id)

        self.assertEqual(len(attempts), 2000)
        self.assertEqual(len(attempt_ids), 2000)
        self.assertEqual(len(responses), 2000)
        self.assertEqual(len(response_ids), 2000)

    def test_handle_maps_integrity_error_to_409_conflict(self):
        """_handle must map unhandled IntegrityError to a 409 {"code": "CONFLICT"}."""
        def failing_action():
            raise IntegrityError("unique constraint failed: simulated collision")

        response = _handle(failing_action)
        self.assertEqual(response.status_code, 409)
        payload = json.loads(response.content.decode("utf-8"))
        self.assertEqual(payload.get("code"), "CONFLICT")
