import datetime
import json
import time
from types import SimpleNamespace
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, SimpleTestCase, TestCase
from django.urls import reverse

from .models import (
    AcademicYear,
    Class,
    Question,
    Quiz,
    QuizAttempt,
    SchoolInformation,
    Student,
    StudentClass,
    Subject,
    Teacher,
    TeacherSubjectAssignment,
    Term,
    User,
)
from .question_types import get_question_type, grade_response, serialize_for_student
from .question_types.maths import (
    MathEvaluationTimeoutError,
    UnsafeMathInputError,
    are_expressions_equivalent,
    parse_math_expression,
)
from .services.assessment_management import import_questions


def _grade(question_type, config, answer_text, *, marks=4, negative_marks=1):
    question = SimpleNamespace(
        question_type=question_type,
        marks=marks,
        negative_marks=negative_marks,
        partial_credit=False,
        correct_answer_text="",
    )
    snapshot = {
        "question_type": question_type,
        "marks": marks,
        "negative_marks": negative_marks,
        "partial_credit": False,
        "config": config,
        "correct_answer_text": "",
    }
    response = SimpleNamespace(
        pk=None,
        selected_choice_id=None,
        answer_data={"text": answer_text},
        text_answer=answer_text,
        is_graded=False,
        is_correct=False,
        marks_awarded=0,
    )
    return get_question_type(question_type).grade(question, response, snapshot)


