"""
Student quiz management views.

This module provides views for students to:
- View available quizzes
- Start and take quizzes
- View quiz results
"""
import copy

from django.shortcuts import redirect, get_object_or_404
from django.contrib.auth.decorators import login_required
from django.contrib import messages
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods
from django.db.models import Q, Count, Max, Avg, Prefetch
from django.db import transaction
from django.utils import timezone
from datetime import datetime

from ..models import (
    Quiz,
    QuizAttempt,
    QuizResponse,
    Question,
    AnswerChoice,
    Student,
    Class,
    Subject,
    AcademicYear,
    Term,
    SchoolInformation,
    StudentClass,
)
from ..rate_limiting import get_client_ip as trusted_client_ip


@login_required
@require_http_methods(["GET"])
def student_quiz_list_view(request):
    """
    Display list of available quizzes for the logged-in student.
    Shows quizzes assigned to the student's current class.
    """
    if request.user.role != "student":
        messages.error(request, "You don't have permission to access this page.")
        return redirect("quiz_app:dashboard")
    
    if not request.user.student_profile:
        messages.error(request, "Student profile not found. Please contact administrator.")
        return redirect("quiz_app:dashboard")

    return redirect("/app/student/quizzes")


@login_required
@require_http_methods(["GET"])
def student_quiz_detail_view(request, quiz_id):
    """
    Display detailed information about a quiz before starting.
    Shows quiz details, student's attempt history, and action buttons.
    """
    if request.user.role != "student":
        messages.error(request, "You don't have permission to access this page.")
        return redirect("quiz_app:dashboard")
    
    if not request.user.student_profile:
        messages.error(request, "Student profile not found. Please contact administrator.")
        return redirect("quiz_app:dashboard")
    
    student = request.user.student_profile
    school = request.user.school
    
    # Get quiz
    quiz = get_object_or_404(Quiz, id=quiz_id, school=school, status='published', is_active=True)
    
    # Check if student is in assigned class
    current_class = student.get_current_class()
    if not current_class:
        messages.error(request, "You are not assigned to any class.")
        return redirect("quiz_app:student_quiz_list")
    
    if not quiz.classes.filter(pk=current_class.pk, school=school).exists():
        messages.error(request, "This quiz is not assigned to your class.")
        return redirect("quiz_app:student_quiz_list")
    return redirect(f"/app/student/quizzes/{quiz.pk}")


def get_client_ip(request):
    """Get the client's IP address from the request."""
    return trusted_client_ip(request)


def _submit_attempt_safely(attempt_id, student, school):
    with transaction.atomic():
        attempt = QuizAttempt.objects.select_for_update().select_related(
            "quiz"
        ).get(
            pk=attempt_id,
            student=student,
            school=school,
            quiz__school=school,
            student__school=school,
        )
        if not attempt.is_submitted:
            attempt.submit()
    return attempt


@require_http_methods(["GET", "POST"])
def student_quiz_start_view(request, quiz_id):
    if request.method in {"GET", "HEAD"}:
        return redirect(f"/app/student/quizzes/{quiz_id}")
    return JsonResponse(
        {"code": "GONE", "message": "Use the new quiz interface."},
        status=410,
    )


