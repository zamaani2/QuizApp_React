import os
from django.core.management.base import BaseCommand
from django.utils import timezone
from quiz_app.models import Quiz
from quiz_app.attempt_finalisation import finalise_expired_attempts


class Command(BaseCommand):
    help = "Finalise unsubmitted quiz attempts whose time limit has expired (+grace period)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Simulate the command without modifying the database.",
        )
        parser.add_argument(
            "--grace-seconds",
            type=int,
            default=30,
            help="Grace period in seconds after deadline before an attempt is considered expired (default: 30).",
        )
        parser.add_argument(
            "--quiz-id",
            type=int,
            default=None,
            help="Optional quiz ID to restrict finalisation to.",
        )
        parser.add_argument(
            "--heartbeat-file",
            type=str,
            default=None,
            help="Optional path to write a heartbeat timestamp to upon successful run.",
        )

    def handle(self, *args, **options):
        dry_run = options["dry_run"]
        grace_seconds = options["grace_seconds"]
        quiz_id = options.get("quiz_id")
        heartbeat_file = options.get("heartbeat_file")

        quiz = None
        if quiz_id is not None:
            try:
                quiz = Quiz.objects.get(pk=quiz_id)
            except Quiz.DoesNotExist:
                self.stderr.write(self.style.ERROR(f"Quiz with ID {quiz_id} does not exist."))
                return

        prefix = "[DRY RUN] " if dry_run else ""
        summary = finalise_expired_attempts(
            quiz=quiz,
            grace_seconds=grace_seconds,
            dry_run=dry_run,
        )

        checked = summary["checked"]
        finalised = summary["finalised"]
        attempt_ids = summary["attempt_ids"]

        if dry_run:
            self.stdout.write(
                self.style.WARNING(
                    f"{prefix}Checked {checked} unsubmitted attempt(s). "
                    f"{finalised} expired attempt(s) would be finalised: {attempt_ids}"
                )
            )
        else:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Checked {checked} unsubmitted attempt(s). "
                    f"Finalised {finalised} expired attempt(s): {attempt_ids}"
                )
            )

        # Record heartbeat timestamp to cache and/or file
        now_ts = timezone.now().timestamp()
        try:
            from django.core.cache import cache
            cache.set("finaliser:heartbeat", now_ts, timeout=600)
            cache.set("finaliser_heartbeat", now_ts, timeout=600)
        except Exception:
            pass

        heartbeat_path = heartbeat_file or os.environ.get("FINALISER_HEARTBEAT_FILE")
        if heartbeat_path:
            try:
                with open(heartbeat_path, "w") as f:
                    f.write(f"{int(now_ts)}\n")
            except Exception as exc:
                self.stderr.write(self.style.WARNING(f"Failed to write heartbeat file {heartbeat_path}: {exc}"))