class NumericQuestionTypeTests(SimpleTestCase):
    def test_absolute_tolerance_edges_avoid_float_rounding_bugs(self):
        # 0.3 + 0.1 == 0.4 in binary float is 0.4 - 0.3 = 0.10000000000000003 > 0.1.
        # Decimal tolerance arithmetic must accept exact boundaries.
        cfg = get_question_type("numeric").validate_config({
            "value": "0.3",
            "tolerance": 0.1,
            "tolerance_type": "absolute",
        })
        self.assertTrue(_grade("numeric", cfg, "0.4").is_correct)
        self.assertTrue(_grade("numeric", cfg, "0.2").is_correct)
        self.assertTrue(_grade("numeric", cfg, "0.3").is_correct)
        self.assertFalse(_grade("numeric", cfg, "0.400001").is_correct)
        self.assertFalse(_grade("numeric", cfg, "0.199999").is_correct)

    def test_relative_tolerance_edges(self):
        cfg = get_question_type("numeric").validate_config({
            "value": 200,
            "tolerance": 0.05,
            "tolerance_type": "relative",
        })
        self.assertTrue(_grade("numeric", cfg, "210").is_correct)
        self.assertTrue(_grade("numeric", cfg, "190").is_correct)
        self.assertFalse(_grade("numeric", cfg, "210.01").is_correct)
        self.assertFalse(_grade("numeric", cfg, "189.99").is_correct)

        zero_cfg = get_question_type("numeric").validate_config({
            "value": 0,
            "tolerance": 0.1,
            "tolerance_type": "relative",
        })
        self.assertTrue(_grade("numeric", zero_cfg, "0").is_correct)
        self.assertFalse(_grade("numeric", zero_cfg, "0.001").is_correct)

    def test_significant_figures_validation_and_edges(self):
        cfg = get_question_type("numeric").validate_config({
            "value": "3.14159",
            "significant_figures": 3,
        })
        self.assertTrue(_grade("numeric", cfg, "3.14").is_correct)
        self.assertFalse(_grade("numeric", cfg, "3.140").is_correct)
        self.assertFalse(_grade("numeric", cfg, "3.1").is_correct)
        self.assertFalse(_grade("numeric", cfg, "314/100").is_correct)

        small_cfg = get_question_type("numeric").validate_config({
            "value": "0.00450",
            "significant_figures": 3,
        })
        self.assertTrue(_grade("numeric", small_cfg, "0.00450").is_correct)
        self.assertFalse(_grade("numeric", small_cfg, "0.0045").is_correct)

        sci_cfg = get_question_type("numeric").validate_config({
            "value": "120",
            "significant_figures": 3,
        })
        self.assertTrue(_grade("numeric", sci_cfg, "1.20e2").is_correct)
        self.assertTrue(_grade("numeric", sci_cfg, "120.").is_correct)
        self.assertFalse(_grade("numeric", sci_cfg, "120").is_correct)

    def test_unit_handling_normalization_conversion_and_strict_mode(self):
        cfg = get_question_type("numeric").validate_config({
            "value": "1.5",
            "unit": "m",
            "matching_mode": "equivalent",
        })
        self.assertTrue(_grade("numeric", cfg, "1.5 m").is_correct)
        self.assertTrue(_grade("numeric", cfg, "1.5m").is_correct)
        self.assertTrue(_grade("numeric", cfg, "150 cm").is_correct)
        self.assertTrue(_grade("numeric", cfg, "0.0015 km").is_correct)
        self.assertFalse(_grade("numeric", cfg, "1.5").is_correct)
        self.assertFalse(_grade("numeric", cfg, "1.5 kg").is_correct)

        speed_cfg = get_question_type("numeric").validate_config({
            "value": "10",
            "unit": "m/s",
        })
        self.assertTrue(_grade("numeric", speed_cfg, "10 m / s").is_correct)
        self.assertTrue(_grade("numeric", speed_cfg, "36 km/h").is_correct)
        self.assertFalse(_grade("numeric", speed_cfg, "10 m").is_correct)

        strict_cfg = get_question_type("numeric").validate_config({
            "value": "1",
            "unit": "m",
            "matching_mode": "strict",
        })
        self.assertTrue(_grade("numeric", strict_cfg, "1 m").is_correct)
        self.assertFalse(_grade("numeric", strict_cfg, "100 cm").is_correct)

        unitless_cfg = get_question_type("numeric").validate_config({"value": "42"})
        self.assertTrue(_grade("numeric", unitless_cfg, "42").is_correct)
        self.assertFalse(_grade("numeric", unitless_cfg, "42 m").is_correct)

    def test_equivalent_vs_strict_fraction_and_decimal(self):
        equiv_cfg = get_question_type("numeric").validate_config({
            "value": "0.5",
            "matching_mode": "equivalent",
        })
        self.assertTrue(_grade("numeric", equiv_cfg, "1/2").is_correct)
        self.assertTrue(_grade("numeric", equiv_cfg, "0.5").is_correct)
        self.assertTrue(_grade("numeric", equiv_cfg, "2/4").is_correct)

        strict_dec_cfg = get_question_type("numeric").validate_config({
            "value": "0.5",
            "matching_mode": "strict",
        })
        self.assertTrue(_grade("numeric", strict_dec_cfg, "0.5").is_correct)
        self.assertFalse(_grade("numeric", strict_dec_cfg, "1/2").is_correct)

        strict_frac_cfg = get_question_type("numeric").validate_config({
            "value": "1/2",
            "matching_mode": "strict",
        })
        self.assertTrue(_grade("numeric", strict_frac_cfg, "1/2").is_correct)
        self.assertFalse(_grade("numeric", strict_frac_cfg, "0.5").is_correct)
        self.assertFalse(_grade("numeric", strict_frac_cfg, "2/4").is_correct)