@login_required
@require_http_methods(["GET"])
def student_quiz_resume_view(request, quiz_id):
    """
    Resume an in-progress quiz attempt.
    Finds the existing in-progress attempt and redirects to the quiz-taking interface.
    """
    if request.user.role != "student":
        messages.error(request, "You don't have permission to access this page.")
        return redirect("quiz_app:dashboard")
    
    if not request.user.student_profile:
        messages.error(request, "Student profile not found. Please contact administrator.")
        return redirect("quiz_app:dashboard")
    
    student = request.user.student_profile
    school = request.user.school
    
    # Get quiz
    quiz = get_object_or_404(Quiz, id=quiz_id, school=school, status='published', is_active=True)
    
    # Check if student is in assigned class
    current_class = student.get_current_class()
    if not current_class:
        messages.error(request, "You are not assigned to any class.")
        return redirect("quiz_app:student_quiz_list")
    
    if not quiz.classes.filter(pk=current_class.pk, school=school).exists():
        messages.error(request, "This quiz is not assigned to your class.")
        return redirect("quiz_app:student_quiz_list")
    
    # Find in-progress attempt
    in_progress_attempt = QuizAttempt.objects.filter(
        quiz=quiz,
        student=student,
        school=school,
        quiz__school=school,
        student__school=school,
        is_submitted=False,
        is_completed=False
    ).order_by('-started_at').first()
    
    if not in_progress_attempt:
        messages.warning(request, "No in-progress attempt found. You can start a new attempt.")
        return redirect("quiz_app:student_quiz_detail", quiz_id=quiz_id)
    
    # Check if time limit has expired - auto-submit if expired
    if in_progress_attempt.is_time_expired():
        _submit_attempt_safely(in_progress_attempt.pk, student, school)
        messages.warning(request, "Time limit expired. Your quiz has been automatically submitted.")
        return redirect(f"/app/student/attempts/{in_progress_attempt.id}/result")
    
    messages.info(request, "Resuming your previous attempt.")
    return redirect(f"/app/student/take/{in_progress_attempt.id}")


@login_required
@require_http_methods(["GET"])
def student_quiz_take_view(request, attempt_id):
    """
    Display the quiz-taking interface for a specific attempt.
    Shows questions, timer, progress, and navigation.
    """
    if request.user.role != "student":
        messages.error(request, "You don't have permission to access this page.")
        return redirect("quiz_app:dashboard")
    
    if not request.user.student_profile:
        messages.error(request, "Student profile not found. Please contact administrator.")
        return redirect("quiz_app:dashboard")
    
    student = request.user.student_profile
    school = request.user.school
    
    # Get attempt
    attempt = get_object_or_404(
        QuizAttempt,
        id=attempt_id,
        student=student,
        school=school,
        quiz__school=school,
        student__school=school,
    )
    
    # Check if attempt is already submitted
    if attempt.is_submitted:
        messages.info(request, "This quiz has already been submitted.")
        return redirect(f"/app/student/attempts/{attempt_id}/result")
    
    quiz = attempt.quiz
    
    # Check if time limit has expired and auto-submit if not already submitted
    if not attempt.is_submitted:
        if attempt.is_time_expired():
            _submit_attempt_safely(attempt.pk, student, school)
            
            messages.warning(request, "Time limit expired. Your quiz has been automatically submitted.")
            return redirect(f"/app/student/attempts/{attempt_id}/result")

    return redirect(f"/app/student/take/{attempt.pk}")


@require_http_methods(["POST"])
def student_quiz_save_view(request, attempt_id):
    return JsonResponse(
        {"code": "GONE", "message": "Use the new quiz interface."},
        status=410,
    )


@require_http_methods(["POST"])
def student_quiz_submit_view(request, attempt_id):
    return JsonResponse(
        {"code": "GONE", "message": "Use the new quiz interface."},
        status=410,
    )


@login_required
@require_http_methods(["GET"])
def student_quiz_attempts_view(request):
    """
    Display list of all quiz attempts made by the logged-in student.
    Shows attempts with filtering, search, and statistics.
    """
    if request.user.role != "student":
        messages.error(request, "You don't have permission to access this page.")
        return redirect("quiz_app:dashboard")
    
    if not request.user.student_profile:
        messages.error(request, "Student profile not found. Please contact administrator.")
        return redirect("quiz_app:dashboard")
    return redirect("/app/student/attempts")


