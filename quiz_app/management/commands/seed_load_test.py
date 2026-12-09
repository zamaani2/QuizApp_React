import csv
import datetime
import json
import secrets
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Count
from django.utils import timezone

from quiz_app.attempt_finalisation import get_attempt_deadline
from quiz_app.models import (
    AcademicYear,
    AnswerChoice,
    Class,
    Quiz,
    QuizAttempt,
    QuizResponse,
    Question,
    SchoolInformation,
    Student,
    StudentClass,
    Subject,
    Teacher,
    TeacherSubjectAssignment,
    Term,
    User,
)


LOADTEST_CODE_PREFIX = "LOADTEST-"


class Command(BaseCommand):
    help = (
        "Seed, verify, or clean up isolated load-test data. "
        "Refuses to run unless DEBUG=True or --i-know-this-is-a-test-db is passed."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--i-know-this-is-a-test-db",
            action="store_true",
            help="Required confirmation when DEBUG is False.",
        )
        parser.add_argument(
            "--school-code",
            type=str,
            default="LOADTEST-01",
            help="Isolated school_code (must start with LOADTEST-).",
        )
        parser.add_argument(
            "--students",
            type=int,
            default=100,
            help="Number of loadtest student accounts to ensure (default: 100).",
        )
        parser.add_argument(
            "--questions",
            type=int,
            default=40,
            help="Number of questions in the main load-test quiz (default: 40).",
        )
        parser.add_argument(
            "--time-limit",
            type=int,
            default=60,
            help="Main quiz time limit in minutes (default: 60).",
        )
        parser.add_argument(
            "--password",
            type=str,
            default="",
            help="Shared test password for seeded accounts (random if omitted).",
        )
        parser.add_argument(
            "--csv-out",
            type=str,
            default="",
            help="Optional path to write student/teacher credentials CSV.",
        )
        parser.add_argument(
            "--seed-expired",
            type=int,
            default=0,
            help="Also create N unsubmitted expired attempts past deadline+35s for finaliser testing.",
        )
        parser.add_argument(
            "--verify-integrity",
            action="store_true",
            help="Verify attempts, answers, grading, and finaliser lag for LOADTEST-* schools.",
        )
        parser.add_argument(
            "--cleanup",
            action="store_true",
            help="Delete all LOADTEST-* schools and loadtest* user accounts.",
        )

    def _require_nonprod_guard(self, options):
        if not settings.DEBUG and not options["i_know_this_is_a_test_db"]:
            raise CommandError(
                "Refusing to mutate database when DEBUG=False without --i-know-this-is-a-test-db."
            )
        school_code = options["school_code"].strip().upper()
        if not school_code.startswith(LOADTEST_CODE_PREFIX):
            raise CommandError(
                f"--school-code must start with '{LOADTEST_CODE_PREFIX}'."
            )
        return school_code

    def handle(self, *args, **options):
        school_code = self._require_nonprod_guard(options)

        if options["cleanup"]:
            summary = self._cleanup()
            self.stdout.write(json.dumps(summary, indent=2))
            return

        if options["verify_integrity"]:
            summary = self._verify_integrity(school_code)
            self.stdout.write(json.dumps(summary, indent=2))
            return

        student_count = options["students"]
        question_count = options["questions"]
        time_limit = options["time_limit"]
        if student_count < 1 or question_count < 1 or time_limit < 1:
            raise CommandError("--students, --questions, and --time-limit must be >= 1.")

        password = options["password"] or f"LoadTest-{secrets.token_urlsafe(12)}!"
        summary = self._seed(
            school_code=school_code,
            student_count=student_count,
            question_count=question_count,
            time_limit=time_limit,
            password=password,
            seed_expired=max(0, options["seed_expired"]),
            csv_out=options["csv_out"].strip(),
        )
        self.stdout.write(json.dumps(summary, indent=2))

    @transaction.atomic
    def _seed(
        self,
        school_code,
        student_count,
        question_count,
        time_limit,
        password,
        seed_expired,
        csv_out,
    ):
        slug = school_code.lower().replace("_", "-")
        school, _ = SchoolInformation.objects.get_or_create(
            school_code=school_code,
            defaults={
                "name": f"Load Test School ({school_code})",
                "short_name": "LOADTEST",
                "slug": slug,
                "is_active": True,
            },
        )
        today = datetime.date.today()
        year, _ = AcademicYear.objects.get_or_create(
            school=school,
            name=f"{today.year}/{today.year + 1}",
            defaults={
                "start_date": datetime.date(today.year, 1, 1),
                "end_date": datetime.date(today.year, 12, 31),
                "is_current": True,
            },
        )
        term, _ = Term.objects.get_or_create(
            school=school,
            academic_year=year,
            term_number=1,
            defaults={
                "start_date": datetime.date(today.year, 1, 1),
                "end_date": datetime.date(today.year, 6, 30),
                "is_current": True,
            },
        )
        school.current_academic_year = year
        school.current_term = term
        school.save(update_fields=["current_academic_year", "current_term"])

        classroom, _ = Class.objects.get_or_create(
            school=school,
            name="LoadTest Class A",
            academic_year=year,
            defaults={"is_active": True},
        )
        subject, _ = Subject.objects.get_or_create(
            school=school,
            subject_code="LT101",
            defaults={"subject_name": "Load Test Assessment"},
        )

        teacher, _ = Teacher.objects.get_or_create(
            school=school,
            full_name="LoadTest Teacher",
            defaults={"contact_number": "0000000000"},
        )
        teacher_user = User.objects.get(teacher_profile=teacher)
        teacher_username = f"{slug.replace('-', '_')}_teacher"
        teacher_user.username = teacher_username
        teacher_user.email = f"{teacher_username}@loadtest.invalid"
        teacher_user.school = school
        teacher_user.is_active = True
        teacher_user.must_change_password = False
        teacher_user.set_password(password)
        teacher_user.save()

        TeacherSubjectAssignment.objects.get_or_create(
            school=school,
            teacher=teacher,
            subject=subject,
            class_assigned=classroom,
            academic_year=year,
            defaults={"is_active": True},
        )

        quiz, quiz_created = Quiz.objects.get_or_create(
            school=school,
            title="Load Test Timed Assessment",
            defaults={
                "description": "Isolated synthetic quiz for Phase 7 load testing.",
                "instructions": "Synthetic load test only.",
                "subject": subject,
                "teacher": teacher,
                "academic_year": year,
                "term": term,
                "status": "published",
                "time_limit": time_limit,
                "max_attempts": 1,
                "allow_review": True,
                "show_correct_answers": True,
                "results_released_at": timezone.now(),
            },
        )
        quiz.classes.add(classroom)

        if quiz_created or quiz.questions.count() < question_count:
            existing_count = quiz.questions.count()
            for idx in range(existing_count + 1, question_count + 1):
                if idx % 10 == 0:
                    q_type = "short_answer"
                elif idx % 5 == 0:
                    q_type = "true_false"
                else:
                    q_type = "multiple_choice"
                q = Question.objects.create(
                    quiz=quiz,
                    school=school,
                    question_type=q_type,
                    question_text=f"Load test synthetic question {idx}?",
                    correct_answer_text="answer" if q_type == "short_answer" else "",
                    marks=1,
                    order=idx,
                )
                if q_type == "multiple_choice":
                    for opt_idx, label in enumerate(("A", "B", "C", "D"), start=1):
                        AnswerChoice.objects.create(
                            question=q,
                            school=school,
                            choice_text=f"Option {label}",
                            is_correct=(opt_idx == 1),
                            order=opt_idx,
                        )
                elif q_type == "true_false":
                    AnswerChoice.objects.create(
                        question=q, school=school, choice_text="True", is_correct=True, order=1
                    )
                    AnswerChoice.objects.create(
                        question=q, school=school, choice_text="False", is_correct=False, order=2
                    )
            quiz.total_marks = quiz.questions.count()
            quiz.passing_marks = max(1, quiz.total_marks // 2)
            quiz.save(update_fields=["total_marks", "passing_marks"])

        student_rows = []
        for idx in range(1, student_count + 1):
            admission_number = f"LT{idx:06d}"
            username = f"loadtest{idx:04d}"
            student, _ = Student.objects.get_or_create(
                school=school,
                admission_number=admission_number,
                defaults={
                    "full_name": f"LoadTest Student {idx:04d}",
                    "gender": "M" if idx % 2 else "F",
                    "parent_contact": "0000000000",
                },
            )
            user = User.objects.get(student_profile=student)
            user.username = username
            user.email = f"{username}@loadtest.invalid"
            user.school = school
            user.is_active = True
            user.must_change_password = False
            user.set_password(password)
            user.save()
            StudentClass.objects.get_or_create(
                school=school,
                student=student,
                assigned_class=classroom,
                defaults={"is_active": True},
            )
            student_rows.append(
                {
                    "username": username,
                    "password": password,
                    "role": "student",
                    "quiz_id": quiz.pk,
                }
            )

        expired_quiz_id = None
        expired_attempt_ids = []
        if seed_expired > 0:
            expired_quiz, exp_created = Quiz.objects.get_or_create(
                school=school,
                title="Load Test Expired Finaliser Quiz",
                defaults={
                    "description": "Synthetic quiz for finaliser lag testing.",
                    "subject": subject,
                    "teacher": teacher,
                    "academic_year": year,
                    "term": term,
                    "status": "published",
                    "time_limit": 1,
                    "max_attempts": 1,
                    "total_marks": 1,
                    "passing_marks": 1,
                },
            )
            expired_quiz.classes.add(classroom)
            if exp_created or not expired_quiz.questions.exists():
                q = Question.objects.create(
                    quiz=expired_quiz,
                    school=school,
                    question_type="true_false",
                    question_text="Expired finaliser check question?",
                    marks=1,
                    order=1,
                )
                AnswerChoice.objects.create(
                    question=q, school=school, choice_text="True", is_correct=True, order=1
                )
                AnswerChoice.objects.create(
                    question=q, school=school, choice_text="False", is_correct=False, order=2
                )
            expired_quiz_id = expired_quiz.pk
            past_start = timezone.now() - datetime.timedelta(seconds=95)
            students_for_exp = Student.objects.filter(
                school=school, admission_number__startswith="LT"
            ).order_by("pk")[:seed_expired]
            for st in students_for_exp:
                att, _ = QuizAttempt.objects.get_or_create(
                    quiz=expired_quiz,
                    student=st,
                    school=school,
                    attempt_number=1,
                    defaults={
                        "academic_year": year,
                        "term": term,
                        "is_submitted": False,
                        "is_completed": False,
                    },
                )
                if not att.is_submitted:
                    QuizAttempt.objects.filter(pk=att.pk).update(started_at=past_start)
                    att.refresh_from_db()
                    att.capture_configuration()
                    expired_attempt_ids.append(att.pk)

        if csv_out:
            out_path = Path(csv_out)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            with out_path.open("w", newline="", encoding="utf-8") as handle:
                writer = csv.DictWriter(
                    handle, fieldnames=["username", "password", "role", "quiz_id"]
                )
                writer.writeheader()
                writer.writerows(student_rows)

        return {
            "school_code": school_code,
            "quiz_id": quiz.pk,
            "question_count": quiz.questions.count(),
            "student_count": len(student_rows),
            "teacher_username": teacher_username,
            "password": password,
            "expired_quiz_id": expired_quiz_id,
            "expired_attempt_ids": expired_attempt_ids,
            "csv_out": csv_out or None,
        }

    def _verify_integrity(self, school_code):
        schools = SchoolInformation.objects.filter(school_code=school_code)
        if not schools.exists():
            raise CommandError(f"No school found with school_code={school_code}.")

        attempts = QuizAttempt.objects.filter(school__in=schools)
        duplicate_groups = list(
            attempts.values("quiz_id", "student_id")
            .annotate(c=Count("id"))
            .filter(c__gt=1)
        )
        submitted = attempts.filter(is_submitted=True)
        unsubmitted = attempts.filter(is_submitted=False)
        ungraded_submitted = submitted.filter(score__isnull=True).count()

        response_counts = list(
            submitted.annotate(resp_count=Count("responses")).values_list(
                "resp_count", flat=True
            )
        )
        now = timezone.now()
        overdue_unsubmitted = 0
        max_overdue_seconds = 0.0
        for att in unsubmitted.select_related("quiz"):
            deadline = get_attempt_deadline(att)
            if deadline and now >= deadline + datetime.timedelta(seconds=30):
                overdue_unsubmitted += 1
                lag = (now - (deadline + datetime.timedelta(seconds=30))).total_seconds()
                max_overdue_seconds = max(max_overdue_seconds, lag)

        return {
            "school_code": school_code,
            "total_attempts": attempts.count(),
            "submitted_attempts": submitted.count(),
            "unsubmitted_attempts": unsubmitted.count(),
            "duplicate_student_quiz_attempts": len(duplicate_groups),
            "ungraded_submitted_attempts": ungraded_submitted,
            "total_saved_responses": QuizResponse.objects.filter(school__in=schools).count(),
            "min_responses_per_submitted_attempt": min(response_counts) if response_counts else 0,
            "max_responses_per_submitted_attempt": max(response_counts) if response_counts else 0,
            "overdue_unsubmitted_past_grace": overdue_unsubmitted,
            "max_finaliser_lag_seconds": round(max_overdue_seconds, 2),
        }

    @transaction.atomic
    def _cleanup(self):
        schools = SchoolInformation.objects.filter(
            school_code__startswith=LOADTEST_CODE_PREFIX
        )
        school_count = schools.count()
        # Delete responses and attempts before schools/quizzes so pre_delete guards
        # protecting questions/choices with attempts do not block test cleanup.
        QuizResponse.objects.filter(school__in=schools).delete()
        QuizAttempt.objects.filter(school__in=schools).delete()
        Quiz.objects.filter(school__in=schools).delete()
        user_count, _ = User.objects.filter(school__in=schools).delete()
        orphan_users, _ = User.objects.filter(username__startswith="loadtest").delete()
        schools.delete()
        return {
            "deleted_schools": school_count,
            "deleted_user_records": user_count + orphan_users,
        }
