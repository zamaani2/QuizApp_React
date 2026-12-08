"""
Integration, security, and safeguard tests for Phase 5 Student Learning Portal & Quiz Taking APIs.

Governed by REACT_FRONTEND_MIGRATION_PLAN.md Section 8 and docs/REACT_API_CONTRACTS.md:
1. Server is authoritative for timer, attempt state, scoring, and correct answers.
2. Correct answers (is_correct) are NEVER returned during quiz taking (GET /api/v1/student/attempts/<id>/take/).
3. Submission is idempotent (POST /api/v1/student/attempts/<id>/submit/).
4. Deadline enforcement auto-submits on timer expiration.
5. Multi-tenant and role scoping: Students only see their school/class data; teachers/admins get 403.
"""
import datetime
import json
from tempfile import TemporaryDirectory
from unittest.mock import patch
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, Client, override_settings
from django.urls import reverse
from django.utils import timezone

from .models import (
    User,
    SchoolInformation,
    Teacher,
    Student,
    AcademicYear,
    Term,
    Subject,
    Class,
    StudentClass,
    Quiz,
    Question,
    AnswerChoice,
    QuizAttempt,
    QuizResponse,
    QuizSection,
)


class Phase5StudentApiTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.password = "TestPassword-123!"

        # School A
        self.school_a = SchoolInformation.objects.create(
            name="Gryffindor Academy",
            short_name="GRYFF",
            slug="gryffindor-academy",
            school_code="GRY01",
            address="1 Lion Way",
            phone_number="1111111111",
            )
        self.academic_year_a = AcademicYear.objects.create(
            name="2026/2027",
            start_date=datetime.date(2026, 1, 1),
            end_date=datetime.date(2026, 12, 31),
            school=self.school_a,
            is_current=True,
        )
        self.term_a = Term.objects.create(
            academic_year=self.academic_year_a,
            term_number=1,
            start_date=datetime.date(2026, 1, 1),
            end_date=datetime.date(2026, 4, 30),
            school=self.school_a,
            is_current=True,
        )
        self.school_a.current_academic_year = self.academic_year_a
        self.school_a.current_term = self.term_a
        self.school_a.save()

        # Class A
        self.class_a = Class.objects.create(
            name="Year 1",
            school=self.school_a,
            academic_year=self.academic_year_a,
        )

        # Subject A
        self.subject_a = Subject.objects.create(
            subject_name="Defense Against the Dark Arts",
            subject_code="DADA101",
            school=self.school_a,
        )

        # Teacher A
        self.teacher_a = Teacher.objects.create(
            full_name="Prof Remus Lupin",
            contact_number="1111",
            school=self.school_a,
        )
        self.user_teacher_a = User.objects.get(teacher_profile=self.teacher_a)
        self.user_teacher_a.set_password(self.password)
        self.user_teacher_a.save()

        # Student A (Enrolled in Class A)
        self.student_a = Student.objects.create(
            admission_number="ADM-001",
            full_name="Harry Potter",
            date_of_birth="2010-07-31",
            gender="M",
            parent_contact="1111",
            admission_date="2026-01-01",
            school=self.school_a,
        )
        self.user_student_a = User.objects.get(student_profile=self.student_a)
        self.user_student_a.set_password(self.password)
        self.user_student_a.save()

        self.enrollment_a = StudentClass.objects.create(
            student=self.student_a,
            assigned_class=self.class_a,
            school=self.school_a,
            )

        # Student B (School A, Class B)
        self.class_b = Class.objects.create(
            name="Year 2",
            school=self.school_a,
            academic_year=self.academic_year_a,
        )
        self.student_b = Student.objects.create(
            admission_number="ADM-002",
            full_name="Ron Weasley",
            date_of_birth="2010-03-01",
            gender="M",
            parent_contact="2222",
            admission_date="2026-01-01",
            school=self.school_a,
        )
        self.user_student_b = User.objects.get(student_profile=self.student_b)
        self.user_student_b.set_password(self.password)
        self.user_student_b.save()

        self.enrollment_b = StudentClass.objects.create(
            student=self.student_b,
            assigned_class=self.class_b,
            school=self.school_a,
            )

        # School X (Multi-tenant check)
        self.school_x = SchoolInformation.objects.create(
            name="Slytherin Academy",
            short_name="SLYTH",
            slug="slytherin-academy",
            school_code="SLY01",
            address="1 Snake Road",
            phone_number="2222222222",
            )
        self.student_x = Student.objects.create(
            admission_number="ADM-009",
            full_name="Draco Malfoy",
            date_of_birth="2010-06-05",
            gender="M",
            parent_contact="3333",
            admission_date="2026-01-01",
            school=self.school_x,
        )
        self.user_student_x = User.objects.get(student_profile=self.student_x)
        self.user_student_x.set_password(self.password)
        self.user_student_x.save()

        # Published Quiz assigned to Class A
        self.quiz = Quiz.objects.create(
            title="Boggarts and Dementors Exam",
            description="Testing defensive charm knowledge",
            instructions="Answer all questions carefully.",
            subject=self.subject_a,
            teacher=self.teacher_a,
            school=self.school_a,
            academic_year=self.academic_year_a,
            term=self.term_a,
            status="published",
            
            
            time_limit=30,
            total_marks=20,
            passing_marks=10,
            
            max_attempts=2,
            allow_review=True,
            show_correct_answers=True,
        )
        self.quiz.classes.add(self.class_a)

        # Questions for Quiz
        self.question_mcq = Question.objects.create(
            quiz=self.quiz,
            school=self.school_a,
            question_text="Which charm banishes a Boggart?",
            question_type="multiple_choice",
            marks=10,
            order=1,
            )
        self.choice_correct = AnswerChoice.objects.create(
            question=self.question_mcq,
            school=self.school_a,
            choice_text="Riddikulus",
            is_correct=True,
            order=1,
        )
        self.choice_wrong = AnswerChoice.objects.create(
            question=self.question_mcq,
            school=self.school_a,
            choice_text="Lumos",
            is_correct=False,
            order=2,
        )

        self.question_essay = Question.objects.create(
            quiz=self.quiz,
            school=self.school_a,
            question_text="Explain the effect of a Patronus on a Dementor.",
            question_type="essay",
            marks=10,
            order=2,
            )

    def test_student_dashboard_requires_authentication(self):
        """Unauthenticated request must return 401."""
        response = self.client.get(reverse("quiz_app:api_student_dashboard"))
        self.assertEqual(response.status_code, 401)

    def test_student_dashboard_role_barrier(self):
        """Teacher cannot access student dashboard (403)."""
        self.client.login(username=self.user_teacher_a.username, password=self.password)
        response = self.client.get(reverse("quiz_app:api_student_dashboard"))
        self.assertEqual(response.status_code, 403)

    def test_student_dashboard_success(self):
        """Student gets class info, available quizzes, and attempts."""
        self.client.login(username=self.user_student_a.username, password=self.password)
        response = self.client.get(reverse("quiz_app:api_student_dashboard"))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["student_name"], "Harry Potter")
        self.assertEqual(data["class_name"], "Year 1")
        self.assertEqual(data["total_available"], 1)
        self.assertEqual(len(data["available_quizzes"]), 1)
        self.assertEqual(data["available_quizzes"][0]["title"], "Boggarts and Dementors Exam")
        self.assertIn("closes_at", data["available_quizzes"][0])
        self.assertIn("opens_at", data["available_quizzes"][0])
        self.assertIn("sections", data["available_quizzes"][0])
        self.assertIn("upcoming_quizzes", data)

    def test_student_navigation_django_redirects(self):
        """Django redirect targets: /student/assignments/ -> /app/student/quizzes, /student/progress/ -> /app/student/attempts."""
        self.client.login(username=self.user_student_a.username, password=self.password)
        res_assignments = self.client.get("/student/assignments/")
        self.assertRedirects(res_assignments, "/app/student/quizzes", fetch_redirect_response=False)

        res_progress = self.client.get("/student/progress/")
        self.assertRedirects(res_progress, "/app/student/attempts", fetch_redirect_response=False)

    def test_student_quizzes_assigned_to_class_only(self):
        """Student A in Year 1 sees the quiz; Student B in Year 2 does not."""
        self.client.login(username=self.user_student_a.username, password=self.password)
        response_a = self.client.get(reverse("quiz_app:api_student_quizzes"))
        self.assertEqual(response_a.status_code, 200)
        self.assertEqual(len(response_a.json()["quizzes"]), 1)

        self.client.login(username=self.user_student_b.username, password=self.password)
        response_b = self.client.get(reverse("quiz_app:api_student_quizzes"))
        self.assertEqual(response_b.status_code, 200)
        self.assertEqual(len(response_b.json()["quizzes"]), 0)

    def test_student_quiz_detail_access(self):
        """Student can view rules of quiz assigned to class; unauthorized class gets 403."""
        self.client.login(username=self.user_student_a.username, password=self.password)
        response = self.client.get(
            reverse("quiz_app:api_student_quiz_detail", kwargs={"quiz_id": self.quiz.id})
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["title"], "Boggarts and Dementors Exam")
        self.assertEqual(data["can_attempt"], True)
        self.assertEqual(data["duration_minutes"], 30)
        self.assertIn("sections", data)
        self.assertIn("results_policy", data)
        self.assertIn("available_from", data)
        self.assertIn("available_until", data)

        # Student B (different class) gets 403
        self.client.login(username=self.user_student_b.username, password=self.password)
        response_b = self.client.get(
            reverse("quiz_app:api_student_quiz_detail", kwargs={"quiz_id": self.quiz.id})
        )
        self.assertEqual(response_b.status_code, 403)

    def test_student_quiz_detail_s3_sections_and_resume_payload(self):
        """Student quiz detail payload includes section summaries, results policy, and remaining seconds for in-progress."""
        from quiz_app.models import QuizSection
        from django.utils import timezone
        import datetime

        # Create sections
        sec1 = QuizSection.objects.create(
            quiz=self.quiz,
            school=self.school_a,
            title="Section A: Theory",
            order=1,
            time_limit_minutes=15,
            choose_n=1,
        )
        self.question_mcq.section = sec1
        self.question_mcq.save()

        # Create in-progress attempt started 5 minutes ago
        five_mins_ago = timezone.now() - datetime.timedelta(minutes=5)
        attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student_a,
            school=self.school_a,
            is_submitted=False,
            is_completed=False,
            attempt_number=1,
        )
        QuizAttempt.objects.filter(pk=attempt.pk).update(started_at=five_mins_ago)

        self.client.login(username=self.user_student_a.username, password=self.password)
        response = self.client.get(
            reverse("quiz_app:api_student_quiz_detail", kwargs={"quiz_id": self.quiz.id})
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()

        self.assertEqual(data["in_progress_attempt_id"], attempt.id)
        # 30 min duration - 5 min elapsed = 25 min = 1500 seconds remaining (+/- 5s)
        self.assertIsNotNone(data["remaining_seconds"])
        self.assertTrue(1450 <= data["remaining_seconds"] <= 1500)
        self.assertEqual(data["results_policy"], "immediate" if self.quiz.show_results_immediately else "after_release")
        self.assertEqual(len(data["sections"]), 1)
        self.assertEqual(data["sections"][0]["title"], "Section A: Theory")
        self.assertEqual(data["sections"][0]["question_count"], 1)
        self.assertEqual(data["sections"][0]["time_limit"], 15)
        self.assertEqual(data["sections"][0]["choose_n"], 1)

    def test_student_quiz_start_and_resume(self):
        """POST start creates attempt; second start resumes existing in-progress attempt."""
        self.client.login(username=self.user_student_a.username, password=self.password)
        url = reverse("quiz_app:api_student_quiz_start", kwargs={"quiz_id": self.quiz.id})

        response = self.client.post(url, content_type="application/json")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["success"])
        self.assertFalse(data["resumed"])
        attempt_id = data["attempt_id"]

        # Call start again -> should resume existing attempt
        response_resume = self.client.post(url, content_type="application/json")
        self.assertEqual(response_resume.status_code, 200)
        data_resume = response_resume.json()
        self.assertTrue(data_resume["resumed"])
        self.assertEqual(data_resume["attempt_id"], attempt_id)

    def test_question_media_requires_quiz_authorization(self):
        image_bytes = (
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00"
            b"\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00"
            b"\x90wS\xde\x00\x00\x00\x0cIDAT\x08\xd7c\xf8"
            b"\xff\xff?\x00\x05\xfe\x02\xfe\xa7\x89\x81\x81"
            b"\x00\x00\x00\x00IEND\xaeB`\x82"
        )
        with TemporaryDirectory() as media_root:
            with override_settings(
                DEBUG=False,
                MEDIA_ROOT=media_root,
                MEDIA_STORAGE_BACKEND="filesystem",
                MEDIA_SERVE_FROM_DJANGO=True,
            ):
                self.question_mcq.image.save(
                    "question.png",
                    SimpleUploadedFile(
                        "question.png", image_bytes, content_type="image/png"
                    ),
                    save=True,
                )
                media_url = reverse(
                    "uploaded_media", kwargs={"path": self.question_mcq.image.name}
                )
                QuizAttempt.objects.create(
                    quiz=self.quiz,
                    student=self.student_a,
                    school=self.school_a,
                    attempt_number=1,
                )

                other_teacher = Teacher.objects.create(
                    full_name="Prof Minerva McGonagall",
                    contact_number="3333",
                    school=self.school_a,
                )
                other_teacher_user = User.objects.get(teacher_profile=other_teacher)
                other_teacher_user.school = self.school_a
                other_teacher_user.set_password(self.password)
                other_teacher_user.save()

                teacher_client = Client()
                teacher_client.login(
                    username=self.user_teacher_a.username, password=self.password
                )
                unrelated_teacher_client = Client()
                unrelated_teacher_client.login(
                    username=other_teacher_user.username, password=self.password
                )
                student_client = Client()
                student_client.login(
                    username=self.user_student_a.username, password=self.password
                )
                unassigned_student_client = Client()
                unassigned_student_client.login(
                    username=self.user_student_b.username, password=self.password
                )
                cross_school_student_client = Client()
                cross_school_student_client.login(
                    username=self.user_student_x.username, password=self.password
                )

                teacher_response = teacher_client.get(media_url)
                unrelated_teacher_response = unrelated_teacher_client.get(media_url)
                student_response = student_client.get(media_url)
                unassigned_response = unassigned_student_client.get(media_url)
                cross_school_response = cross_school_student_client.get(media_url)
                anonymous_response = Client().get(media_url)

            try:
                self.assertEqual(teacher_response.status_code, 200)
                self.assertEqual(unrelated_teacher_response.status_code, 404)
                self.assertEqual(student_response.status_code, 200)
                self.assertEqual(unassigned_response.status_code, 404)
                self.assertEqual(cross_school_response.status_code, 404)
                self.assertEqual(anonymous_response.status_code, 404)
                self.assertEqual(
                    b"".join(student_response.streaming_content), image_bytes
                )
            finally:
                teacher_response.close()
                unrelated_teacher_response.close()
                student_response.close()
                unassigned_response.close()
                cross_school_response.close()
                anonymous_response.close()

    def test_quiz_take_safeguard_never_exposes_is_correct(self):
        """
        HIGH-RISK SAFEGUARD (Rule 8.1):
        GET /api/v1/student/attempts/<id>/take/ must NEVER expose `is_correct` on choices.
        """
        self.client.login(username=self.user_student_a.username, password=self.password)
        start_res = self.client.post(
            reverse("quiz_app:api_student_quiz_start", kwargs={"quiz_id": self.quiz.id}),
            content_type="application/json",
        )
        attempt_id = start_res.json()["attempt_id"]

        take_res = self.client.get(
            reverse("quiz_app:api_student_quiz_take", kwargs={"attempt_id": attempt_id})
        )
        self.assertEqual(take_res.status_code, 200)
        take_data = take_res.json()
        self.assertEqual(take_data["total_questions"], 2)
        self.assertFalse(take_data["is_submitted"])

        # Check every question and choice for lack of is_correct flag
        for q in take_data["questions"]:
            for choice in q["choices"]:
                self.assertNotIn(
                    "is_correct",
                    choice,
                    "CRITICAL SECURITY FAILURE: is_correct leaked in take view choices!",
                )

    def test_quiz_save_autosave(self):
        """Student response save updates choices and text answers asynchronously."""
        self.client.login(username=self.user_student_a.username, password=self.password)
        start_res = self.client.post(
            reverse("quiz_app:api_student_quiz_start", kwargs={"quiz_id": self.quiz.id}),
            content_type="application/json",
        )
        attempt_id = start_res.json()["attempt_id"]

        save_url = reverse("quiz_app:api_student_quiz_save", kwargs={"attempt_id": attempt_id})

        # Save MCQ choice
        payload_mcq = {
            "question_id": self.question_mcq.id,
            "choice_id": self.choice_correct.id,
            "client_sequence": 1,
        }
        res_mcq = self.client.post(save_url, data=json.dumps(payload_mcq), content_type="application/json")
        self.assertEqual(res_mcq.status_code, 200)
        self.assertTrue(res_mcq.json()["success"])

        # Save Essay text answer
        payload_essay = {
            "question_id": self.question_essay.id,
            "text_answer": "A Patronus acts as a shield of positive energy that repels Dementors.",
            "client_sequence": 2,
        }
        res_essay = self.client.post(save_url, data=json.dumps(payload_essay), content_type="application/json")
        self.assertEqual(res_essay.status_code, 200)
        self.assertTrue(res_essay.json()["success"])

        # Verify take endpoint now returns these existing responses
        take_res = self.client.get(
            reverse("quiz_app:api_student_quiz_take", kwargs={"attempt_id": attempt_id})
        )
        existing = take_res.json()["existing_responses"]
        self.assertIn(str(self.question_mcq.id), existing)
        self.assertEqual(
            existing[str(self.question_mcq.id)]["selected_choice_id"], self.choice_correct.id
        )
        self.assertIn(str(self.question_essay.id), existing)
        self.assertIn("shield of positive energy", existing[str(self.question_essay.id)]["text_answer"])

    def test_student_quiz_mutation_errors_are_generic(self):
        self.client.login(username=self.user_student_a.username, password=self.password)
        secret_error = "internal database details"

        def assert_generic_error(response):
            self.assertEqual(response.status_code, 500)
            self.assertEqual(response.json(), {
                "code": "SERVER_ERROR",
                "message": "Something went wrong. Your answers are safe; please retry.",
            })
            self.assertNotIn(secret_error, response.content.decode())

        with patch("quiz_app.api_views.logger.exception") as log_exception:
            with patch(
                "quiz_app.api_views.QuizAttempt.capture_configuration",
                side_effect=RuntimeError(secret_error),
            ):
                start_error = self.client.post(
                    reverse("quiz_app:api_student_quiz_start", args=[self.quiz.pk]),
                    content_type="application/json",
                )
            assert_generic_error(start_error)

            section = QuizSection.objects.create(
                quiz=self.quiz,
                school=self.school_a,
                title="Timed section",
                order=1,
                time_limit_minutes=10,
            )
            self.question_mcq.section = section
            self.question_mcq.save(update_fields=["section"])
            start_response = self.client.post(
                reverse("quiz_app:api_student_quiz_start", args=[self.quiz.pk]),
                content_type="application/json",
            )
            self.assertEqual(start_response.status_code, 200, start_response.content)
            attempt_id = start_response.json()["attempt_id"]

            with patch(
                "quiz_app.api_views.QuizResponse.save",
                side_effect=RuntimeError(secret_error),
            ):
                save_error = self.client.post(
                    reverse("quiz_app:api_student_quiz_save", args=[attempt_id]),
                    data=json.dumps({
                        "question_id": self.question_mcq.pk,
                        "choice_id": self.choice_correct.pk,
                        "client_sequence": 1,
                    }),
                    content_type="application/json",
                )
            assert_generic_error(save_error)

            with patch(
                "quiz_app.api_views._section_progress",
                side_effect=RuntimeError(secret_error),
            ):
                section_error = self.client.post(
                    reverse(
                        "quiz_app:api_student_quiz_section_submit",
                        args=[attempt_id, section.pk],
                    ),
                    content_type="application/json",
                )
            assert_generic_error(section_error)

            with patch(
                "quiz_app.api_views._submit_attempt_safely",
                side_effect=RuntimeError(secret_error),
            ):
                submit_error = self.client.post(
                    reverse("quiz_app:api_student_quiz_submit", args=[attempt_id]),
                    content_type="application/json",
                )
            assert_generic_error(submit_error)
            self.assertEqual(log_exception.call_count, 4)

    def test_quiz_submit_is_idempotent(self):
        """
        HIGH-RISK SAFEGUARD (Rule 8.2):
        Submitting an attempt multiple times produces identical outcome with zero duplicate scores.
        """
        self.client.login(username=self.user_student_a.username, password=self.password)
        start_res = self.client.post(
            reverse("quiz_app:api_student_quiz_start", kwargs={"quiz_id": self.quiz.id}),
            content_type="application/json",
        )
        attempt_id = start_res.json()["attempt_id"]

        # Save correct answer to question 1
        self.client.post(
            reverse("quiz_app:api_student_quiz_save", kwargs={"attempt_id": attempt_id}),
            data=json.dumps({
                "question_id": self.question_mcq.id,
                "choice_id": self.choice_correct.id,
                "client_sequence": 1,
            }),
            content_type="application/json",
        )

        submit_url = reverse("quiz_app:api_student_quiz_submit", kwargs={"attempt_id": attempt_id})

        # Submit 1
        res1 = self.client.post(submit_url, content_type="application/json")
        self.assertEqual(res1.status_code, 200)
        data1 = res1.json()
        self.assertTrue(data1["success"])
        score1 = data1["score"]

        # Submit 2 (Idempotency check: duplicate click or retry)
        res2 = self.client.post(submit_url, content_type="application/json")
        self.assertEqual(res2.status_code, 200)
        data2 = res2.json()
        self.assertTrue(data2["success"])
        self.assertEqual(data2["score"], score1)

        # Attempt in DB is locked as submitted
        attempt = QuizAttempt.objects.get(id=attempt_id)
        self.assertTrue(attempt.is_submitted)

    def test_quiz_save_ignores_older_client_sequences(self):
        self.client.login(username=self.user_student_a.username, password=self.password)
        start_res = self.client.post(
            reverse("quiz_app:api_student_quiz_start", kwargs={"quiz_id": self.quiz.id}),
            content_type="application/json",
        )
        attempt_id = start_res.json()["attempt_id"]
        save_url = reverse("quiz_app:api_student_quiz_save", kwargs={"attempt_id": attempt_id})

        newer = self.client.post(
            save_url,
            data=json.dumps({
                "question_id": self.question_essay.id,
                "text_answer": "Newer answer",
                "client_sequence": 2,
            }),
            content_type="application/json",
        )
        older = self.client.post(
            save_url,
            data=json.dumps({
                "question_id": self.question_essay.id,
                "text_answer": "Older answer",
                "client_sequence": 1,
            }),
            content_type="application/json",
        )

        self.assertEqual(newer.status_code, 200)
        self.assertEqual(older.status_code, 200)
        self.assertTrue(older.json()["stale"])
        self.assertEqual(older.json()["stored_response"]["text_answer"], "Newer answer")
        response = QuizResponse.objects.get(
            attempt_id=attempt_id, question=self.question_essay
        )
        self.assertEqual(response.text_answer, "Newer answer")
        self.assertEqual(response.client_sequence, 2)

    def test_quiz_result_review_and_tenant_isolation(self):
        """
        Student can review results after submission.
        Student X from School X cannot access Student A's result (404).
        """
        self.client.login(username=self.user_student_a.username, password=self.password)
        start_res = self.client.post(
            reverse("quiz_app:api_student_quiz_start", kwargs={"quiz_id": self.quiz.id}),
            content_type="application/json",
        )
        attempt_id = start_res.json()["attempt_id"]

        # Submit attempt
        self.client.post(
            reverse("quiz_app:api_student_quiz_submit", kwargs={"attempt_id": attempt_id}),
            content_type="application/json",
        )

        result_url = reverse("quiz_app:api_student_quiz_result", kwargs={"attempt_id": attempt_id})
        res = self.client.get(result_url)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["student_name"], "Harry Potter")
        self.assertEqual(data["quiz_title"], "Boggarts and Dementors Exam")
        self.assertTrue(data["allow_review"])

        # Cross-tenant isolation test: Draco Malfoy from Slytherin Academy attempts to access Harry's result
        self.client.login(username=self.user_student_x.username, password=self.password)
        res_x = self.client.get(result_url)
        self.assertEqual(res_x.status_code, 404)

    def test_student_quiz_result_marks_obtained_from_marks_awarded(self):
        """
        Rank 4 · P0-1: student_quiz_result_api_view returns marks_obtained from
        marks_awarded (not nonexistent 'score').
        1. Correct answer receives marks_obtained == 5.
        2. Wrong answer receives marks_obtained == 0.
        3. Wrong answer with negative marking receives marks_obtained == negative value.
        """
        quiz = Quiz.objects.create(
            title="MCQ Marks Test Quiz",
            description="Testing marks_obtained in result API",
            subject=self.subject_a,
            teacher=self.teacher_a,
            school=self.school_a,
            academic_year=self.academic_year_a,
            term=self.term_a,
            status="published",
            time_limit=15,
            total_marks=5,
            passing_marks=3,
            allow_review=True,
            show_correct_answers=True,
            show_results_immediately=True,
        )
        quiz.classes.add(self.class_a)

        mc_question = Question.objects.create(
            quiz=quiz,
            school=self.school_a,
            question_text="What is 2 + 2?",
            question_type="multiple_choice",
            marks=5,
            negative_marks=0,
            order=1,
        )
        correct_choice = AnswerChoice.objects.create(
            question=mc_question,
            school=self.school_a,
            choice_text="4",
            is_correct=True,
            order=1,
        )
        wrong_choice = AnswerChoice.objects.create(
            question=mc_question,
            school=self.school_a,
            choice_text="5",
            is_correct=False,
            order=2,
        )

        self.client.login(username=self.user_student_a.username, password=self.password)

        # Case 1: Student submits correct choice -> marks_obtained == 5
        attempt_correct = QuizAttempt.objects.create(
            quiz=quiz,
            student=self.student_a,
            school=self.school_a,
            attempt_number=1,
            is_submitted=False,
        )
        attempt_correct.capture_configuration()

        resp_correct = QuizResponse.objects.create(
            attempt=attempt_correct,
            question=mc_question,
            school=self.school_a,
            selected_choice=correct_choice,
        )
        resp_correct.selected_choices.add(correct_choice)

        attempt_correct.submit()
        self.assertTrue(attempt_correct.is_submitted)

        result_url_correct = reverse(
            "quiz_app:api_student_quiz_result",
            kwargs={"attempt_id": attempt_correct.pk},
        )
        res_correct = self.client.get(result_url_correct)
        self.assertEqual(res_correct.status_code, 200)
        data_correct = res_correct.json()
        self.assertEqual(len(data_correct["questions"]), 1)
        self.assertEqual(data_correct["questions"][0]["marks_obtained"], 5)
        self.assertEqual(data_correct["questions"][0]["marks"], 5)
        self.assertTrue(data_correct["questions"][0]["is_correct"])

        # Case 2: Student submits wrong choice -> marks_obtained == 0
        attempt_wrong = QuizAttempt.objects.create(
            quiz=quiz,
            student=self.student_a,
            school=self.school_a,
            attempt_number=2,
            is_submitted=False,
        )
        attempt_wrong.capture_configuration()

        resp_wrong = QuizResponse.objects.create(
            attempt=attempt_wrong,
            question=mc_question,
            school=self.school_a,
            selected_choice=wrong_choice,
        )
        resp_wrong.selected_choices.add(wrong_choice)

        attempt_wrong.submit()
        self.assertTrue(attempt_wrong.is_submitted)

        result_url_wrong = reverse(
            "quiz_app:api_student_quiz_result",
            kwargs={"attempt_id": attempt_wrong.pk},
        )
        res_wrong = self.client.get(result_url_wrong)
        self.assertEqual(res_wrong.status_code, 200)
        data_wrong = res_wrong.json()
        self.assertEqual(len(data_wrong["questions"]), 1)
        self.assertEqual(data_wrong["questions"][0]["marks_obtained"], 0)
        self.assertEqual(data_wrong["questions"][0]["marks"], 5)
        self.assertFalse(data_wrong["questions"][0]["is_correct"])

        # Case 3: Wrong answer with negative marking -> marks_obtained == -1
        quiz_neg = Quiz.objects.create(
            title="MCQ Negative Marking Quiz",
            subject=self.subject_a,
            teacher=self.teacher_a,
            school=self.school_a,
            academic_year=self.academic_year_a,
            term=self.term_a,
            status="published",
            time_limit=15,
            total_marks=5,
            passing_marks=3,
            allow_review=True,
            show_correct_answers=True,
            show_results_immediately=True,
        )
        quiz_neg.classes.add(self.class_a)
        mc_negative = Question.objects.create(
            quiz=quiz_neg,
            school=self.school_a,
            question_text="Capital of France?",
            question_type="multiple_choice",
            marks=5,
            negative_marks=1.0,
            order=1,
        )
        c_wrong = AnswerChoice.objects.create(
            question=mc_negative,
            school=self.school_a,
            choice_text="London",
            is_correct=False,
            order=1,
        )
        AnswerChoice.objects.create(
            question=mc_negative,
            school=self.school_a,
            choice_text="Paris",
            is_correct=True,
            order=2,
        )

        attempt_neg = QuizAttempt.objects.create(
            quiz=quiz_neg,
            student=self.student_a,
            school=self.school_a,
            attempt_number=1,
            is_submitted=False,
        )
        attempt_neg.capture_configuration()

        resp_neg = QuizResponse.objects.create(
            attempt=attempt_neg,
            question=mc_negative,
            school=self.school_a,
            selected_choice=c_wrong,
        )
        resp_neg.selected_choices.add(c_wrong)

        attempt_neg.submit()
        res_neg = self.client.get(
            reverse(
                "quiz_app:api_student_quiz_result",
                kwargs={"attempt_id": attempt_neg.pk},
            )
        )
        self.assertEqual(res_neg.status_code, 200)
        data_neg = res_neg.json()
        self.assertEqual(len(data_neg["questions"]), 1)
        self.assertEqual(data_neg["questions"][0]["marks_obtained"], -1)
        self.assertFalse(data_neg["questions"][0]["is_correct"])

    def test_student_profile_api_success_and_scoping(self):
        """
        Student can retrieve their own comprehensive profile, academic cohort,
        enrollment records, and quiz performance statistics.
        """
        self.client.login(username=self.user_student_a.username, password=self.password)
        profile_url = reverse("quiz_app:api_student_profile")
        res = self.client.get(profile_url)
        self.assertEqual(res.status_code, 200)

        data = res.json()
        self.assertEqual(data["personal"]["full_name"], "Harry Potter")
        self.assertEqual(data["personal"]["admission_number"], self.student_a.admission_number)
        self.assertEqual(data["personal"]["gender_display"], "Male")
        self.assertEqual(data["academic"]["school_name"], "Gryffindor Academy")
        self.assertIsNotNone(data["academic"]["current_class"])
        self.assertEqual(data["academic"]["current_class"]["name"], self.class_a.name)
        self.assertGreaterEqual(len(data["enrollments"]), 1)
        self.assertTrue(data["enrollments"][0]["is_active"])
        self.assertIn("stats", data)
        self.assertIn("pass_rate", data["stats"])

    def test_student_profile_role_authorization(self):
        """
        Anonymous users get 401; teachers and admins get 403.
        """
        profile_url = reverse("quiz_app:api_student_profile")

        # Anonymous
        self.client.logout()
        res_anon = self.client.get(profile_url)
        self.assertEqual(res_anon.status_code, 401)

        # Teacher
        self.client.login(username=self.user_teacher_a.username, password=self.password)
        res_teacher = self.client.get(profile_url)
        self.assertEqual(res_teacher.status_code, 403)

    def test_legacy_student_quiz_post_routes_are_gone(self):
        """
        Legacy POST endpoints (start, save, submit) must return 410 GONE,
        preventing bypass of section-lock, choose-N, and sequence rules.
        Legacy GET routes redirect to /app/...
        React API routes continue to work cleanly.
        """
        self.client.login(username=self.user_student_a.username, password=self.password)

        # 1. Legacy start POST returns 410 GONE and creates no attempt
        legacy_start_url = reverse("quiz_app:student_quiz_start", args=[self.quiz.pk])
        res_legacy_start = self.client.post(legacy_start_url)
        self.assertEqual(res_legacy_start.status_code, 410)
        self.assertEqual(
            res_legacy_start.json(),
            {"code": "GONE", "message": "Use the new quiz interface."},
        )
        self.assertEqual(
            QuizAttempt.objects.filter(student=self.student_a, quiz=self.quiz).count(),
            0,
        )

        # 1b. Legacy start GET redirects to /app/student/quizzes/<id>
        res_legacy_start_get = self.client.get(legacy_start_url)
        self.assertEqual(res_legacy_start_get.status_code, 302)
        self.assertEqual(
            res_legacy_start_get.url,
            f"/app/student/quizzes/{self.quiz.pk}",
        )

        # 2. React API start route creates an attempt
        api_start_url = reverse("quiz_app:api_student_quiz_start", args=[self.quiz.pk])
        res_api_start = self.client.post(
            api_start_url,
            data=json.dumps({}),
            content_type="application/json",
        )
        self.assertEqual(res_api_start.status_code, 200)
        attempt_id = res_api_start.json()["attempt_id"]
        attempt = QuizAttempt.objects.get(id=attempt_id)
        self.assertEqual(attempt.responses.count(), 0)

        # 3. Legacy save POST returns 410 GONE and creates/modifies no QuizResponse
        legacy_save_url = reverse("quiz_app:student_quiz_save", args=[attempt.pk])
        res_legacy_save = self.client.post(
            legacy_save_url,
            data={"question_id": self.question_mcq.pk, "selected_choices": [self.choice_correct.pk]},
        )
        self.assertEqual(res_legacy_save.status_code, 410)
        self.assertEqual(
            res_legacy_save.json(),
            {"code": "GONE", "message": "Use the new quiz interface."},
        )
        self.assertEqual(attempt.responses.count(), 0)

        # 4. React API save persists responses correctly
        api_save_url = reverse("quiz_app:api_student_quiz_save", args=[attempt.pk])
        res_api_save = self.client.post(
            api_save_url,
            data=json.dumps({
                "question_id": self.question_mcq.pk,
                "selected_choices": [self.choice_correct.pk],
                "client_sequence": 1,
            }),
            content_type="application/json",
        )
        self.assertEqual(res_api_save.status_code, 200)
        self.assertEqual(attempt.responses.count(), 1)

        # 5. Legacy submit POST returns 410 GONE and does not submit attempt
        legacy_submit_url = reverse("quiz_app:student_quiz_submit", args=[attempt.pk])
        res_legacy_submit = self.client.post(legacy_submit_url)
        self.assertEqual(res_legacy_submit.status_code, 410)
        self.assertEqual(
            res_legacy_submit.json(),
            {"code": "GONE", "message": "Use the new quiz interface."},
        )
        attempt.refresh_from_db()
        self.assertFalse(attempt.is_submitted)

        # 6. React API submit successfully submits the attempt
        api_submit_url = reverse("quiz_app:api_student_quiz_submit", args=[attempt.pk])
        res_api_submit = self.client.post(
            api_submit_url,
            data=json.dumps({}),
            content_type="application/json",
        )
        self.assertEqual(res_api_submit.status_code, 200)
        attempt.refresh_from_db()
        self.assertTrue(attempt.is_submitted)

    def test_unsubmitted_attempt_with_max_attempts_one_shows_in_progress(self):
        """
        P0-8: A quiz with max_attempts=1 and an unsubmitted attempt must report
        status "in_progress", provide in_progress_attempt_id, and compute
        attempts_count from submitted attempts only (0).
        After submission, status must change to "completed" and attempts_count to 1.
        """
        quiz_single = Quiz.objects.create(
            title="Single Attempt Test Exam",
            description="Testing in_progress status with max_attempts=1",
            instructions="Only one attempt allowed.",
            subject=self.subject_a,
            teacher=self.teacher_a,
            school=self.school_a,
            academic_year=self.academic_year_a,
            term=self.term_a,
            status="published",
            time_limit=20,
            total_marks=10,
            passing_marks=5,
            max_attempts=1,
            allow_review=True,
            show_correct_answers=True,
            show_results_immediately=True,
        )
        quiz_single.classes.add(self.class_a)

        Question.objects.create(
            quiz=quiz_single,
            school=self.school_a,
            question_text="Sample Question",
            question_type="short_answer",
            marks=10,
            order=1,
        )

        self.client.login(username=self.user_student_a.username, password=self.password)

        # 1. Start the quiz to produce an unsubmitted attempt
        start_url = reverse("quiz_app:api_student_quiz_start", kwargs={"quiz_id": quiz_single.id})
        start_res = self.client.post(start_url, data=json.dumps({}), content_type="application/json")
        self.assertEqual(start_res.status_code, 200)
        attempt_id = start_res.json()["attempt_id"]
        attempt = QuizAttempt.objects.get(id=attempt_id)
        self.assertFalse(attempt.is_submitted)

        # 2. Check student_quizzes_api_view: must be "in_progress", not "completed"
        quizzes_url = reverse("quiz_app:api_student_quizzes")
        quizzes_res = self.client.get(quizzes_url)
        self.assertEqual(quizzes_res.status_code, 200)
        quizzes_data = quizzes_res.json()["quizzes"]
        quiz_item = next((q for q in quizzes_data if q["id"] == quiz_single.id), None)
        self.assertIsNotNone(quiz_item)
        self.assertEqual(quiz_item["status"], "in_progress")
        self.assertEqual(quiz_item["in_progress_attempt_id"], attempt.id)
        self.assertEqual(quiz_item["attempts_count"], 0)
        self.assertEqual(quiz_item["max_attempts"], 1)

        # 2b. Check student_quiz_detail_api_view: in_progress_attempt_id set, remaining_attempts = 1
        detail_url = reverse("quiz_app:api_student_quiz_detail", kwargs={"quiz_id": quiz_single.id})
        detail_res = self.client.get(detail_url)
        self.assertEqual(detail_res.status_code, 200)
        detail_data = detail_res.json()
        self.assertEqual(detail_data["in_progress_attempt_id"], attempt.id)
        self.assertEqual(detail_data["attempts_count"], 0)
        self.assertEqual(detail_data["remaining_attempts"], 1)

        # 3. Submit the attempt
        submit_url = reverse("quiz_app:api_student_quiz_submit", kwargs={"attempt_id": attempt.id})
        submit_res = self.client.post(submit_url, data=json.dumps({}), content_type="application/json")
        self.assertEqual(submit_res.status_code, 200)
        attempt.refresh_from_db()
        self.assertTrue(attempt.is_submitted)

        # 4. Check student_quizzes_api_view after submit: must now be "completed"
        quizzes_res_after = self.client.get(quizzes_url)
        self.assertEqual(quizzes_res_after.status_code, 200)
        quizzes_data_after = quizzes_res_after.json()["quizzes"]
        quiz_item_after = next((q for q in quizzes_data_after if q["id"] == quiz_single.id), None)
        self.assertIsNotNone(quiz_item_after)
        self.assertEqual(quiz_item_after["status"], "completed")
        self.assertIsNone(quiz_item_after["in_progress_attempt_id"])
        self.assertEqual(quiz_item_after["attempts_count"], 1)

        # 4b. Check student_quiz_detail_api_view after submit: remaining_attempts = 0
        detail_res_after = self.client.get(detail_url)
        self.assertEqual(detail_res_after.status_code, 200)
        detail_data_after = detail_res_after.json()
        self.assertIsNone(detail_data_after["in_progress_attempt_id"])
        self.assertEqual(detail_data_after["attempts_count"], 1)
        self.assertEqual(detail_data_after["remaining_attempts"], 0)
