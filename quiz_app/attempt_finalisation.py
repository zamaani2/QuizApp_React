"""
Logic for detecting and finalising expired quiz attempts.
Used by:
- management command `finalise_expired_attempts`
- periodic docker finaliser worker
- lazy finalisation in teacher results, grading, and exports
"""
from typing import Iterable, Optional, Union, Dict, Any, List
from django.utils import timezone
from django.db import transaction
from django.db.models import QuerySet
from .models import QuizAttempt, Quiz


def get_attempt_deadline(attempt: QuizAttempt) -> Optional[timezone.datetime]:
    """
    Return the datetime when this attempt expires, or None if untimed.
    Untimed attempts (time_limit == 0 or unset) return None.
    """
    time_limit = attempt.configuration_snapshot.get("quiz", {}).get(
        "time_limit", attempt.quiz.time_limit if attempt.quiz else 0
    )
    if not time_limit or time_limit <= 0 or not attempt.started_at:
        return None
    return attempt.started_at + timezone.timedelta(minutes=time_limit)


def is_attempt_expired(
    attempt: QuizAttempt,
    grace_seconds: int = 30,
    now: Optional[timezone.datetime] = None,
) -> bool:
    """
    Check if an attempt is unsubmitted and past its deadline + grace period.
    Untimed attempts (time_limit == 0) never expire.
    """
    if attempt.is_submitted:
        return False

    deadline = get_attempt_deadline(attempt)
    if deadline is None:
        return False

    now = now or timezone.now()
    return now >= deadline + timezone.timedelta(seconds=grace_seconds)


def finalise_single_attempt(
    attempt_id: int,
    grace_seconds: int = 30,
    now: Optional[timezone.datetime] = None,
    dry_run: bool = False,
) -> tuple[bool, Optional[QuizAttempt]]:
    """
    Finalise an unsubmitted expired attempt idempotently within its own transaction
    using select_for_update.
    Returns (finalised: bool, attempt: QuizAttempt | None).
    """
    now = now or timezone.now()
    with transaction.atomic():
        try:
            attempt = (
                QuizAttempt.objects.select_for_update()
                .select_related("quiz", "student", "school")
                .get(pk=attempt_id)
            )
        except QuizAttempt.DoesNotExist:
            return False, None

        if attempt.is_submitted:
            return False, attempt

        if not is_attempt_expired(attempt, grace_seconds=grace_seconds, now=now):
            return False, attempt

        if dry_run:
            return True, attempt

        if not attempt.configuration_snapshot:
            attempt.capture_configuration()

        try:
            from quiz_app.views.student_quiz_management import _submit_attempt_safely
            attempt = _submit_attempt_safely(attempt.pk, attempt.student, attempt.school)
        except Exception:
            if not attempt.is_submitted:
                attempt.submit()

        return True, attempt


def finalise_expired_attempts(
    quiz: Optional[Quiz] = None,
    quizzes: Optional[Union[QuerySet, Iterable[Quiz]]] = None,
    grace_seconds: int = 30,
    dry_run: bool = False,
    now: Optional[timezone.datetime] = None,
) -> Dict[str, Any]:
    """
    Finds unsubmitted, timed attempts past their deadline (+grace) and finalises each
    in its own transaction using select_for_update, idempotently.
    """
    candidates = QuizAttempt.objects.filter(
        is_submitted=False,
        started_at__isnull=False,
    )

    if quiz is not None:
        candidates = candidates.filter(quiz=quiz)
    elif quizzes is not None:
        candidates = candidates.filter(quiz__in=quizzes)

    candidate_ids = list(candidates.values_list("pk", flat=True))

    checked_count = len(candidate_ids)
    finalised_count = 0
    finalised_ids: List[int] = []

    for att_id in candidate_ids:
        finalised, _ = finalise_single_attempt(
            att_id,
            grace_seconds=grace_seconds,
            now=now,
            dry_run=dry_run,
        )
        if finalised:
            finalised_count += 1
            finalised_ids.append(att_id)

    return {
        "checked": checked_count,
        "finalised": finalised_count,
        "attempt_ids": finalised_ids,
        "dry_run": dry_run,
    }


def finalise_expired_for_quiz(
    quiz_or_quizzes: Union[Quiz, QuerySet, Iterable[Quiz], None],
    grace_seconds: int = 30,
) -> Dict[str, Any]:
    """
    Finalise expired attempts for a quiz (or collection/QuerySet of quizzes).
    Called lazily at the start of teacher_results_api_view, teacher_grading_api_view,
    and results exports.
    """
    if quiz_or_quizzes is None:
        return {"checked": 0, "finalised": 0, "attempt_ids": [], "dry_run": False}

    if isinstance(quiz_or_quizzes, (QuerySet, list, tuple, set)):
        return finalise_expired_attempts(
            quizzes=quiz_or_quizzes,
            grace_seconds=grace_seconds,
            dry_run=False,
        )

    return finalise_expired_attempts(
        quiz=quiz_or_quizzes,
        grace_seconds=grace_seconds,
        dry_run=False,
    )