def _attempt_review_snapshot(attempt, quiz, questions, responses):
    configuration = attempt.configuration_snapshot or {}
    quiz_snapshot = configuration.get("quiz", {})
    question_snapshots = configuration.get("questions", {})
    if not question_snapshots:
        return quiz, list(questions), list(responses)

    quiz = copy.copy(quiz)
    for field in (
        "title",
        "description",
        "instructions",
        "time_limit",
        "total_marks",
        "passing_marks",
        "show_results_immediately",
        "show_correct_answers",
        "allow_review",
    ):
        if field in quiz_snapshot:
            setattr(quiz, field, quiz_snapshot[field])

    live_questions = {question.pk: question for question in questions}
    question_ids = attempt.question_order or [
        int(question_id) for question_id in question_snapshots
    ]
    review_questions = []
    review_questions_by_id = {}
    choices_by_question = {}

    for position, question_id in enumerate(question_ids, start=1):
        question_snapshot = question_snapshots.get(str(question_id))
        if question_snapshot is None:
            continue

        question = live_questions.get(question_id)
        if question is None:
            question = Question(
                pk=question_id,
                quiz=quiz,
                school=attempt.school,
                question_type=question_snapshot.get("question_type", "essay"),
                question_text=question_snapshot.get("question_text", ""),
                marks=question_snapshot.get("marks", 1),
                order=question_snapshot.get("order", position),
            )
        else:
            question = copy.copy(question)
            question.quiz = quiz

        for field in (
            "question_text",
            "question_type",
            "marks",
            "correct_answer_text",
            "explanation",
            "order",
            "config",
            "negative_marks",
            "partial_credit",
        ):
            if field in question_snapshot:
                setattr(question, field, question_snapshot[field])
        question.order = question_snapshot.get("order", position)

        choices = []
        choice_map = {}
        for choice_id, choice_snapshot in question_snapshot.get("choices", {}).items():
            choice = AnswerChoice(
                pk=int(choice_id),
                question=question,
                school=attempt.school,
                choice_text=choice_snapshot.get("text", ""),
                is_correct=choice_snapshot.get("is_correct", False),
                order=choice_snapshot.get("order", 0),
                partial_credit=choice_snapshot.get("partial_credit", 0),
            )
            choices.append(choice)
            choice_map[choice.pk] = choice
        question._prefetched_objects_cache = {
            **getattr(question, "_prefetched_objects_cache", {}),
            "answer_choices": choices,
        }
        review_questions.append(question)
        review_questions_by_id[question.pk] = question
        choices_by_question[question.pk] = choice_map

    review_responses = []
    for response in responses:
        response = copy.copy(response)
        response.question = review_questions_by_id.get(
            response.question_id, response.question
        )
        selected_choice = choices_by_question.get(
            response.question_id, {}
        ).get(response.selected_choice_id)
        if selected_choice:
            response.selected_choice = selected_choice
        response._prefetched_objects_cache = {
            **getattr(response, "_prefetched_objects_cache", {}),
            "selected_choices": [
                choices_by_question.get(response.question_id, {})[choice.pk]
                for choice in response.selected_choices.all()
                if choice.pk in choices_by_question.get(response.question_id, {})
            ],
        }
        review_responses.append(response)

    return quiz, review_questions, review_responses


@login_required
@require_http_methods(["GET"])
def student_quiz_result_detail_view(request, attempt_id):
    """
    Display detailed results of a specific quiz attempt for the student.
    Shows all questions with student's answers, correct answers, and feedback.
    """
    if request.user.role != "student":
        messages.error(request, "You don't have permission to access this page.")
        return redirect("quiz_app:dashboard")
    
    if not request.user.student_profile:
        messages.error(request, "Student profile not found. Please contact administrator.")
        return redirect("quiz_app:dashboard")
    
    student = request.user.student_profile
    school = request.user.school
    
    # Get attempt - ensure it belongs to this student
    attempt = get_object_or_404(
        QuizAttempt,
        pk=attempt_id,
        student=student,
        school=school,
        quiz__school=school,
        student__school=school,
        is_submitted=True
    )
    return redirect(f"/app/student/attempts/{attempt.pk}/result")


@login_required
@require_http_methods(["GET"])
def student_quiz_result_print_view(request, attempt_id):
    """
    Route student quiz result printing through the React report.
    """
    if request.user.role != "student":
        messages.error(request, "You don't have permission to access this page.")
        return redirect("quiz_app:dashboard")
    
    if not request.user.student_profile:
        messages.error(request, "Student profile not found. Please contact administrator.")
        return redirect("quiz_app:dashboard")
    
    student = request.user.student_profile
    school = request.user.school
    
    attempt = get_object_or_404(
        QuizAttempt,
        pk=attempt_id,
        student=student,
        school=school,
        quiz__school=school,
        student__school=school,
        is_submitted=True
    )
    return redirect(f"/app/student/attempts/{attempt.pk}/result/print")