class MathExpressionQuestionTypeTests(SimpleTestCase):
    def test_equivalent_expressions_and_strict_mode(self):
        equiv_cfg = get_question_type("math_expression").validate_config({
            "accepted_answers": ["x + 1", "1/2"],
            "matching_mode": "equivalent",
        })
        self.assertTrue(_grade("math_expression", equiv_cfg, "1 + x").is_correct)
        self.assertTrue(_grade("math_expression", equiv_cfg, "x + 2 - 1").is_correct)
        self.assertTrue(_grade("math_expression", equiv_cfg, "0.5").is_correct)
        self.assertTrue(_grade("math_expression", equiv_cfg, r"\frac{1}{2}").is_correct)
        self.assertFalse(_grade("math_expression", equiv_cfg, "y + 1").is_correct)
        self.assertFalse(_grade("math_expression", equiv_cfg, "x + 2").is_correct)

        poly_cfg = get_question_type("math_expression").validate_config({
            "accepted_answers": ["(x + 1)^2"],
            "matching_mode": "equivalent",
        })
        self.assertTrue(_grade("math_expression", poly_cfg, "x^2 + 2x + 1").is_correct)

        eq_cfg = get_question_type("math_expression").validate_config({
            "accepted_answers": ["y = 2x + 1"],
            "matching_mode": "equivalent",
        })
        self.assertTrue(_grade("math_expression", eq_cfg, "2x - y + 1 = 0").is_correct)
        self.assertFalse(_grade("math_expression", eq_cfg, "y = 2x + 2").is_correct)

        strict_cfg = get_question_type("math_expression").validate_config({
            "accepted_answers": ["x + 1"],
            "matching_mode": "strict",
        })
        self.assertTrue(_grade("math_expression", strict_cfg, "x+1").is_correct)
        self.assertFalse(_grade("math_expression", strict_cfg, "1 + x").is_correct)

        strict_frac = get_question_type("math_expression").validate_config({
            "accepted_answers": ["1/2"],
            "matching_mode": "strict",
        })
        self.assertTrue(_grade("math_expression", strict_frac, "1/2").is_correct)
        self.assertFalse(_grade("math_expression", strict_frac, "0.5").is_correct)

    def test_rejection_of_unsafe_inputs(self):
        unsafe_inputs = [
            "__import__('os').system('id')",
            "eval('1+1')",
            "exec('x=1')",
            "open('/etc/passwd')",
            "(lambda: 1)()",
            "os.system('ls')",
            "9^(9^9)",
            "9^1000",
            "x; import sys",
            r"\href{javascript:alert(1)}{click}",
            "x" * 600,
            "(" * 30 + "x" + ")" * 30,
        ]
        for payload in unsafe_inputs:
            with self.subTest(payload=payload[:40]):
                with self.assertRaises(ValueError):
                    parse_math_expression(payload)
                with self.assertRaises(ValueError):
                    get_question_type("math_expression").validate_config({
                        "accepted_answers": [payload],
                    })

        cfg = get_question_type("math_expression").validate_config({
            "accepted_answers": ["x + 1"],
        })
        for payload in unsafe_inputs:
            result = _grade("math_expression", cfg, payload, marks=4, negative_marks=1)
            self.assertFalse(result.is_correct)
            self.assertEqual(result.marks_awarded, -1)

        numeric_cfg = get_question_type("numeric").validate_config({"value": 2})
        for payload in ("__import__('os').system('id')", "eval('2')", "2; 3"):
            result = _grade("numeric", numeric_cfg, payload, marks=4, negative_marks=1)
            self.assertFalse(result.is_correct)
            self.assertEqual(result.marks_awarded, -1)

        with self.assertRaises(UnsafeMathInputError):
            parse_math_expression("__import__('os')")

    def test_sympy_equivalence_time_limit_enforced(self):
        def slow_compare(_expected, _submitted):
            time.sleep(0.2)
            return True

        with patch("quiz_app.question_types.maths._compare_sympy_objects", side_effect=slow_compare):
            with self.assertRaises(MathEvaluationTimeoutError):
                are_expressions_equivalent("x + 1", "1 + x", timeout=0.03)

            cfg = get_question_type("math_expression").validate_config({
                "accepted_answers": ["x + 1"],
                "timeout_seconds": 0.03,
            })
            result = _grade("math_expression", cfg, "1 + x", marks=4, negative_marks=0)
            self.assertFalse(result.is_correct)
            self.assertEqual(result.marks_awarded, 0)


class MathsEndToEndApiTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.password = "TestPassword-123!"
        self.school_a = SchoolInformation.objects.create(
            name="Euler Academy",
            short_name="EUL",
            slug="euler-academy",
            school_code="EUL01",
            is_active=True,
        )
        self.school_b = SchoolInformation.objects.create(
            name="Gauss High",
            short_name="GAU",
            slug="gauss-high",
            school_code="GAU01",
            is_active=True,
        )
        self.year = AcademicYear.objects.create(
            name="2026",
            start_date=datetime.date(2026, 1, 1),
            end_date=datetime.date(2026, 12, 31),
            school=self.school_a,
            is_current=True,
        )
        self.term = Term.objects.create(
            academic_year=self.year,
            term_number=1,
            start_date=datetime.date(2026, 1, 1),
            end_date=datetime.date(2026, 4, 30),
            school=self.school_a,
            is_current=True,
        )
        self.subject = Subject.objects.create(
            subject_name="Mathematics",
            subject_code="MATH1",
            school=self.school_a,
        )
        self.class_a = Class.objects.create(
            name="Grade 10",
            academic_year=self.year,
            school=self.school_a,
        )
        self.teacher = Teacher.objects.create(
            full_name="Ada Lovelace",
            contact_number="111",
            school=self.school_a,
        )
        self.teacher_user = User.objects.get(teacher_profile=self.teacher)
        self.teacher_user.set_password(self.password)
        self.teacher_user.save(update_fields=["password"])
        TeacherSubjectAssignment.objects.create(
            teacher=self.teacher,
            subject=self.subject,
            class_assigned=self.class_a,
            academic_year=self.year,
            school=self.school_a,
            is_active=True,
        )
        self.student = Student.objects.create(
            admission_number="MTH-001",
            full_name="Alan Turing",
            date_of_birth="2010-01-01",
            gender="M",
            parent_contact="222",
            admission_date="2026-01-01",
            school=self.school_a,
        )
        self.student_user = User.objects.get(student_profile=self.student)
        self.student_user.set_password(self.password)
        self.student_user.save(update_fields=["password"])
        StudentClass.objects.create(
            student=self.student,
            assigned_class=self.class_a,
            school=self.school_a,
            is_active=True,
        )
        self.other_teacher = Teacher.objects.create(
            full_name="Other School Teacher",
            contact_number="333",
            school=self.school_b,
        )
        self.other_teacher_user = User.objects.get(teacher_profile=self.other_teacher)
        self.other_teacher_user.set_password(self.password)
        self.other_teacher_user.save(update_fields=["password"])
        self.quiz = Quiz.objects.create(
            title="Algebra and Units",
            subject=self.subject,
            teacher=self.teacher,
            academic_year=self.year,
            term=self.term,
            status="draft",
            show_results_immediately=True,
            show_correct_answers=True,
            allow_review=True,
            school=self.school_a,
        )
        self.quiz.classes.add(self.class_a)

    def test_teacher_creates_student_takes_and_snapshot_remains_isolated(self):
        self.client.force_login(self.teacher_user)

        # Create numeric question
        res_num = self.client.post(
            reverse("quiz_app:api_teacher_questions", args=[self.quiz.pk]),
            data=json.dumps({
                "question_type": "numeric",
                "question_text": "Compute $v = 9.8 \\times 2$.",
                "marks": 3,
                "correct_answer": "19.6 m/s",
                "config": {
                    "raw_value": "19.6",
                    "value": "19.6",
                    "tolerance": 0.1,
                    "tolerance_type": "absolute",
                    "unit": "m/s",
                    "matching_mode": "equivalent",
                },
            }),
            content_type="application/json",
        )
        self.assertEqual(res_num.status_code, 201)
        num_id = res_num.json()["question_id"]

        # Create math_expression question
        res_expr = self.client.post(
            reverse("quiz_app:api_teacher_questions", args=[self.quiz.pk]),
            data=json.dumps({
                "question_type": "math_expression",
                "question_text": "Simplify $$x + x + 1$$.",
                "marks": 2,
                "correct_answer": "2x + 1",
                "config": {
                    "accepted_answers": ["2x + 1"],
                    "matching_mode": "equivalent",
                },
            }),
            content_type="application/json",
        )
        self.assertEqual(res_expr.status_code, 201)
        expr_id = res_expr.json()["question_id"]

        # Publish quiz
        pub_res = self.client.post(
            reverse("quiz_app:api_teacher_quiz_status", args=[self.quiz.pk]),
            data=json.dumps({"status": "published"}),
            content_type="application/json",
        )
        self.assertEqual(pub_res.status_code, 200)

        # Cross-tenant teacher cannot add question
        self.client.force_login(self.other_teacher_user)
        cross_res = self.client.post(
            reverse("quiz_app:api_teacher_questions", args=[self.quiz.pk]),
            data=json.dumps({
                "question_type": "numeric",
                "question_text": "Cross tenant",
                "marks": 1,
                "config": {"value": "1"},
            }),
            content_type="application/json",
        )
        self.assertEqual(cross_res.status_code, 404)

        # Student starts attempt
        self.client.force_login(self.student_user)
        start_res = self.client.post(
            reverse("quiz_app:api_student_quiz_start", args=[self.quiz.pk]),
            data="{}",
            content_type="application/json",
        )
        self.assertEqual(start_res.status_code, 200)
        attempt_id = start_res.json()["attempt_id"]

        # Take endpoint exposes display config only, never answer keys
        take_res = self.client.get(reverse("quiz_app:api_student_quiz_take", args=[attempt_id]))
        self.assertEqual(take_res.status_code, 200)
        questions_by_id = {q["id"]: q for q in take_res.json()["questions"]}
        self.assertEqual(
            questions_by_id[num_id]["config"],
            {"answer_format": "numeric", "requires_unit": True},
        )
        self.assertNotIn("value", questions_by_id[num_id]["config"])
        self.assertNotIn("unit", questions_by_id[num_id]["config"])
        self.assertEqual(
            questions_by_id[expr_id]["config"],
            {"answer_format": "math_expression"},
        )
        self.assertNotIn("accepted_answers", questions_by_id[expr_id]["config"])

        # Student saves equivalent answers
        save1 = self.client.post(
            reverse("quiz_app:api_student_quiz_save", args=[attempt_id]),
            data=json.dumps({
                "question_id": num_id,
                "client_sequence": 1,
                "answer_data": {"value": "19.55", "unit": "m/s"},
            }),
            content_type="application/json",
        )
        self.assertEqual(save1.status_code, 200)
        save2 = self.client.post(
            reverse("quiz_app:api_student_quiz_save", args=[attempt_id]),
            data=json.dumps({
                "question_id": expr_id,
                "client_sequence": 2,
                "answer_data": {"text": "1 + 2x"},
            }),
            content_type="application/json",
        )
        self.assertEqual(save2.status_code, 200)

        # Submit attempt
        submit_res = self.client.post(
            reverse("quiz_app:api_student_quiz_submit", args=[attempt_id]),
            data="{}",
            content_type="application/json",
        )
        self.assertEqual(submit_res.status_code, 200)
        self.assertEqual(submit_res.json()["score"], 5)

        # Result review returns structured review_data
        result_res = self.client.get(
            reverse("quiz_app:api_student_quiz_result", args=[attempt_id])
        )
        self.assertEqual(result_res.status_code, 200)
        review_by_id = {q["id"]: q for q in result_res.json()["questions"]}
        self.assertEqual(review_by_id[num_id]["review_data"]["correct_answer"], "19.6 m/s")
        self.assertEqual(review_by_id[expr_id]["review_data"]["correct_answer"], ["2x + 1"])

        # Live question edit does not mutate existing attempt snapshot
        q_expr = Question.objects.get(pk=expr_id)
        q_expr.config = {"accepted_answers": ["999"], "matching_mode": "strict"}
        q_expr.save(update_fields=["config"])
        attempt = QuizAttempt.objects.get(pk=attempt_id)
        attempt.calculate_score()
        attempt.refresh_from_db()
        self.assertEqual(attempt.score, 5.0)

    def test_csv_import_supports_numeric_and_math_expression(self):
        csv_body = (
            "question_text,question_type,marks,difficulty,correct_answer,explanation\n"
            "\"Speed?\",numeric,2,easy,\"9.8 m/s\",\"Gravity\"\n"
            "\"Expand\",math_expression,2,medium,\"x^2 + 2x + 1\",\"Square\"\n"
            "\"Bad expr\",math_expression,2,medium,\"__import__('os')\",\"Bad\"\n"
        ).encode("utf-8")
        upload = SimpleUploadedFile("maths.csv", csv_body, content_type="text/csv")
        preview = import_questions(self.quiz, self.school_a, upload, dry_run=True)
        self.assertEqual(preview["summary"], {"total": 3, "valid": 2, "invalid": 1})
