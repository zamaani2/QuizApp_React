from io import StringIO
import json

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

from quiz_app.models import Quiz, QuizAttempt, SchoolInformation, User


class SeedLoadTestCommandTests(TestCase):
    @override_settings(DEBUG=False)
    def test_refuses_to_run_when_debug_false_without_flag(self):
        with self.assertRaises(CommandError):
            call_command("seed_load_test", students=2, questions=3)

    @override_settings(DEBUG=True)
    def test_seed_verify_and_cleanup_are_isolated_and_idempotent(self):
        out1 = StringIO()
        call_command(
            "seed_load_test",
            students=3,
            questions=5,
            password="LoadTest-Only-Password1!",
            seed_expired=2,
            stdout=out1,
        )
        payload1 = json.loads(out1.getvalue())
        self.assertEqual(payload1["student_count"], 3)
        self.assertEqual(payload1["question_count"], 5)
        self.assertEqual(len(payload1["expired_attempt_ids"]), 2)
        self.assertTrue(
            SchoolInformation.objects.filter(school_code="LOADTEST-01").exists()
        )
        self.assertEqual(QuizAttempt.objects.filter(school__school_code="LOADTEST-01").count(), 2)

        # Seeding a second time should remain idempotent on student/question counts
        out2 = StringIO()
        call_command(
            "seed_load_test",
            students=3,
            questions=5,
            password="LoadTest-Only-Password1!",
            stdout=out2,
        )
        payload2 = json.loads(out2.getvalue())
        self.assertEqual(payload2["quiz_id"], payload1["quiz_id"])
        self.assertEqual(
            User.objects.filter(school__school_code="LOADTEST-01", role="student").count(),
            3,
        )

        # Verify integrity checks expired attempt lag cleanly (even with saved responses)
        attempt = QuizAttempt.objects.get(pk=payload1["expired_attempt_ids"][0])
        question = attempt.quiz.questions.first()
        choice = question.answer_choices.first()
        from quiz_app.models import QuizResponse

        QuizResponse.objects.create(
            attempt=attempt,
            question=question,
            school=attempt.school,
            selected_choice=choice,
            client_sequence=1,
        )

        verify_out = StringIO()
        call_command("seed_load_test", verify_integrity=True, stdout=verify_out)
        integrity = json.loads(verify_out.getvalue())
        self.assertEqual(integrity["duplicate_student_quiz_attempts"], 0)
        self.assertEqual(integrity["overdue_unsubmitted_past_grace"], 2)

        # Cleanup removes all LOADTEST-* schools, attempts, responses, and users
        cleanup_out = StringIO()
        call_command("seed_load_test", cleanup=True, stdout=cleanup_out)
        self.assertFalse(
            SchoolInformation.objects.filter(school_code__startswith="LOADTEST-").exists()
        )
        self.assertFalse(Quiz.objects.filter(pk=payload1["quiz_id"]).exists())
