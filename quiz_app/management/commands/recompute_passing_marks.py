from django.core.management.base import BaseCommand
from quiz_app.models import Quiz
from quiz_app.utils.grading import passing_marks_for


class Command(BaseCommand):
    help = "Recompute passing_marks for existing quizzes using ceiling rounding (dry-run by default, --apply to write)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--apply",
            action="store_true",
            default=False,
            help="Persist recalculated passing marks to database (defaults to dry-run).",
        )
        parser.add_argument(
            "--quiz-id",
            type=int,
            default=None,
            help="Optionally restrict recomputation to a specific quiz ID.",
        )

    def handle(self, *args, **options):
        apply_changes = options["apply"]
        quiz_id = options.get("quiz_id")

        quizzes = Quiz.objects.all().order_by("pk")
        if quiz_id is not None:
            quizzes = quizzes.filter(pk=quiz_id)
            if not quizzes.exists():
                self.stderr.write(self.style.ERROR(f"Quiz with ID {quiz_id} does not exist."))
                return

        checked = 0
        changed = []

        for quiz in quizzes:
            checked += 1
            pct = quiz.pass_percentage if quiz.pass_percentage is not None else 50.0
            expected = passing_marks_for(quiz.total_marks, pct)
            if quiz.passing_marks != expected:
                changed.append({
                    "id": quiz.pk,
                    "title": quiz.title,
                    "total_marks": quiz.total_marks,
                    "pass_percentage": pct,
                    "old_passing_marks": quiz.passing_marks,
                    "new_passing_marks": expected,
                })
                if apply_changes:
                    quiz.passing_marks = expected
                    quiz.save(update_fields=["passing_marks"])

        prefix = "" if apply_changes else "[DRY RUN] "

        if not changed:
            self.stdout.write(
                self.style.SUCCESS(
                    f"{prefix}All {checked} quiz(zes) have up-to-date passing marks. No changes needed."
                )
            )
            return

        for item in changed:
            action_desc = "Updated" if apply_changes else "Would update"
            self.stdout.write(
                f"{prefix}{action_desc} Quiz #{item['id']} ('{item['title']}'): "
                f"total={item['total_marks']}, pass_pct={item['pass_percentage']}%, "
                f"passing_marks: {item['old_passing_marks']} -> {item['new_passing_marks']}"
            )

        if apply_changes:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Successfully updated {len(changed)} of {checked} quiz(zes)."
                )
            )
        else:
            self.stdout.write(
                self.style.WARNING(
                    f"{prefix}Checked {checked} quiz(zes). {len(changed)} quiz(zes) would be updated. "
                    "Run with --apply to commit these changes."
                )
            )
