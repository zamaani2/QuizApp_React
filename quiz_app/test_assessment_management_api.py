import json
from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.urls import reverse

from .models import (
    AcademicYear,
    AnswerChoice,
    Class,
    Question,
    Quiz,
    QuizSection,
    QuizAttempt,
    QuizResponse,
    SchoolInformation,
    Student,
    Subject,
    Teacher,
    TeacherSubjectAssignment,
    User,
)


class AssessmentManagementApiTests(TestCase):
    def setUp(self):
        self.school_a = SchoolInformation.objects.create(
            name="Alpha School", short_name="ALPHA", slug="alpha-assess",
            school_code="ALA01", is_active=True,
        )
        self.school_b = SchoolInformation.objects.create(
            name="Beta School", short_name="BETA", slug="beta-assess",
            school_code="BEA01", is_active=True,
        )
        self.admin = User.objects.create_user(
            username="assess-admin", email="assess-admin@example.com",
            password="TestPassword-123!", full_name="Assess Admin",
            role="admin", school=self.school_a,
        )
        self.teacher = Teacher.objects.create(
            full_name="Assess Teacher", contact_number="111", school=self.school_a,
        )
        self.teacher_user = User.objects.get(teacher_profile=self.teacher)
        self.teacher_user.set_password("TestPassword-123!")
        self.teacher_user.save(update_fields=["password"])
        self.other_teacher = Teacher.objects.create(
            full_name="Other Teacher", contact_number="222", school=self.school_a,
        )
        self.year = AcademicYear.objects.create(
            name="2026", start_date="2026-01-01", end_date="2026-12-31", school=self.school_a,
        )
        self.class_a = Class.objects.create(
            name="Alpha Class", academic_year=self.year, school=self.school_a,
        )
        self.subject = Subject.objects.create(subject_name="Science", school=self.school_a)
        TeacherSubjectAssignment.objects.create(
            teacher=self.teacher, subject=self.subject, class_assigned=self.class_a,
            academic_year=self.year, school=self.school_a, is_active=True,
        )
        self.quiz = Quiz.objects.create(
            title="Draft Quiz", slug="draft-quiz-assess", subject=self.subject,
            teacher=self.teacher, school=self.school_a, status="draft",
        )
        self.other_quiz = Quiz.objects.create(
            title="Other Quiz", slug="other-quiz-assess", subject=self.subject,
            teacher=self.other_teacher, school=self.school_a, status="published",
        )
        self.beta_teacher = Teacher.objects.create(
            full_name="Beta Teacher", contact_number="333", school=self.school_b,
        )
        self.beta_subject = Subject.objects.create(subject_name="History", school=self.school_b)
        self.beta_quiz = Quiz.objects.create(
            title="Beta Quiz", slug="beta-quiz-assess", subject=self.beta_subject,
            teacher=self.beta_teacher, school=self.school_b, status="published",
        )
        self.student = Student.objects.create(
            admission_number="ASS001", full_name="Assess Student",
            date_of_birth="2010-01-01", gender="F", parent_contact="111",
            admission_date="2026-01-01", school=self.school_a,
        )
        self.student_user = User.objects.get(student_profile=self.student)

    def test_tenant_isolation_blocks_cross_school_writes(self):
        self.client.force_login(self.admin)
        response = self.client.patch(
            reverse("quiz_app:api_teacher_quiz_detail", args=[self.beta_quiz.pk]),
            data=json.dumps({"title": "Hijacked"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 404)
        response = self.client.post(
            reverse("quiz_app:api_teacher_questions", args=[self.beta_quiz.pk]),
            data=json.dumps({"question_text": "Foreign", "question_type": "essay"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 404)
        response = self.client.post(
            reverse("quiz_app:api_teacher_quiz_results_release", args=[self.beta_quiz.pk]),
            data="{}",
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 404)

    def test_teacher_owns_quiz_rule(self):
        self.client.force_login(self.teacher_user)
        response = self.client.patch(
            reverse("quiz_app:api_teacher_quiz_detail", args=[self.other_quiz.pk]),
            data=json.dumps({"title": "Taken over"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 404)
        response = self.client.post(
            reverse("quiz_app:api_teacher_quiz_status", args=[self.other_quiz.pk]),
            data=json.dumps({"status": "draft"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 404)
        response = self.client.post(
            reverse("quiz_app:api_teacher_quiz_results_release", args=[self.other_quiz.pk]),
            data="{}",
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 404)

    def test_wrong_role_cannot_mutate_assessments(self):
        self.client.force_login(self.student_user)
        response = self.client.post(
            reverse("quiz_app:api_teacher_quizzes"),
            data=json.dumps({"title": "Student quiz", "subject": self.subject.pk, "teacher": self.teacher.pk}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 403)

    def test_published_quiz_requires_a_question(self):
        self.client.force_login(self.teacher_user)
        response = self.client.post(
            reverse("quiz_app:api_teacher_quiz_status", args=[self.quiz.pk]),
            data=json.dumps({"status": "published"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["code"], "QUIZ_NO_QUESTIONS")
        Question.objects.create(
            quiz=self.quiz, question_text="Ready", question_type="essay", marks=2, school=self.school_a,
        )
        self.quiz.classes.add(self.class_a)
        response = self.client.post(
            reverse("quiz_app:api_teacher_quiz_status", args=[self.quiz.pk]),
            data=json.dumps({"status": "published"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.status, "published")

    def test_quiz_patch_cannot_publish(self):
        self.client.force_login(self.teacher_user)
        question = Question.objects.create(
            quiz=self.quiz,
            question_text="A valid essay question",
            question_type="essay",
            marks=2,
            school=self.school_a,
        )
        self.quiz.classes.add(self.class_a)
        self.assertTrue(question.is_valid())

        response = self.client.patch(
            reverse("quiz_app:api_teacher_quiz_detail", args=[self.quiz.pk]),
            data=json.dumps({"status": "published"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.status, "draft")

    def test_publishing_rejects_invalid_questions_and_lists_their_numbers(self):
        self.client.force_login(self.teacher_user)
        Question.objects.create(
            quiz=self.quiz,
            question_text="A valid essay question",
            question_type="essay",
            marks=2,
            order=1,
            school=self.school_a,
        )
        invalid_question = Question.objects.create(
            quiz=self.quiz,
            question_text="Choose an answer",
            question_type="multiple_choice",
            marks=1,
            order=2,
            school=self.school_a,
        )
        AnswerChoice.objects.create(
            question=invalid_question,
            choice_text="First",
            is_correct=False,
            school=self.school_a,
        )
        AnswerChoice.objects.create(
            question=invalid_question,
            choice_text="Second",
            is_correct=False,
            school=self.school_a,
        )
        self.quiz.classes.add(self.class_a)

        response = self.client.post(
            reverse("quiz_app:api_teacher_quiz_status", args=[self.quiz.pk]),
            data=json.dumps({"status": "published"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["code"], "QUESTION_INVALID")
        self.assertIn("Question 2", response.json()["message"])
        self.assertIn("Question 2", response.json()["fields"]["questions"][0])
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.status, "draft")

    def test_text_question_validity_accepts_configured_answer_keys(self):
        questions = [
            Question.objects.create(
                quiz=self.quiz,
                question_text="A short answer",
                question_type="short_answer",
                config={"accepted_answers": ["answer"]},
                school=self.school_a,
            ),
            Question.objects.create(
                quiz=self.quiz,
                question_text="Fill the blank",
                question_type="fill_blank",
                config={"blanks": [["answer"]]},
                school=self.school_a,
            ),
            Question.objects.create(
                quiz=self.quiz,
                question_text="Match the pairs",
                question_type="matching",
                config={
                    "pairs": [
                        {
                            "id": "p1",
                            "left_id": "l1",
                            "right_id": "r1",
                            "left": "A",
                            "right": "1",
                        },
                        {
                            "id": "p2",
                            "left_id": "l2",
                            "right_id": "r2",
                            "left": "B",
                            "right": "2",
                        },
                    ]
                },
                school=self.school_a,
            ),
            Question.objects.create(
                quiz=self.quiz,
                question_text="Order the items",
                question_type="ordering",
                config={"items": ["First", "Second"], "item_ids": ["one", "two"]},
                school=self.school_a,
            ),
        ]

        self.assertTrue(all(question.is_valid() for question in questions))

    def test_import_reports_row_errors_and_partial_success(self):
        self.client.force_login(self.teacher_user)
        content = b"question_text,question_type,marks\nValid essay,essay,2\n,essay,1\n"
        response = self.client.post(
            reverse("quiz_app:api_teacher_question_import", args=[self.quiz.pk]),
            {
                "import_file": SimpleUploadedFile("questions.csv", content, content_type="text/csv"),
                "dry_run": "true",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["summary"], {"total": 2, "valid": 1, "invalid": 1})
        response = self.client.post(
            reverse("quiz_app:api_teacher_question_import", args=[self.quiz.pk]),
            {
                "import_file": SimpleUploadedFile("questions.csv", content, content_type="text/csv"),
                "skip_invalid": "true",
            },
        )
        self.assertEqual(response.status_code, 200, response.content)
        payload = response.json()
        self.assertEqual(payload["imported"], 1)
        self.assertTrue(payload["partial_success"])
        self.assertTrue(payload["errors"])
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.total_marks, 2)

    def test_question_import_dry_run_reports_row_fields_without_creating_questions(self):
        self.client.force_login(self.teacher_user)
        upload = SimpleUploadedFile(
            "questions.csv",
            (
                b"question_text,question_type,marks,difficulty,correct_answer\n"
                b"Explain gravity,essay,3,medium,\n"
                b"Unsupported prompt,not_a_type,1,easy,\n"
                b"Order the steps,ordering,2,medium,Plan; Build; Test\n"
            ),
            content_type="text/csv",
        )

        response = self.client.post(
            reverse("quiz_app:api_teacher_question_import", args=[self.quiz.pk]),
            {"import_file": upload, "dry_run": "true"},
        )

        self.assertEqual(response.status_code, 200, response.content)
        payload = response.json()
        self.assertEqual(payload["summary"], {"total": 3, "valid": 2, "invalid": 1})
        self.assertEqual(
            [(row["row"], row["status"]) for row in payload["rows"]],
            [(2, "valid"), (3, "invalid"), (4, "valid")],
        )
        self.assertEqual(payload["rows"][1]["errors"][0]["field"], "question_type")
        self.assertEqual(self.quiz.questions.count(), 0)

    def test_question_import_requires_skip_confirmation_and_skips_only_invalid_rows(self):
        self.client.force_login(self.teacher_user)
        csv_content = (
            b"question_text,question_type,marks,difficulty,correct_answer\n"
            b"Valid essay,essay,2,medium,\n"
            b"Invalid type,not_a_type,1,easy,\n"
        )
        response = self.client.post(
            reverse("quiz_app:api_teacher_question_import", args=[self.quiz.pk]),
            {"import_file": SimpleUploadedFile("questions.csv", csv_content, content_type="text/csv")},
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["code"], "INVALID_IMPORT_ROWS")
        self.assertEqual(self.quiz.questions.count(), 0)

        response = self.client.post(
            reverse("quiz_app:api_teacher_question_import", args=[self.quiz.pk]),
            {
                "import_file": SimpleUploadedFile("questions.csv", csv_content, content_type="text/csv"),
                "skip_invalid": "true",
            },
        )
        self.assertEqual(response.status_code, 200, response.content)
        payload = response.json()
        self.assertEqual(payload["imported"], 1)
        self.assertEqual(payload["skipped"], 1)
        self.assertEqual(self.quiz.questions.count(), 1)
        self.assertEqual(payload["rows"][1]["status"], "invalid")

    def test_question_import_validates_matching_and_blank_rows_before_write(self):
        self.client.force_login(self.teacher_user)
        upload = SimpleUploadedFile(
            "questions.csv",
            (
                b"question_text,question_type,marks,difficulty,correct_answer\n"
                b"Match each item,matching,2,medium,Cat=Mammal; Rose=Flower\n"
                b"The sky is _____,fill_blank,1,easy,blue|azure\n"
                b"Missing marker,fill_blank,1,easy,green\n"
            ),
            content_type="text/csv",
        )

        response = self.client.post(
            reverse("quiz_app:api_teacher_question_import", args=[self.quiz.pk]),
            {"import_file": upload, "dry_run": "true"},
        )

        self.assertEqual(response.status_code, 200, response.content)
        payload = response.json()
        self.assertEqual(payload["summary"], {"total": 3, "valid": 2, "invalid": 1})
        self.assertEqual(payload["rows"][2]["errors"][0]["field"], "question_text")
        self.assertEqual(self.quiz.questions.count(), 0)

    def test_question_import_creates_every_supported_question_type(self):
        self.client.force_login(self.teacher_user)
        upload = SimpleUploadedFile(
            "questions.csv",
            (
                b"question_text,question_type,marks,difficulty,correct_answer,choice1,choice2\n"
                b"Pick the answer,multiple_choice,1,easy,2,Wrong,Right\n"
                b"The Earth orbits the Sun.,true_false,1,easy,false,,\n"
                b"Largest planet,short_answer,1,medium,Jupiter|JOVE,,\n"
                b"The sky is _____,fill_blank,1,easy,blue|azure,,\n"
                b"Match each item,matching,2,medium,Cat=Mammal; Rose=Flower,,\n"
                b"Order the steps,ordering,2,medium,Plan; Build; Test,,\n"
                b"Explain your reasoning,essay,5,hard,,,\n"
            ),
            content_type="text/csv",
        )

        response = self.client.post(
            reverse("quiz_app:api_teacher_question_import", args=[self.quiz.pk]),
            {"import_file": upload},
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["imported"], 7)
        questions = list(self.quiz.questions.order_by("order"))
        self.assertEqual(
            [question.question_type for question in questions],
            ["multiple_choice", "true_false", "short_answer", "fill_blank", "matching", "ordering", "essay"],
        )
        self.assertEqual(
            [choice.choice_text for choice in questions[0].answer_choices.order_by("order")],
            ["Wrong", "Right"],
        )
        self.assertEqual(questions[0].config["allow_multiple"], False)
        self.assertEqual(questions[1].answer_choices.get(is_correct=True).choice_text, "False")
        self.assertEqual(questions[2].config["accepted_answers"], ["Jupiter", "JOVE"])
        self.assertEqual(questions[3].config["blanks"], [["blue", "azure"]])
        self.assertEqual(len(questions[4].config["pairs"]), 2)
        self.assertEqual(questions[5].config["items"], ["Plan", "Build", "Test"])

    def test_question_import_previews_xlsx(self):
        from openpyxl import Workbook

        workbook = Workbook()
        sheet = workbook.active
        sheet.append(["question_text", "question_type", "marks", "difficulty", "correct_answer"])
        sheet.append(["Explain gravity", "essay", 3, "medium", ""])
        output = BytesIO()
        workbook.save(output)
        workbook.close()
        self.client.force_login(self.teacher_user)

        response = self.client.post(
            reverse("quiz_app:api_teacher_question_import", args=[self.quiz.pk]),
            {
                "import_file": SimpleUploadedFile(
                    "questions.xlsx",
                    output.getvalue(),
                    content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                ),
                "dry_run": "true",
            },
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["summary"], {"total": 1, "valid": 1, "invalid": 0})
        self.assertEqual(self.quiz.questions.count(), 0)

    def test_question_import_enforces_file_type_and_size_limits(self):
        self.client.force_login(self.teacher_user)
        endpoint = reverse("quiz_app:api_teacher_question_import", args=[self.quiz.pk])

        unsupported = self.client.post(
            endpoint,
            {"import_file": SimpleUploadedFile("questions.xls", b"legacy", content_type="application/vnd.ms-excel"),
             "dry_run": "true"},
        )
        self.assertEqual(unsupported.status_code, 400)
        self.assertIn("CSV or XLSX", unsupported.json()["fields"]["import_file"][0])

        oversized = self.client.post(
            endpoint,
            {"import_file": SimpleUploadedFile("large.csv", b"x" * (5 * 1024 * 1024 + 1), content_type="text/csv")},
        )
        self.assertEqual(oversized.status_code, 413)
        self.assertEqual(self.quiz.questions.count(), 0)

    def test_question_import_respects_quiz_ownership_and_school_scope(self):
        self.client.force_login(self.teacher_user)
        endpoint = reverse("quiz_app:api_teacher_question_import", args=[self.other_quiz.pk])
        payload = {
            "import_file": SimpleUploadedFile(
                "questions.csv",
                b"question_text,question_type\nUnauthorized,essay\n",
                content_type="text/csv",
            ),
            "dry_run": "true",
        }
        response = self.client.post(endpoint, payload)
        self.assertEqual(response.status_code, 404)

        self.client.force_login(self.admin)
        cross_school = self.client.post(
            reverse("quiz_app:api_teacher_question_import", args=[self.beta_quiz.pk]),
            {
                "import_file": SimpleUploadedFile(
                    "questions.csv",
                    b"question_text,question_type\nCross school,essay\n",
                    content_type="text/csv",
                ),
                "dry_run": "true",
            },
        )
        self.assertEqual(cross_school.status_code, 404)

    def test_grading_cannot_exceed_question_marks(self):
        question = Question.objects.create(
            quiz=self.quiz, question_text="Essay", question_type="essay", marks=4, school=self.school_a,
        )
        attempt = QuizAttempt.objects.create(
            quiz=self.quiz, student=self.student, school=self.school_a,
            attempt_number=1, is_submitted=True,
        )
        response_obj = QuizResponse.objects.create(
            attempt=attempt, question=question, school=self.school_a, text_answer="Answer",
        )
        self.client.force_login(self.teacher_user)
        response = self.client.post(
            reverse("quiz_app:api_teacher_response_grade", args=[response_obj.pk]),
            data=json.dumps({"marks_awarded": 9, "grading_notes": "Too high"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)
        response_obj.refresh_from_db()
        self.assertFalse(response_obj.is_graded)
        response = self.client.post(
            reverse("quiz_app:api_teacher_response_grade", args=[response_obj.pk]),
            data=json.dumps({"marks_awarded": 3, "grading_notes": "Good"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        response_obj.refresh_from_db()
        self.assertEqual(response_obj.marks_awarded, 3)

    def test_regrade_updates_auto_scores_and_preserves_overridden_responses(self):
        question = Question.objects.create(
            quiz=self.quiz,
            question_text="Select the correct result",
            question_type="multiple_choice",
            marks=2,
            school=self.school_a,
            config={"allow_multiple": False},
        )
        correct_choice = AnswerChoice.objects.create(
            question=question,
            choice_text="First",
            is_correct=True,
            school=self.school_a,
        )
        other_choice = AnswerChoice.objects.create(
            question=question,
            choice_text="Second",
            is_correct=False,
            school=self.school_a,
        )
        self.quiz.calculate_total_marks()
        automatic_attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school_a,
            attempt_number=1,
            is_submitted=True,
        )
        automatic_attempt.capture_configuration()
        automatic_response = QuizResponse.objects.create(
            attempt=automatic_attempt,
            question=question,
            selected_choice=correct_choice,
            school=self.school_a,
        )
        automatic_attempt.calculate_score()
        self.assertEqual(automatic_attempt.score, 2)

        overridden_attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school_a,
            attempt_number=2,
            is_submitted=True,
        )
        overridden_attempt.capture_configuration()
        overridden_response = QuizResponse.objects.create(
            attempt=overridden_attempt,
            question=question,
            selected_choice=other_choice,
            school=self.school_a,
        )
        overridden_attempt.calculate_score()
        in_progress_attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school_a,
            attempt_number=3,
        )
        in_progress_attempt.capture_configuration()
        in_progress_response = QuizResponse.objects.create(
            attempt=in_progress_attempt,
            question=question,
            selected_choice=correct_choice,
            school=self.school_a,
        )
        in_progress_attempt.calculate_score()
        self.client.force_login(self.teacher_user)
        grade_response = self.client.post(
            reverse("quiz_app:api_teacher_response_grade", args=[overridden_response.pk]),
            data=json.dumps({"marks_awarded": 0.5, "grading_notes": "Teacher override"}),
            content_type="application/json",
        )
        self.assertEqual(grade_response.status_code, 200, grade_response.content)

        detail = self.client.get(
            reverse("quiz_app:api_teacher_grading_detail", args=[automatic_attempt.pk]),
            {"include_auto": "1"},
        )
        self.assertEqual(detail.status_code, 200, detail.content)
        auto_data = detail.json()["responses"][0]
        self.assertEqual(auto_data["auto_marks_awarded"], 2)
        self.assertFalse(auto_data["overridden"])
        override_detail = self.client.get(
            reverse("quiz_app:api_teacher_grading_detail", args=[overridden_attempt.pk]),
            {"include_auto": "1"},
        )
        self.assertEqual(override_detail.status_code, 200, override_detail.content)
        override_data = override_detail.json()["responses"][0]
        self.assertEqual(override_data["auto_marks_awarded"], 0)
        self.assertEqual(override_data["marks_awarded"], 0.5)
        self.assertTrue(override_data["overridden"])

        regrade_url = reverse(
            "quiz_app:api_teacher_question_regrade",
            args=[self.quiz.pk, question.pk],
        )
        key_payload = {
            "choices": [
                {"id": correct_choice.pk, "text": "First", "is_correct": False},
                {"id": other_choice.pk, "text": "Second", "is_correct": True},
            ],
            "config": {"allow_multiple": False},
        }
        unconfirmed = self.client.post(
            regrade_url,
            data=json.dumps({"new_key_payload": key_payload}),
            content_type="application/json",
        )
        self.assertEqual(unconfirmed.status_code, 400)
        automatic_response.refresh_from_db()
        self.assertEqual(automatic_response.marks_awarded, 2)

        regraded = self.client.post(
            regrade_url,
            data=json.dumps({"confirmed": True, "new_key_payload": key_payload}),
            content_type="application/json",
        )
        self.assertEqual(regraded.status_code, 200, regraded.content)
        automatic_response.refresh_from_db()
        overridden_response.refresh_from_db()
        automatic_attempt.refresh_from_db()
        overridden_attempt.refresh_from_db()
        in_progress_response.refresh_from_db()
        in_progress_attempt.refresh_from_db()

        self.assertEqual(automatic_response.marks_awarded, 0)
        self.assertEqual(automatic_attempt.score, 0)
        self.assertEqual(overridden_response.marks_awarded, 0.5)
        self.assertTrue(overridden_response.is_graded)
        self.assertEqual(overridden_attempt.score, 0.5)
        self.assertEqual(in_progress_response.marks_awarded, 0)
        self.assertEqual(in_progress_attempt.score, 0)
        self.assertFalse(
            in_progress_attempt.configuration_snapshot["questions"][str(question.pk)]["choices"][
                str(correct_choice.pk)
            ]["is_correct"]
        )
        self.assertEqual(automatic_response.grading_history[-1]["action"], "regrade")
        self.assertEqual(overridden_response.grading_history[-1]["action"], "regrade")
        self.assertTrue(overridden_response.grading_history[-1]["overridden"])

    def test_legacy_assessment_posts_are_gone(self):
        self.client.force_login(self.admin)
        response = self.client.post(reverse("quiz_app:quiz_create"), data={})
        self.assertEqual(response.status_code, 410)
        self.assertEqual(response.json()["code"], "LEGACY_ENDPOINT_GONE")
        response = self.client.post(reverse("quiz_app:question_create", args=[self.quiz.pk]), data={})
        self.assertEqual(response.status_code, 410)

    def test_legacy_teacher_page_urls_redirect_to_working_react_routes(self):
        question = Question.objects.create(
            quiz=self.quiz,
            question_text="Redirect check",
            question_type="essay",
            marks=1,
            school=self.school_a,
        )
        attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school_a,
            attempt_number=1,
            is_submitted=True,
            is_completed=True,
        )
        response_obj = QuizResponse.objects.create(
            attempt=attempt, question=question, school=self.school_a
        )
        self.client.force_login(self.teacher_user)
        legacy_urls = [
            reverse("quiz_app:teacher_dashboard"),
            reverse("quiz_app:teacher_profile"),
            reverse("quiz_app:quiz_list"),
            reverse("quiz_app:quiz_create"),
            reverse("quiz_app:quiz_edit", args=[self.quiz.pk]),
            reverse("quiz_app:quiz_delete", args=[self.quiz.pk]),
            reverse("quiz_app:quiz_detail", args=[self.quiz.pk]),
            reverse("quiz_app:quiz_update_status", args=[self.quiz.pk]),
            reverse("quiz_app:get_terms_for_academic_year"),
            reverse("quiz_app:question_list", args=[self.quiz.pk]),
            reverse("quiz_app:question_create", args=[self.quiz.pk]),
            reverse("quiz_app:question_edit", args=[self.quiz.pk, question.pk]),
            reverse("quiz_app:question_delete", args=[self.quiz.pk, question.pk]),
            reverse("quiz_app:question_duplicate", args=[self.quiz.pk, question.pk]),
            reverse("quiz_app:question_reorder", args=[self.quiz.pk]),
            reverse("quiz_app:question_bulk_import", args=[self.quiz.pk]),
            reverse("quiz_app:question_bulk_delete", args=[self.quiz.pk]),
            reverse("quiz_app:quiz_assignment_overview"),
            reverse("quiz_app:quiz_assignment_list", args=[self.quiz.pk]),
            reverse("quiz_app:quiz_assignment_create", args=[self.quiz.pk]),
            reverse("quiz_app:quiz_assignment_delete", args=[self.quiz.pk, self.class_a.pk]),
            reverse("quiz_app:quiz_assignment_bulk_delete", args=[self.quiz.pk]),
            reverse("quiz_app:quiz_grading_list"),
            reverse("quiz_app:quiz_attempt_grading", args=[attempt.pk]),
            reverse("quiz_app:quiz_response_grade", args=[response_obj.pk]),
            reverse("quiz_app:quiz_attempt_bulk_grade", args=[attempt.pk]),
            reverse("quiz_app:quiz_results_list"),
            reverse("quiz_app:quiz_result_detail", args=[attempt.pk]),
            reverse("quiz_app:quiz_result_print", args=[attempt.pk]),
            reverse("quiz_app:quiz_results_bulk_print"),
            reverse("quiz_app:quiz_results_export"),
        ]

        for legacy_url in legacy_urls:
            with self.subTest(legacy_url=legacy_url):
                redirect_response = self.client.get(legacy_url)
                self.assertEqual(redirect_response.status_code, 302)
                self.assertTrue(redirect_response.url.startswith("/app/teacher/"))
                target_response = self.client.get(redirect_response.url)
                self.assertEqual(target_response.status_code, 200)
                self.assertContains(target_response, '<div id="root"></div>', html=False)

    def test_quiz_creation_defaults_academic_year_and_term(self):
        from .models import Term
        term = Term.objects.create(
            academic_year=self.year,
            term_number=1,
            start_date="2026-01-01",
            end_date="2026-04-30",
            school=self.school_a,
        )
        self.school_a.current_academic_year = self.year
        self.school_a.current_term = term
        self.school_a.save(update_fields=["current_academic_year", "current_term"])

        self.client.force_login(self.teacher_user)
        response = self.client.post(
            reverse("quiz_app:api_teacher_quizzes"),
            data=json.dumps({
                "title": "Defaulted Year Quiz",
                "subject_id": self.subject.pk,
                "status": "published",
            }),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201)
        quiz_id = response.json()["quiz_id"]
        created_quiz = Quiz.objects.get(pk=quiz_id)
        self.assertEqual(created_quiz.academic_year, self.year)
        self.assertEqual(created_quiz.term, term)
        self.assertEqual(created_quiz.status, "draft")

    def test_publish_refusal_validations(self):
        self.client.force_login(self.teacher_user)
        # 1. Refuse publish when no questions
        response = self.client.post(
            reverse("quiz_app:api_teacher_quiz_status", args=[self.quiz.pk]),
            data=json.dumps({"status": "published"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["code"], "QUIZ_NO_QUESTIONS")
        self.assertIn("questions", response.json().get("fields", {}))

        # Add question
        Question.objects.create(
            quiz=self.quiz, question_text="Q1", question_type="essay", marks=10, school=self.school_a,
        )
        self.quiz.classes.add(self.class_a)

        # 2. Refuse publish when available_until <= available_from
        self.quiz.available_from = "2026-11-20T10:00:00Z"
        self.quiz.available_until = "2026-11-19T10:00:00Z"
        self.quiz.save()
        response = self.client.post(
            reverse("quiz_app:api_teacher_quiz_status", args=[self.quiz.pk]),
            data=json.dumps({"status": "published"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["code"], "INVALID_AVAILABILITY_DATES")
        self.assertIn("available_until", response.json().get("fields", {}))

        # 3. Valid dates publish succeeds
        self.quiz.available_until = "2026-11-21T10:00:00Z"
        self.quiz.save()
        response = self.client.post(
            reverse("quiz_app:api_teacher_quiz_status", args=[self.quiz.pk]),
            data=json.dumps({"status": "published"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.status, "published")

    def test_pass_percentage_and_marks_sync(self):
        self.client.force_login(self.teacher_user)
        Question.objects.create(
            quiz=self.quiz, question_text="Q1", question_type="essay", marks=40, school=self.school_a,
        )
        self.quiz.calculate_total_marks()
        self.assertEqual(self.quiz.total_marks, 40)

        # Set pass_percentage to 50%
        response = self.client.patch(
            reverse("quiz_app:api_teacher_quiz_detail", args=[self.quiz.pk]),
            data=json.dumps({"pass_percentage": 50}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.pass_percentage, 50.0)
        self.assertEqual(self.quiz.passing_marks, 20)

        # Add another 40 mark question -> total_marks becomes 80
        Question.objects.create(
            quiz=self.quiz, question_text="Q2", question_type="essay", marks=40, school=self.school_a,
        )
        self.quiz.calculate_total_marks()
        self.quiz.refresh_from_db()
        self.assertEqual(self.quiz.total_marks, 80)
        # Passing marks automatically syncs to 50% of 80 = 40!
        self.assertEqual(self.quiz.passing_marks, 40)

    def test_pass_mark_stays_consistent_when_questions_are_added_edited_and_removed(self):
        self.client.force_login(self.teacher_user)
        self.quiz.total_marks = 20
        self.quiz.pass_percentage = 37.5
        self.quiz.passing_marks = 8
        self.quiz.save(update_fields=["total_marks", "pass_percentage", "passing_marks"])

        endpoint = reverse("quiz_app:api_teacher_questions", args=[self.quiz.pk])
        first = self.client.post(
            endpoint,
            data=json.dumps({"question_text": "First", "question_type": "essay", "marks": 8}),
            content_type="application/json",
        )
        self.assertEqual(first.status_code, 201, first.content)
        second = self.client.post(
            endpoint,
            data=json.dumps({"question_text": "Second", "question_type": "essay", "marks": 8}),
            content_type="application/json",
        )
        self.assertEqual(second.status_code, 201, second.content)
        self.quiz.refresh_from_db()
        self.assertEqual((self.quiz.total_marks, self.quiz.passing_marks), (16, 6))

        question_url = reverse(
            "quiz_app:api_teacher_question_detail",
            args=[self.quiz.pk, first.json()["question_id"]],
        )
        edited = self.client.patch(
            question_url,
            data=json.dumps({"question_text": "First edited", "marks": 4}),
            content_type="application/json",
        )
        self.assertEqual(edited.status_code, 200, edited.content)
        self.quiz.refresh_from_db()
        self.assertEqual((self.quiz.total_marks, self.quiz.passing_marks), (12, 5))

        removed = self.client.delete(
            reverse(
                "quiz_app:api_teacher_question_detail",
                args=[self.quiz.pk, second.json()["question_id"]],
            )
        )
        self.assertEqual(removed.status_code, 200, removed.content)
        self.quiz.refresh_from_db()
        self.assertEqual((self.quiz.total_marks, self.quiz.passing_marks), (4, 2))
        self.assertEqual(self.quiz.pass_percentage, 37.5)

    def test_publish_requires_nonempty_sections_and_all_questions_sectioned(self):
        self.client.force_login(self.teacher_user)
        self.quiz.classes.add(self.class_a)
        section = QuizSection.objects.create(
            quiz=self.quiz, school=self.school_a, title="Part A", order=1
        )
        endpoint = reverse("quiz_app:api_teacher_quiz_status", args=[self.quiz.pk])

        empty_section_response = self.client.post(
            endpoint,
            data=json.dumps({"status": "published"}),
            content_type="application/json",
        )
        self.assertEqual(empty_section_response.status_code, 409)
        self.assertEqual(empty_section_response.json()["code"], "SECTION_EMPTY")
        self.assertIn("Part A", empty_section_response.json()["message"])

        Question.objects.create(
            quiz=self.quiz,
            section=section,
            question_text="Section question",
            question_type="essay",
            marks=2,
            school=self.school_a,
        )
        unsectioned_question = Question.objects.create(
            quiz=self.quiz,
            question_text="Unsectioned question",
            question_type="essay",
            marks=2,
            school=self.school_a,
        )
        unsectioned_response = self.client.post(
            endpoint,
            data=json.dumps({"status": "published"}),
            content_type="application/json",
        )
        self.assertEqual(unsectioned_response.status_code, 409)
        self.assertEqual(unsectioned_response.json()["code"], "QUESTION_UNSECTIONED")
        self.assertIn("1 question", unsectioned_response.json()["message"])

        unsectioned_question.section = section
        unsectioned_question.save(update_fields=["section"])
        published = self.client.post(
            endpoint,
            data=json.dumps({"status": "published"}),
            content_type="application/json",
        )
        self.assertEqual(published.status_code, 200, published.content)

    def test_unsubmitted_attempt_prevents_deletion_without_inflating_submitted_count(self):
        self.client.force_login(self.teacher_user)
        QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school_a,
            attempt_number=1,
        )

        detail = self.client.get(
            reverse("quiz_app:api_teacher_quiz_detail", args=[self.quiz.pk])
        )
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["total_attempts"], 0)
        self.assertTrue(detail.json()["has_attempts"])

        quiz_list = self.client.get(reverse("quiz_app:api_teacher_quizzes"))
        self.assertEqual(quiz_list.status_code, 200)
        self.assertEqual(quiz_list.json()["results"][0]["total_attempts"], 0)
        self.assertTrue(quiz_list.json()["results"][0]["has_attempts"])

        deleted = self.client.delete(
            reverse("quiz_app:api_teacher_quiz_detail", args=[self.quiz.pk])
        )
        self.assertEqual(deleted.status_code, 409)
        self.assertEqual(deleted.json()["code"], "QUIZ_HAS_ATTEMPTS")

    def test_publish_invalid_time_limit_has_a_field_error_code(self):
        from .services.assessment_management import AssessmentConflict, update_quiz_status

        self.client.force_login(self.teacher_user)
        Question.objects.create(
            quiz=self.quiz, question_text="Q1", question_type="essay", marks=10, school=self.school_a,
        )
        self.quiz.classes.add(self.class_a)
        self.quiz.time_limit = -1
        with self.assertRaises(AssessmentConflict) as raised:
            update_quiz_status(self.quiz, "published")
        self.assertEqual(raised.exception.code, "INVALID_TIME_LIMIT")
        self.assertIn("time_limit", raised.exception.fields)

    def test_delayed_results_are_hidden_until_teacher_releases_them(self):
        self.quiz.status = "published"
        self.quiz.show_results_immediately = False
        self.quiz.allow_review = True
        self.quiz.classes.add(self.class_a)
        self.quiz.save()
        Question.objects.create(
            quiz=self.quiz, question_text="Q1", question_type="essay", marks=10, school=self.school_a,
        )
        attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school_a,
            attempt_number=1,
            is_submitted=True,
            is_completed=True,
            score=7,
            configuration_snapshot={
                "quiz": {
                    "show_results_immediately": False,
                    "show_correct_answers": False,
                    "allow_review": True,
                    "total_marks": 10,
                    "passing_marks": 5,
                },
                "questions": {},
                "sections": [],
            },
        )

        self.client.force_login(self.student_user)
        response = self.client.get(
            reverse("quiz_app:api_student_quiz_result", args=[attempt.pk])
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["code"], "RESULTS_NOT_RELEASED")

        history = self.client.get(reverse("quiz_app:api_student_attempts")).json()
        self.assertIsNone(history["attempts"][0]["score"])
        self.assertFalse(history["attempts"][0]["results_available"])

        self.client.force_login(self.teacher_user)
        released = self.client.post(
            reverse("quiz_app:api_teacher_quiz_results_release", args=[self.quiz.pk]),
            data="{}",
            content_type="application/json",
        )
        self.assertEqual(released.status_code, 200)
        self.assertTrue(released.json()["results_released_at"])

        self.client.force_login(self.student_user)
        response = self.client.get(
            reverse("quiz_app:api_student_quiz_result", args=[attempt.pk])
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["score"], 7)
        self.assertTrue(response.json()["results_available"])

    def test_student_result_reports_pending_manual_marks_with_tenant_scope(self):
        self.quiz.show_results_immediately = True
        self.quiz.allow_review = True
        self.quiz.total_marks = 5
        self.quiz.save()
        question = Question.objects.create(
            quiz=self.quiz,
            question_text="Explain your answer",
            question_type="essay",
            marks=5,
            school=self.school_a,
        )
        snapshot = {
            "quiz": {
                "show_results_immediately": True,
                "show_correct_answers": False,
                "allow_review": True,
                "total_marks": 5,
                "passing_marks": 3,
            },
            "questions": {
                str(question.pk): {
                    "question_type": "essay",
                    "marks": 5,
                    "config": {"rubric": ""},
                },
            },
            "sections": [],
        }
        pending_attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school_a,
            attempt_number=1,
            is_submitted=True,
            is_completed=True,
            score=0,
            configuration_snapshot=snapshot,
        )
        QuizResponse.objects.create(
            attempt=pending_attempt,
            question=question,
            school=self.school_a,
            text_answer="An ungraded explanation",
        )

        self.client.force_login(self.student_user)
        pending_result = self.client.get(
            reverse("quiz_app:api_student_quiz_result", args=[pending_attempt.pk])
        )
        self.assertEqual(pending_result.status_code, 200)
        self.assertTrue(pending_result.json()["has_pending_marking"])
        self.assertTrue(pending_result.json()["questions"][0]["is_pending_marking"])

        foreign_question = Question.objects.create(
            quiz=self.beta_quiz,
            question_text="Foreign essay",
            question_type="essay",
            marks=5,
            school=self.school_b,
        )
        foreign_response_attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school_a,
            attempt_number=2,
            is_submitted=True,
            is_completed=True,
            configuration_snapshot=snapshot,
        )
        QuizResponse.objects.create(
            attempt=foreign_response_attempt,
            question=foreign_question,
            school=self.school_b,
            text_answer="A foreign response",
        )
        tenant_scoped_result = self.client.get(
            reverse("quiz_app:api_student_quiz_result", args=[foreign_response_attempt.pk])
        )
        self.assertEqual(tenant_scoped_result.status_code, 200)
        self.assertFalse(tenant_scoped_result.json()["has_pending_marking"])
        self.assertFalse(tenant_scoped_result.json()["questions"][0]["is_pending_marking"])

    def test_delayed_results_become_available_when_manual_grading_is_complete(self):
        self.quiz.status = "published"
        self.quiz.show_results_immediately = False
        self.quiz.allow_review = True
        self.quiz.total_marks = 20
        self.quiz.classes.add(self.class_a)
        self.quiz.save()
        first_question = Question.objects.create(
            quiz=self.quiz,
            question_text="Explain the first point",
            question_type="essay",
            marks=10,
            school=self.school_a,
        )
        second_question = Question.objects.create(
            quiz=self.quiz,
            question_text="Explain the second point",
            question_type="essay",
            marks=10,
            school=self.school_a,
        )
        attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school_a,
            attempt_number=1,
            is_submitted=True,
            is_completed=True,
            configuration_snapshot={
                "quiz": {
                    "show_results_immediately": False,
                    "show_correct_answers": False,
                    "allow_review": True,
                    "total_marks": 20,
                    "passing_marks": 10,
                },
                "questions": {
                    str(first_question.pk): {
                        "question_type": "essay",
                        "marks": 10,
                        "config": {"rubric": ""},
                    },
                    str(second_question.pk): {
                        "question_type": "essay",
                        "marks": 10,
                        "config": {"rubric": ""},
                    },
                },
                "sections": [],
            },
        )
        first_response = QuizResponse.objects.create(
            attempt=attempt,
            question=first_question,
            school=self.school_a,
            text_answer="My first explanation",
        )
        second_response = QuizResponse.objects.create(
            attempt=attempt,
            question=second_question,
            school=self.school_a,
            text_answer="My second explanation",
        )

        self.client.force_login(self.student_user)
        result_url = reverse("quiz_app:api_student_quiz_result", args=[attempt.pk])
        hidden_result = self.client.get(result_url)
        self.assertEqual(hidden_result.status_code, 403)
        history = self.client.get(reverse("quiz_app:api_student_attempts")).json()
        self.assertFalse(history["attempts"][0]["results_available"])

        self.client.force_login(self.teacher_user)
        graded = self.client.post(
            reverse("quiz_app:api_teacher_response_grade", args=[first_response.pk]),
            data=json.dumps({"marks_awarded": 6, "grading_notes": "Good explanation"}),
            content_type="application/json",
        )
        self.assertEqual(graded.status_code, 200)
        self.assertFalse(graded.json()["all_graded"])

        self.client.force_login(self.student_user)
        history = self.client.get(reverse("quiz_app:api_student_attempts")).json()
        self.assertFalse(history["attempts"][0]["results_available"])
        still_hidden = self.client.get(result_url)
        self.assertEqual(still_hidden.status_code, 403)

        self.client.force_login(self.teacher_user)
        final_grade = self.client.post(
            reverse("quiz_app:api_teacher_response_grade", args=[second_response.pk]),
            data=json.dumps({"marks_awarded": 4, "grading_notes": "Good explanation"}),
            content_type="application/json",
        )
        self.assertEqual(final_grade.status_code, 200)
        self.assertTrue(final_grade.json()["all_graded"])

        self.client.force_login(self.student_user)
        history = self.client.get(reverse("quiz_app:api_student_attempts")).json()
        self.assertTrue(history["attempts"][0]["results_available"])
        self.assertEqual(history["attempts"][0]["score"], 10)
        visible_result = self.client.get(result_url)
        self.assertEqual(visible_result.status_code, 200)
        self.assertEqual(visible_result.json()["score"], 10)

    def test_delayed_results_remain_hidden_for_fully_graded_objective_attempts(self):
        self.quiz.status = "published"
        self.quiz.show_results_immediately = False
        self.quiz.classes.add(self.class_a)
        self.quiz.save()
        question = Question.objects.create(
            quiz=self.quiz,
            question_text="Choose an answer",
            question_type="multiple_choice",
            marks=1,
            school=self.school_a,
        )
        attempt = QuizAttempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            school=self.school_a,
            attempt_number=1,
            is_submitted=True,
            is_completed=True,
            is_graded=True,
            configuration_snapshot={
                "quiz": {"show_results_immediately": False},
                "questions": {
                    str(question.pk): {
                        "question_type": "multiple_choice",
                        "choices": {"1": {"is_correct": True, "text": "Option"}},
                    },
                },
            },
        )
        QuizResponse.objects.create(
            attempt=attempt,
            question=question,
            school=self.school_a,
            is_graded=True,
        )

        self.client.force_login(self.student_user)
        response = self.client.get(
            reverse("quiz_app:api_student_quiz_result", args=[attempt.pk])
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["code"], "RESULTS_NOT_RELEASED")

    def test_save_question_marks_validation(self):
        self.client.force_login(self.teacher_user)
        url = reverse("quiz_app:api_teacher_questions", args=[self.quiz.pk])

        # Accept 2, "2", 2.0
        for valid_marks, expected in [(2, 2), ("2", 2), (2.0, 2)]:
            response = self.client.post(
                url,
                data=json.dumps({
                    "question_text": f"Question with marks {valid_marks}",
                    "question_type": "short_answer",
                    "marks": valid_marks,
                    "accepted_answers": ["test"],
                }),
                content_type="application/json",
            )
            self.assertEqual(response.status_code, 201)
            q = Question.objects.get(pk=response.json()["question_id"])
            self.assertEqual(q.marks, expected)

        # Reject 1.5, 0.5, 0, "abc"
        for invalid_marks in [1.5, 0.5, 0, "abc"]:
            response = self.client.post(
                url,
                data=json.dumps({
                    "question_text": f"Question with invalid marks {invalid_marks}",
                    "question_type": "short_answer",
                    "marks": invalid_marks,
                    "accepted_answers": ["test"],
                }),
                content_type="application/json",
            )
            self.assertEqual(response.status_code, 400)
            data = response.json()
            self.assertIn("marks", data.get("fields", {}))
            self.assertEqual(
                data["fields"]["marks"],
                ["Marks must be a whole number of at least 1."],
            )

    def test_save_question_marks_direct_service(self):
        from quiz_app.services.assessment_management import save_question
        from django.core.exceptions import ValidationError

        # Accept 2, "2", 2.0
        for valid_val in [2, "2", 2.0]:
            q = save_question(
                self.quiz,
                self.school_a,
                {
                    "question_text": "Valid marks question",
                    "question_type": "short_answer",
                    "marks": valid_val,
                    "accepted_answers": ["test"],
                },
            )
            self.assertEqual(q.marks, 2)

        # Reject 1.5, 0.5, 0, "abc"
        for invalid_val in [1.5, 0.5, 0, "abc"]:
            with self.assertRaises(ValidationError) as ctx:
                save_question(
                    self.quiz,
                    self.school_a,
                    {
                        "question_text": "Invalid marks question",
                        "question_type": "short_answer",
                        "marks": invalid_val,
                        "accepted_answers": ["test"],
                    },
                )
            self.assertEqual(
                ctx.exception.message_dict["marks"],
                ["Marks must be a whole number of at least 1."],
            )

