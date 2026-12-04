import csv
import io
import json
import math
import re
import zipfile
from copy import deepcopy
from datetime import datetime
from itertools import islice

from django.contrib.auth.hashers import make_password
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import F, Max, Q
from django.db.models.deletion import ProtectedError
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone

from ..models import (
    AcademicYear,
    AnswerChoice,
    Class,
    Question,
    Quiz,
    QuizAttempt,
    QuizCategory,
    QuestionGroup,
    QuizSection,
    QuizResponse,
    Subject,
    Teacher,
    TeacherSubjectAssignment,
    Term,
    schedule_quiz_analytics_refresh,
)
from ..question_types import requires_manual_grading
from ..utils.grading import passing_marks_for

MAX_IMPORT_FILE_SIZE = 5 * 1024 * 1024
MAX_IMPORT_ROWS = 5000
MAX_IMPORT_COLUMNS = 64
VALID_QUESTION_TYPES = [
    "multiple_choice",
    "true_false",
    "short_answer",
    "fill_blank",
    "matching",
    "ordering",
    "essay",
    "numeric",
    "math_expression",
]


class AssessmentConflict(Exception):
    def __init__(self, code, message, fields=None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.fields = fields


def _int(value, field, default=None, required=False):
    if value in (None, ""):
        if required:
            raise ValidationError({field: ["This field is required."]})
        return default
    try:
        return int(value)
    except (TypeError, ValueError) as error:
        raise ValidationError({field: ["Enter a valid integer."]}) from error


def _validate_marks(value):
    if value in (None, ""):
        raise ValidationError({"marks": ["Marks must be a whole number of at least 1."]})
    if isinstance(value, bool):
        raise ValidationError({"marks": ["Marks must be a whole number of at least 1."]})
    try:
        val_str = str(value).strip() if isinstance(value, str) else value
        num = float(val_str)
        if not num.is_integer() or num < 1:
            raise ValueError
        return int(num)
    except (TypeError, ValueError):
        raise ValidationError({"marks": ["Marks must be a whole number of at least 1."]})


def _float(value, field, default=0.0):
    if value in (None, ""):
        return default
    try:
        val = float(value)
        if not math.isfinite(val):
            raise ValidationError({field: ["Enter a valid finite number."]})
        return val
    except (TypeError, ValueError) as error:
        raise ValidationError({field: ["Enter a valid number."]}) from error


def _flag(data, key, default=False):
    if key not in data:
        return default
    value = data[key]
    if isinstance(value, bool):
        return value
    return str(value).lower() in {"on", "true", "1", "yes"}


def _text(data, key, default=""):
    value = data.get(key, default)
    if value is None:
        return default
    return str(value).strip()


def _ids(value):
    if value in (None, ""):
        return []
    if isinstance(value, (list, tuple)):
        raw = value
    else:
        raw = [value]
    try:
        return [int(item) for item in raw if item not in (None, "")]
    except (TypeError, ValueError) as error:
        raise ValidationError({"ids": ["IDs must be integers."]}) from error


def _parse_datetime(value):
    if not value:
        return None
    if isinstance(value, datetime):
        return timezone.make_aware(value) if timezone.is_naive(value) else value
    text = str(value).strip().replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        try:
            parsed = datetime.strptime(text, "%Y-%m-%dT%H:%M")
        except ValueError:
            return None
    if timezone.is_naive(parsed):
        return timezone.make_aware(parsed)
    return parsed


def writable_quiz(user, school, quiz_id, lock=False):
    quizzes = Quiz.objects.filter(pk=quiz_id, school=school)
    if lock:
        quizzes = quizzes.select_for_update()
    if user.role == "teacher":
        teacher = getattr(user, "teacher_profile", None)
        if not teacher:
            raise Http404("Quiz not found.")
        quizzes = quizzes.filter(teacher=teacher)
    quiz = quizzes.first()
    if quiz is None:
        raise Http404("Quiz not found.")
    return quiz


def get_staff_school(user):
    if getattr(user, "role", None) not in {"teacher", "admin"}:
        raise PermissionDenied("Teacher or Admin role required.")
    school = getattr(user, "school", None)
    if school is None:
        raise PermissionDenied("A valid school association is required.")
    if user.role == "teacher" and not getattr(user, "teacher_profile", None):
        raise PermissionDenied("Teacher profile not found.")
    return school


def _classes_for_ids(school, class_ids):
    classes = Class.objects.filter(pk__in=class_ids, school=school)
    if len(set(class_ids)) != classes.count():
        raise ValidationError({"classes": ["One or more selected classes are invalid."]})
    return classes


def _academic_context(school, data, existing=None):
    academic_year_id = data.get("academic_year") or data.get("academic_year_id")
    term_id = data.get("term") or data.get("term_id")
    if not academic_year_id and not term_id:
        if existing:
            return existing.academic_year, existing.term
        return getattr(school, "current_academic_year", None), getattr(school, "current_term", None)
    if term_id and not academic_year_id:
        raise ValidationError({"academic_year": ["Select an academic year for the selected term."]})
    academic_year = None
    term = None
    if academic_year_id:
        academic_year = AcademicYear.objects.filter(pk=academic_year_id, school=school).first()
        if academic_year is None:
            raise ValidationError({"academic_year": ["Invalid academic year selected."]})
        if term_id:
            term = Term.objects.filter(pk=term_id, academic_year=academic_year, school=school).first()
            if term is None:
                raise ValidationError({"term": ["Invalid term selected."]})
    return academic_year, term


def _teacher_for_quiz(user, school, data, existing=None):
    if user.role == "admin":
        teacher_id = data.get("teacher") or data.get("teacher_id")
        if existing and not teacher_id:
            return existing.teacher
        if not teacher_id:
            raise ValidationError({"teacher": ["Teacher is required."]})
        teacher = Teacher.objects.filter(pk=teacher_id, school=school).first()
        if teacher is None:
            raise ValidationError({"teacher": ["Invalid teacher selected."]})
        return teacher
    return user.teacher_profile


def _subject_for_quiz(user, school, teacher, data, existing=None):
    subject_id = data.get("subject") or data.get("subject_id")
    if existing and not subject_id:
        return existing.subject
    if not subject_id:
        raise ValidationError({"subject": ["Subject is required."]})
    subject = Subject.objects.filter(pk=subject_id, school=school).first()
    if subject is None:
        raise ValidationError({"subject": ["Invalid subject selected."]})
    if user.role == "teacher" and (existing is None or subject.pk != existing.subject_id):
        assigned = TeacherSubjectAssignment.objects.filter(
            teacher=teacher, subject=subject, school=school, is_active=True
        ).exists()
        if not assigned:
            raise ValidationError({
                "subject": [f'You are not assigned to teach "{subject.subject_name}".']
            })
    return subject


def save_quiz(user, school, data, quiz=None):
    title = _text(data, "title", quiz.title if quiz else "")
    if not title:
        raise ValidationError({"title": ["Quiz title is required."]})
    teacher = _teacher_for_quiz(user, school, data, quiz)
    subject = _subject_for_quiz(user, school, teacher, data, quiz)
    category = None
    category_id = data.get("category") or data.get("category_id") or None
    if category_id:
        category = QuizCategory.objects.filter(pk=category_id, school=school).first()
        if category is None:
            raise ValidationError({"category": ["Invalid category selected."]})
    academic_year, term = _academic_context(school, data, quiz)
    difficulty = _text(data, "difficulty", quiz.difficulty if quiz else "medium") or "medium"
    if quiz is None:
        quiz = Quiz(school=school)
    quiz.title = title
    quiz.description = _text(data, "description") or None
    quiz.instructions = _text(data, "instructions") or None
    quiz.subject = subject
    quiz.category = category
    quiz.teacher = teacher
    quiz.academic_year = academic_year
    quiz.term = term
    quiz.difficulty = difficulty
    time_limit = _int(data.get("time_limit"), "time_limit", quiz.time_limit if quiz else 0)
    if time_limit < 0:
        raise ValidationError({"time_limit": ["Time limit cannot be negative."]})
    quiz.time_limit = time_limit
    if "pass_percentage" in data and data["pass_percentage"] not in (None, ""):
        try:
            pct = float(data["pass_percentage"])
            if not (0.0 <= pct <= 100.0):
                raise ValidationError({"pass_percentage": ["Pass percentage must be between 0 and 100."]})
            quiz.pass_percentage = pct
            quiz.passing_marks = passing_marks_for(quiz.total_marks, pct)
        except (ValueError, TypeError):
            raise ValidationError({"pass_percentage": ["Enter a valid pass percentage."]})
    elif "passing_marks" in data:
        quiz.passing_marks = _int(data.get("passing_marks"), "passing_marks", 0) or 0
        if quiz.total_marks > 0:
            quiz.pass_percentage = round((quiz.passing_marks / quiz.total_marks) * 100.0, 1)
    quiz.max_attempts = _int(data.get("max_attempts"), "max_attempts", quiz.max_attempts if quiz else 1) or 1
    raw_available_from = data.get("available_from", quiz.available_from if quiz else None)
    raw_available_until = data.get("available_until", quiz.available_until if quiz else None)
    available_from = _parse_datetime(raw_available_from)
    available_until = _parse_datetime(raw_available_until)
    if raw_available_from and available_from is None:
        raise ValidationError({"available_from": ["Enter a valid date and time."]})
    if raw_available_until and available_until is None:
        raise ValidationError({"available_until": ["Enter a valid date and time."]})
    if available_from and available_until and available_from >= available_until:
        raise ValidationError({"available_until": ["Available until date must be after available from date."]})
    quiz.available_from = available_from
    quiz.available_until = available_until
    quiz.randomize_questions = _flag(data, "randomize_questions", quiz.randomize_questions if quiz else False)
    quiz.randomize_answers = _flag(data, "randomize_answers", quiz.randomize_answers if quiz else False)
    was_showing_results = quiz.show_results_immediately
    quiz.show_results_immediately = _flag(
        data, "show_results_immediately", quiz.show_results_immediately
    )
    if quiz.show_results_immediately != was_showing_results:
        quiz.results_released_at = None
    quiz.show_correct_answers = _flag(data, "show_correct_answers", quiz.show_correct_answers if quiz else False)
    quiz.allow_review = _flag(data, "allow_review", quiz.allow_review)
    quiz.require_password = _flag(data, "require_password", quiz.require_password if quiz else False)
    if quiz.require_password:
        raw_password = _text(data, "quiz_password")
        if raw_password:
            quiz.quiz_password = make_password(raw_password)
        elif not quiz.quiz_password:
            raise ValidationError({"quiz_password": ["Password is required when 'Require password' is enabled."]})
    else:
        quiz.quiz_password = None
    quiz.save()
    if "classes" in data or "class_ids" in data:
        class_ids = _ids(data.get("classes") or data.get("class_ids"))
        classes = _classes_for_ids(school, class_ids) if class_ids else Class.objects.none()
        quiz.classes.set(classes)
    return quiz


def _validate_quiz_sections(quiz):
    for section in quiz.sections.filter(school_id=quiz.school_id):
        if section.choose_n is None:
            continue
        questions = Question.objects.filter(
            quiz=quiz, school_id=quiz.school_id, section=section
        )
        count = questions.count()
        if section.choose_n > count:
            raise ValidationError({
                "choose_n": ["Choose-N cannot exceed the number of questions in this section."]
            })
        if questions.values_list("marks", flat=True).distinct().count() > 1:
            raise ValidationError({
                "choose_n": ["All questions in a Choose-N section must have equal marks."]
            })


def save_quiz_section(quiz, school, data, section=None):
    title = _text(data, "title", section.title if section else "")
    if not title:
        raise ValidationError({"title": ["Section title is required."]})
    if section is None:
        order = _int(
            data.get("order"),
            "order",
            (quiz.sections.aggregate(max_order=Max("order"))["max_order"] or 0) + 1,
        )
        section = QuizSection(quiz=quiz, school=school)
    else:
        order = _int(data.get("order"), "order", section.order)
    if order < 1:
        raise ValidationError({"order": ["Section order must be a positive integer."]})
    section.title = title
    section.instructions = _text(data, "instructions", section.instructions if section.pk else "")
    section.order = order
    for name in ("time_limit_minutes", "choose_n"):
        if name not in data:
            continue
        value = data.get(name)
        if value in (None, ""):
            setattr(section, name, None)
        else:
            parsed = _int(value, name, required=True)
            if parsed < 1:
                raise ValidationError({name: ["Enter a positive integer or leave this field empty."]})
            setattr(section, name, parsed)
    section.full_clean()
    section.save()
    _validate_quiz_sections(quiz)
    quiz.calculate_total_marks()
    return section


def delete_quiz_section(quiz, school, section_id):
    section = get_object_or_404(
        QuizSection.objects.select_for_update(), pk=section_id, quiz=quiz, school=school
    )
    section.delete()
    quiz.calculate_total_marks()


def reorder_quiz_sections(quiz, school, section_ids):
    ids = _ids(section_ids)
    if len(ids) != len(set(ids)):
        raise ValidationError({"section_ids": ["Section IDs must be unique."]})
    valid = set(
        quiz.sections.filter(school=school, pk__in=ids).values_list("pk", flat=True)
    )
    if valid != set(ids) or len(ids) != quiz.sections.filter(school=school).count():
        raise ValidationError({"section_ids": ["Provide every section in this quiz exactly once."]})
    for index, section_id in enumerate(ids, start=1):
        QuizSection.objects.filter(pk=section_id, quiz=quiz, school=school).update(order=index)


def save_question_group(quiz, school, data, group=None):
    title = _text(data, "title", group.title if group else "")
    if not title:
        raise ValidationError({"title": ["Group title is required."]})
    section_id = data.get("section_id", group.section_id if group else None)
    section = None
    if section_id not in (None, ""):
        section = QuizSection.objects.filter(
            pk=section_id, quiz=quiz, school=school
        ).first()
        if section is None:
            raise ValidationError({"section_id": ["Section does not belong to this quiz."]})
    order = _int(
        data.get("order"),
        "order",
        group.order if group else (
            quiz.question_groups.filter(section=section).aggregate(max_order=Max("order"))["max_order"] or 0
        ) + 1,
    )
    if order < 1:
        raise ValidationError({"order": ["Group order must be a positive integer."]})
    if group is None:
        group = QuestionGroup(quiz=quiz, school=school)
    group.title = title
    group.section = section
    group.stimulus_text = _text(data, "stimulus_text", group.stimulus_text if group.pk else "")
    group.order = order
    group.full_clean()
    group.save()
    return group


def delete_question_group(quiz, school, group_id):
    group = get_object_or_404(
        QuestionGroup.objects.select_for_update(), pk=group_id, quiz=quiz, school=school
    )
    group.delete()


def reorder_question_groups(quiz, school, section_id, group_ids):
    section = None
    if section_id not in (None, ""):
        section = QuizSection.objects.filter(
            pk=section_id, quiz=quiz, school=school
        ).first()
        if section is None:
            raise ValidationError({"section_id": ["Section does not belong to this quiz."]})
    ids = _ids(group_ids)
    if len(ids) != len(set(ids)):
        raise ValidationError({"group_ids": ["Group IDs must be unique."]})
    groups = quiz.question_groups.filter(school=school, section=section)
    valid = set(groups.filter(pk__in=ids).values_list("pk", flat=True))
    if valid != set(ids) or len(ids) != groups.count():
        raise ValidationError({"group_ids": ["Provide every group in this section exactly once."]})
    for index, group_id in enumerate(ids, start=1):
        QuestionGroup.objects.filter(
            pk=group_id, quiz=quiz, school=school, section=section
        ).update(order=index)


def assign_questions(quiz, school, data):
    question_ids = _ids(data.get("question_ids"))
    replace = _flag(data, "replace")
    if (not question_ids and not (replace and data.get("section_id"))) or len(question_ids) != len(set(question_ids)):
        raise ValidationError({"question_ids": ["Select one or more unique question IDs."]})

    section_id = data.get("section_id")
    section = None
    if section_id not in (None, ""):
        section = QuizSection.objects.filter(
            pk=section_id, quiz=quiz, school=school
        ).first()
        if section is None:
            raise ValidationError({"section_id": ["Section does not belong to this quiz."]})

    group_id = data.get("group_id")
    group = None
    if group_id not in (None, ""):
        group = QuestionGroup.objects.filter(
            pk=group_id, quiz=quiz, school=school
        ).first()
        if group is None or group.section_id != (section.pk if section else None):
            raise ValidationError({
                "group_id": ["Group must belong to the selected quiz and section."]
            })

    questions = list(
        Question.objects.select_for_update().filter(
            pk__in=question_ids, quiz=quiz, school=school
        )
    )
    if len(questions) != len(question_ids):
        raise ValidationError({"question_ids": ["One or more questions do not belong to this quiz."]})
    if replace and section:
        quiz.questions.filter(
            school=school, section=section
        ).exclude(pk__in=question_ids).update(section=None, group=None)
    for question in questions:
        question.section = section
        question.group = group
        question.full_clean(exclude=["answer_choices"])
        question.save(update_fields=["section", "group"])
    _validate_quiz_sections(quiz)
    quiz.calculate_total_marks()
    return questions


def delete_quiz(quiz, school):
    quiz = Quiz.objects.select_for_update().get(pk=quiz.pk, school=school)
    if quiz.attempts.exists():
        raise AssessmentConflict(
            "QUIZ_HAS_ATTEMPTS",
            "This quiz has recorded attempts and cannot be deleted without erasing assessment history.",
        )
    title = quiz.title
    quiz.delete()
    return title


def update_quiz_status(quiz, status):
    if status not in {"draft", "published", "archived"}:
        raise ValidationError({"status": ["Invalid status."]})
    if status == "published":
        sections = list(quiz.sections.filter(school_id=quiz.school_id).order_by("order", "pk"))
        empty_section = next(
            (
                section
                for section in sections
                if not section.questions.filter(school_id=quiz.school_id).exists()
            ),
            None,
        )
        if empty_section:
            message = f'Section "{empty_section.title}" must contain at least one question before publishing.'
            raise AssessmentConflict("SECTION_EMPTY", message, {"sections": [message]})
        if sections:
            unsectioned_count = quiz.questions.filter(
                school_id=quiz.school_id, section__isnull=True
            ).count()
            if unsectioned_count:
                message = (
                    f"{unsectioned_count} question(s) must be assigned to a section before publishing."
                )
                raise AssessmentConflict(
                    "QUESTION_UNSECTIONED", message, {"questions": [message]}
                )
        if not quiz.questions.filter(school_id=quiz.school_id).exists():
            raise AssessmentConflict(
                "QUIZ_NO_QUESTIONS",
                "Add at least one question before publishing this quiz.",
                {"questions": ["Add at least one question before publishing."]},
            )
        invalid_question_numbers = [
            number
            for number, question in enumerate(
                quiz.questions.filter(school_id=quiz.school_id).order_by("order", "pk"),
                start=1,
            )
            if not question.is_valid()
        ]
        if invalid_question_numbers:
            numbers = ", ".join(str(number) for number in invalid_question_numbers)
            question_label = "Question" if len(invalid_question_numbers) == 1 else "Questions"
            verb = "has" if len(invalid_question_numbers) == 1 else "have"
            answer_key_issue = (
                "a missing or invalid answer key"
                if len(invalid_question_numbers) == 1
                else "missing or invalid answer keys"
            )
            message = f"{question_label} {numbers} {verb} {answer_key_issue}."
            raise AssessmentConflict(
                "QUESTION_INVALID",
                message,
                {
                    "questions": [
                        f"Question {number} has a missing or invalid answer key."
                        for number in invalid_question_numbers
                    ]
                },
            )
        if not quiz.classes.filter(school_id=quiz.school_id).exists():
            raise AssessmentConflict(
                "QUIZ_NO_CLASSES",
                "Assign at least one class before publishing this quiz.",
                {"classes": ["Assign at least one class before publishing."]},
            )
        if quiz.available_from and quiz.available_until and quiz.available_from >= quiz.available_until:
            raise AssessmentConflict(
                "INVALID_AVAILABILITY_DATES",
                "The availability end must be after its start.",
                {"available_until": ["Available until date must be after available from date."]},
            )
        if quiz.time_limit is None or quiz.time_limit < 0:
            raise AssessmentConflict(
                "INVALID_TIME_LIMIT",
                "The time limit must be zero (untimed) or a positive number of minutes.",
                {"time_limit": ["Time limit cannot be negative."]},
            )
    quiz.status = status
    quiz.save(update_fields=["status"])
    return quiz


def release_quiz_results(quiz):
    if quiz.status != "published":
        raise AssessmentConflict(
            "QUIZ_NOT_PUBLISHED",
            "Publish the quiz before releasing results.",
        )
    if quiz.show_results_immediately:
        raise AssessmentConflict(
            "RESULTS_ALREADY_IMMEDIATE",
            "This quiz already shows results immediately.",
        )
    if quiz.results_released_at is None:
        quiz.results_released_at = timezone.now()
        quiz.save(update_fields=["results_released_at"])
    return quiz


def _question_config(question_type, data):
    config = data.get("config")
    if config is None:
        return None
    if isinstance(config, str):
        try:
            config = json.loads(config or "{}")
        except json.JSONDecodeError as error:
            raise ValidationError({"config": ["Invalid question configuration."]}) from error
    from ..question_types import get_question_type

    try:
        return get_question_type(question_type).validate_config(config)
    except (TypeError, ValueError) as error:
        raise ValidationError({"config": [f"Invalid question configuration: {error}"]}) from error


def _apply_text_answer(question, data):
    correct_answer = _text(data, "correct_answer")
    if question.question_type in {"matching", "ordering"} and not correct_answer:
        raise ValidationError({"correct_answer": ["A correct answer is required for this question type."]})
    if question.question_type == "ordering":
        items = [item.strip() for item in correct_answer.split(";") if item.strip()]
        if len(items) < 2 or len({item.casefold() for item in items}) != len(items):
            raise ValidationError({
                "correct_answer": ["Ordering questions require at least two distinct items separated by semicolons."]
            })
        correct_answer = "; ".join(items)
    if question.question_type == "matching" and any(
        "=" not in pair for pair in correct_answer.split(";") if pair.strip()
    ):
        raise ValidationError({"correct_answer": ["Each matching pair must use the left=right format."]})
    question.correct_answer_text = correct_answer or None
    question.save(update_fields=["correct_answer_text"])


def _choice_payload(data):
    choices = data.get("choices")
    if isinstance(choices, list):
        return [
            {
                "id": item.get("id"),
                "text": str(item.get("text") or item.get("choice_text") or "").strip(),
                "is_correct": bool(item.get("is_correct")),
            }
            for item in choices
            if isinstance(item, dict)
        ]
    texts = data.get("choice_text") or []
    ids = data.get("choice_id") or []
    correct = {str(item) for item in (data.get("is_correct") or [])}
    if not isinstance(texts, list):
        texts = [texts]
    if not isinstance(ids, list):
        ids = [ids]
    payload = []
    index = 0
    for idx, text in enumerate(texts):
        cleaned = str(text or "").strip()
        if not cleaned:
            continue
        choice_id = ids[idx] if idx < len(ids) else ""
        payload.append({
            "id": choice_id,
            "text": cleaned,
            "is_correct": str(index) in correct,
        })
        index += 1
    return payload


def _sync_true_false(question, school, data):
    tf_correct = _text(data, "tf_correct").lower()
    if tf_correct not in {"true", "false"}:
        existing = question.answer_choices.filter(is_correct=True).first()
        tf_correct = "false" if existing and existing.choice_text.strip().lower() == "false" else "true"
    true_choice = question.answer_choices.filter(choice_text="True").first()
    false_choice = question.answer_choices.filter(choice_text="False").first()
    if true_choice is None:
        true_choice = AnswerChoice.objects.create(
            question=question, choice_text="True", is_correct=tf_correct == "true", order=1, school=school
        )
    else:
        true_choice.is_correct = tf_correct == "true"
        true_choice.order = 1
        true_choice.save()
    if false_choice is None:
        false_choice = AnswerChoice.objects.create(
            question=question, choice_text="False", is_correct=tf_correct == "false", order=2, school=school
        )
    else:
        false_choice.is_correct = tf_correct == "false"
        false_choice.order = 2
        false_choice.save()
    extras = question.answer_choices.exclude(pk__in=[true_choice.pk, false_choice.pk])
    if extras.exists():
        try:
            extras.delete()
        except ProtectedError as error:
            raise AssessmentConflict(
                "CHOICE_HAS_ATTEMPTS",
                "Answer choices in quizzes with attempts cannot be removed.",
            ) from error


def _sync_multiple_choice(question, school, data):
    payload = [item for item in _choice_payload(data) if item["text"]]
    existing = {choice.pk: choice for choice in question.answer_choices.all()}
    processed = set()
    for index, item in enumerate(payload):
        choice_id = item["id"]
        try:
            choice_id = int(choice_id) if choice_id not in (None, "") else None
        except (TypeError, ValueError):
            choice_id = None
        if choice_id in existing:
            choice = existing[choice_id]
            choice.choice_text = item["text"]
            choice.is_correct = item["is_correct"]
            choice.order = index + 1
            choice.save()
            processed.add(choice_id)
        else:
            created = AnswerChoice.objects.create(
                question=question,
                choice_text=item["text"],
                is_correct=item["is_correct"],
                order=index + 1,
                school=school,
            )
            processed.add(created.pk)
    removed = [choice for pk, choice in existing.items() if pk not in processed]
    if removed:
        try:
            for choice in removed:
                choice.delete()
        except ProtectedError as error:
            raise AssessmentConflict(
                "CHOICE_HAS_ATTEMPTS",
                "Answer choices in quizzes with attempts cannot be removed.",
            ) from error


def save_question(quiz, school, data, question=None):
    question_type = _text(data, "question_type", question.question_type if question else "multiple_choice") or "multiple_choice"
    if question is None and question_type not in VALID_QUESTION_TYPES:
        raise ValidationError({"question_type": ["Invalid question type."]})
    question_text = _text(data, "question_text")
    if not question_text:
        raise ValidationError({"question_text": ["Question text is required."]})
    if "marks" in data:
        marks = _validate_marks(data.get("marks"))
    else:
        marks = question.marks if question else 1
    order = data.get("order")
    if not order:
        order = (Question.objects.filter(quiz=quiz).aggregate(max_order=Max("order"))["max_order"] or 0) + 1
    else:
        order = _int(order, "order", 1)
    if question is None:
        question = Question(quiz=quiz, question_type=question_type, school=school)
    question.question_text = question_text
    question.marks = marks
    question.order = order
    question.explanation = _text(data, "explanation") or None
    question.difficulty = _text(data, "difficulty", "medium") or "medium"
    question.negative_marks = _float(data.get("negative_marks"), "negative_marks")
    question.is_required = _flag(data, "is_required", True)
    config = _question_config(question.question_type, data)
    if config is not None:
        question.config = config
    question.save()
    if question.question_type == "true_false":
        payload = dict(data)
        if payload.get("choice_text") and not _text(payload, "tf_correct"):
            correct = {str(item) for item in (payload.get("is_correct") or [])}
            payload["tf_correct"] = "true" if "0" in correct or not correct else "false"
        _sync_true_false(question, school, payload)
    elif question.question_type == "multiple_choice":
        _sync_multiple_choice(question, school, data)
    elif question.question_type in {"short_answer", "fill_blank", "matching", "ordering", "numeric", "math_expression"}:
        _apply_text_answer(question, data)
    _validate_quiz_sections(quiz)
    quiz.calculate_total_marks()
    return question


def delete_question(quiz, school, question_id):
    quiz = Quiz.objects.select_for_update().get(pk=quiz.pk, school=school)
    question = get_object_or_404(
        Question.objects.select_for_update(), pk=question_id, quiz=quiz, school=school
    )
    if quiz.attempts.exists():
        raise AssessmentConflict(
            "QUESTION_HAS_ATTEMPTS",
            "Questions in a quiz with attempts cannot be deleted.",
        )
    try:
        question.delete()
    except ProtectedError as error:
        raise AssessmentConflict(
            "QUESTION_HAS_ATTEMPTS",
            "This question cannot be deleted because it is referenced by existing records.",
        ) from error
    _validate_quiz_sections(quiz)
    quiz.calculate_total_marks()


def bulk_delete_questions(quiz, school, question_ids):
    ids = _ids(question_ids)
    if not ids:
        raise ValidationError({"question_ids": ["No questions selected."]})
    if len(ids) != len(set(ids)):
        raise ValidationError({"question_ids": ["Question IDs must be unique."]})
    questions = Question.objects.filter(pk__in=ids, quiz=quiz, school=school)
    if questions.count() != len(ids):
        raise ValidationError({"question_ids": ["One or more questions do not belong to this quiz."]})
    if quiz.attempts.exists():
        raise AssessmentConflict(
            "QUESTION_HAS_ATTEMPTS",
            "Questions in a quiz with attempts cannot be deleted.",
        )
    questions.delete()
    _validate_quiz_sections(quiz)
    quiz.calculate_total_marks()
    return len(ids)


def reorder_questions(quiz, school, question_ids):
    data_orders = question_ids or []
    if data_orders and isinstance(data_orders[0], dict):
        parsed = []
        seen = set()
        for item in data_orders:
            question_id = _int(item.get("question_id"), "question_ids", required=True)
            order = _int(item.get("order"), "question_ids", required=True)
            if order < 1 or question_id in seen:
                raise ValidationError({"question_ids": ["Question orders must be positive and IDs unique."]})
            seen.add(question_id)
            parsed.append((question_id, order))
    else:
        ids = _ids(data_orders)
        if len(ids) != len(set(ids)):
            raise ValidationError({"question_ids": ["Question IDs must be unique."]})
        parsed = [(question_id, index + 1) for index, question_id in enumerate(ids)]
        seen = set(ids)
    valid = set(Question.objects.filter(quiz=quiz, school=school, pk__in=seen).values_list("pk", flat=True))
    if valid != seen:
        raise ValidationError({"question_ids": ["One or more questions do not belong to this quiz."]})
    with transaction.atomic():
        for question_id, order in parsed:
            Question.objects.filter(pk=question_id, quiz=quiz, school=school).update(order=order)


def duplicate_question(quiz, school, question):
    max_order = Question.objects.filter(quiz=quiz).aggregate(max_order=Max("order"))["max_order"] or 0
    new_question = Question(
        quiz=quiz,
        question_type=question.question_type,
        question_text=question.question_text,
        marks=question.marks,
        order=max_order + 1,
        explanation=question.explanation,
        difficulty=question.difficulty,
        negative_marks=question.negative_marks,
        is_required=question.is_required,
        correct_answer_text=question.correct_answer_text,
        config=question.config,
        school=school,
    )
    new_question.save()
    if question.question_type in {"multiple_choice", "true_false"}:
        for choice in question.answer_choices.all():
            AnswerChoice.objects.create(
                question=new_question,
                choice_text=choice.choice_text,
                is_correct=choice.is_correct,
                order=choice.order,
                explanation=choice.explanation,
                partial_credit=choice.partial_credit,
                school=school,
            )
    quiz.calculate_total_marks()
    return new_question


def _read_question_import_rows(upload):
    if upload is None:
        raise ValidationError({"import_file": ["No file uploaded."]})
    if upload.size > MAX_IMPORT_FILE_SIZE:
        raise ValidationError({"import_file": ["File exceeds the 5 MB import limit."]})
    name = upload.name.lower()
    if name.endswith(".csv"):
        try:
            content = upload.read().decode("utf-8-sig")
            reader = csv.DictReader(io.StringIO(content), restkey="_extra_columns")
            headers = [str(header or "").strip().lower() for header in (reader.fieldnames or [])]
            rows = list(enumerate(islice(reader, MAX_IMPORT_ROWS + 1), start=2))
        except (UnicodeDecodeError, csv.Error) as error:
            raise ValidationError({"import_file": ["Unable to read the CSV file."]}) from error
    elif name.endswith(".xlsx"):
        try:
            from openpyxl import load_workbook
            from openpyxl.utils.exceptions import InvalidFileException

            upload.seek(0)
            workbook = load_workbook(upload, read_only=True, data_only=True)
            try:
                sheet = workbook.active
                header_row = next(sheet.iter_rows(min_row=1, max_row=1, values_only=True), ())
                headers = []
                for header in header_row:
                    if header is None or not str(header).strip():
                        break
                    headers.append(str(header).strip().lower())
                if len(headers) > MAX_IMPORT_COLUMNS:
                    raise ValidationError({
                        "import_file": [f"File exceeds the {MAX_IMPORT_COLUMNS}-column import limit."]
                    })
                rows = []
                for row_num, row in enumerate(sheet.iter_rows(min_row=2, values_only=True), start=2):
                    if any(value is not None for value in row):
                        if len(rows) >= MAX_IMPORT_ROWS:
                            raise ValidationError({
                                "import_file": [f"File exceeds the {MAX_IMPORT_ROWS}-row import limit."]
                            })
                        rows.append((row_num, {
                            header: str(row[index]).strip() if index < len(row) and row[index] is not None else ""
                            for index, header in enumerate(headers)
                        }))
            finally:
                workbook.close()
        except ImportError as error:
            raise ValidationError({"import_file": ["Excel support requires openpyxl."]}) from error
        except (zipfile.BadZipFile, OSError, ValueError, EOFError, InvalidFileException) as error:
            raise ValidationError({"import_file": ["Unable to read the XLSX file."]}) from error
    else:
        raise ValidationError({"import_file": ["Unsupported file format. Please use CSV or XLSX."]})

    if len(headers) > MAX_IMPORT_COLUMNS:
        raise ValidationError({
            "import_file": [f"File exceeds the {MAX_IMPORT_COLUMNS}-column import limit."]
        })
    if not headers or "question_text" not in headers:
        raise ValidationError({"import_file": ['File must contain a "question_text" column.']})
    if len(set(headers)) != len(headers):
        raise ValidationError({"import_file": ["Column names must be unique."]})
    if len(rows) > MAX_IMPORT_ROWS:
        raise ValidationError({
            "import_file": [f"File exceeds the {MAX_IMPORT_ROWS}-row import limit."]
        })
    normalized_rows = []
    for row_num, row in rows:
        values = {header: str(row.get(header) or "").strip() for header in headers}
        if row.get("_extra_columns"):
            values["_extra_columns"] = True
        normalized_rows.append({"row": row_num, "values": values})
    return normalized_rows


def _validate_question_import_row(row):
    from ..question_types import get_question_type

    question_text = row["question_text"].strip()
    question_type = (row.get("question_type") or "multiple_choice").strip().lower()
    marks_text = row.get("marks", "").strip()
    difficulty = (row.get("difficulty") or "medium").strip().lower()
    correct_answer = row.get("correct_answer", "").strip()
    errors = []
    if row.get("_extra_columns"):
        errors.append({"field": "row", "message": "Row has more values than the header columns."})

    if not question_text:
        errors.append({"field": "question_text", "message": "Question text is required."})
    if question_type not in VALID_QUESTION_TYPES:
        errors.append({"field": "question_type", "message": f"Unsupported question type: {question_type}."})
    try:
        marks = _validate_marks(marks_text or 1)
    except ValidationError:
        marks = 1
        errors.append({"field": "marks", "message": "Marks must be a positive whole number."})
    if difficulty not in {"easy", "medium", "hard"}:
        errors.append({"field": "difficulty", "message": "Difficulty must be easy, medium, or hard."})

    config = {}
    choices = []
    tf_correct = ""
    if question_type == "multiple_choice":
        choice_texts = [
            row.get(f"choice{index}", "").strip()
            for index in range(1, 11)
            if row.get(f"choice{index}", "").strip()
        ]
        if len(choice_texts) < 2:
            errors.append({"field": "choices", "message": "Add at least two non-empty choices."})
        correct_parts = [part.strip() for part in re.split(r"[,;|]", correct_answer) if part.strip()]
        correct_indices = set()
        for part in correct_parts:
            try:
                index = int(part) - 1
                if str(index + 1) != part or not 0 <= index < len(choice_texts):
                    raise ValueError
                correct_indices.add(index)
            except ValueError:
                matched = [index for index, choice in enumerate(choice_texts) if choice.casefold() == part.casefold()]
                if len(matched) != 1:
                    errors.append({"field": "correct_answer", "message": f"Could not identify one choice matching “{part}”."})
                else:
                    correct_indices.add(matched[0])
        if not correct_indices:
            errors.append({"field": "correct_answer", "message": "Specify at least one correct choice by number or exact text."})
        choices = [
            {"text": choice, "is_correct": index in correct_indices}
            for index, choice in enumerate(choice_texts)
        ]
        config = {"allow_multiple": len(correct_indices) > 1}
    elif question_type == "true_false":
        answer = correct_answer.casefold()
        if answer not in {"true", "t", "1", "false", "f", "2"}:
            errors.append({"field": "correct_answer", "message": "Use true or false as the correct answer."})
        else:
            tf_correct = "false" if answer in {"false", "f", "2"} else "true"
            choices = [
                {"text": "True", "is_correct": tf_correct == "true"},
                {"text": "False", "is_correct": tf_correct == "false"},
            ]
    elif question_type == "short_answer":
        answers = [answer.strip() for answer in re.split(r"[;|]", correct_answer) if answer.strip()]
        if not answers:
            errors.append({"field": "correct_answer", "message": "Provide at least one accepted answer."})
        config = {"accepted_answers": answers}
    elif question_type == "fill_blank":
        marker_count = len(re.findall(r"_{5,}", question_text))
        blank_groups = [
            [answer.strip() for answer in group.split("|") if answer.strip()]
            for group in correct_answer.split(";")
        ]
        blank_groups = [group for group in blank_groups if group]
        if marker_count == 0:
            errors.append({"field": "question_text", "message": "Add at least one blank marker (_____)."})
        if not blank_groups:
            errors.append({"field": "correct_answer", "message": "Provide accepted answers for each blank; use | for alternatives and ; between blanks."})
        elif len(blank_groups) != marker_count:
            errors.append({"field": "correct_answer", "message": f"Provide one answer group for each of the {marker_count} blank(s)."})
        config = {"accepted_answers": [], "blanks": blank_groups}
    elif question_type == "matching":
        pairs = []
        for part in correct_answer.split(";"):
            part = part.strip()
            if not part:
                continue
            if "=" not in part:
                errors.append({"field": "correct_answer", "message": "Each pair must use left=right, with pairs separated by semicolons."})
                continue
            left, right = part.split("=", 1)
            if not left.strip() or not right.strip():
                errors.append({"field": "correct_answer", "message": "Both sides of each matching pair are required."})
                continue
            pairs.append({"left": left.strip(), "right": right.strip()})
        if len(pairs) < 2:
            errors.append({"field": "correct_answer", "message": "Provide at least two matching pairs."})
        config = {"pairs": pairs}
    elif question_type == "ordering":
        items = [item.strip() for item in correct_answer.split(";") if item.strip()]
        if len(items) < 2 or len({item.casefold() for item in items}) != len(items):
            errors.append({"field": "correct_answer", "message": "Provide at least two distinct items separated by semicolons."})
        config = {"items": items}
    elif question_type == "essay":
        config = {"rubric": ""}
    elif question_type == "numeric":
        if not correct_answer:
            errors.append({"field": "correct_answer", "message": "Provide a numeric answer (optionally followed by a unit)."})
        else:
            from ..question_types.maths import _split_numeric_and_unit

            try:
                num_part, unit_part = _split_numeric_and_unit(correct_answer)
                config = {"raw_value": num_part, "value": num_part, "unit": unit_part}
            except ValueError as error:
                errors.append({"field": "correct_answer", "message": str(error)})
    elif question_type == "math_expression":
        answers = [answer.strip() for answer in correct_answer.split(";") if answer.strip()]
        if not answers:
            errors.append({"field": "correct_answer", "message": "Provide at least one accepted math expression."})
        config = {"accepted_answers": answers}

    if question_type in VALID_QUESTION_TYPES and not errors:
        try:
            config = get_question_type(question_type).validate_config(config)
        except (TypeError, ValueError) as error:
            errors.append({"field": "correct_answer", "message": str(error)})

    return {
        "question_type": question_type,
        "question_text": question_text,
        "marks": marks,
        "difficulty": difficulty,
        "explanation": row.get("explanation", "").strip(),
        "correct_answer": correct_answer,
        "tf_correct": tf_correct,
        "choices": choices,
        "config": config,
    }, errors


def import_questions(quiz, school, upload, dry_run=False, skip_invalid=False):
    rows = _read_question_import_rows(upload)
    checked_rows = []
    valid_payloads = []
    for item in rows:
        payload, errors = _validate_question_import_row(item["values"])
        checked_rows.append({
            "row": item["row"],
            "status": "invalid" if errors else "valid",
            "type": payload["question_type"],
            "text_preview": payload["question_text"][:120],
            "errors": errors,
        })
        if not errors:
            valid_payloads.append((item["row"], payload))

    invalid_count = len(checked_rows) - len(valid_payloads)
    summary = {
        "total": len(checked_rows),
        "valid": len(valid_payloads),
        "invalid": invalid_count,
    }
    if dry_run:
        return {"rows": checked_rows, "summary": summary}
    if invalid_count and not skip_invalid:
        return {
            "refused": True,
            "rows": checked_rows,
            "summary": summary,
            "imported": 0,
            "skipped": invalid_count,
        }

    imported = 0
    with transaction.atomic():
        for _, payload in valid_payloads:
            save_question(quiz, school, payload)
            imported += 1
    return {
        "rows": checked_rows,
        "summary": summary,
        "imported": imported,
        "skipped": invalid_count,
    }


def assign_classes(user, quiz, school, class_ids):
    if not quiz.subject_id:
        raise ValidationError({"quiz": ["Quiz must have a subject assigned before assigning classes."]})
    ids = _ids(class_ids)
    if not ids:
        raise ValidationError({"class_ids": ["Please select at least one class to assign."]})
    classes = Class.objects.filter(pk__in=ids, school=school)
    if classes.count() != len(ids):
        raise ValidationError({"class_ids": ["One or more selected classes are invalid."]})
    if user.role == "teacher":
        assigned = set(
            TeacherSubjectAssignment.objects.filter(
                teacher=user.teacher_profile,
                subject=quiz.subject,
                class_assigned__in=classes,
                is_active=True,
                school=school,
            ).values_list("class_assigned_id", flat=True)
        )
        selected = set(ids)
        if assigned != selected:
            names = Class.objects.filter(id__in=selected - assigned).values_list("name", flat=True)
            raise ValidationError({
                "class_ids": [
                    f'You are not assigned to teach "{quiz.subject.subject_name}" in the following class(es): {", ".join(names)}.'
                ]
            })
    quiz.classes.add(*classes)
    return classes.count()


def unassign_class(quiz, school, class_id):
    class_obj = get_object_or_404(Class, pk=class_id, school=school)
    if not quiz.classes.filter(pk=class_obj.pk, school=school).exists():
        raise Http404("Class is not assigned to this quiz")
    quiz.classes.remove(class_obj)
    return class_obj


def bulk_unassign_classes(quiz, school, class_ids):
    ids = _ids(class_ids)
    if not ids:
        raise ValidationError({"class_ids": ["No classes selected."]})
    if len(ids) != len(set(ids)):
        raise ValidationError({"class_ids": ["Class IDs must be unique."]})
    classes = Class.objects.filter(pk__in=ids, school=school, assigned_quizzes=quiz)
    if classes.count() != len(ids):
        raise ValidationError({"class_ids": ["One or more classes are invalid or not assigned to this quiz."]})
    quiz.classes.remove(*classes)
    return classes.count()


def set_quiz_classes(user, quiz, school, class_ids):
    if not isinstance(class_ids, (list, tuple)):
        raise ValidationError({"class_ids": ["Provide a list of class IDs."]})
    ids = _ids(class_ids)
    if len(ids) != len(set(ids)):
        raise ValidationError({"class_ids": ["Class IDs must be unique."]})
    if Class.objects.filter(pk__in=ids, school=school).count() != len(ids):
        raise ValidationError({"class_ids": ["One or more selected classes are invalid."]})

    assigned_ids = set(
        quiz.classes.filter(school=school).values_list("pk", flat=True)
    )
    selected_ids = set(ids)
    added_ids = selected_ids - assigned_ids
    removed_ids = assigned_ids - selected_ids

    if added_ids:
        assign_classes(user, quiz, school, list(added_ids))
    if removed_ids:
        bulk_unassign_classes(quiz, school, list(removed_ids))

    return len(added_ids), len(removed_ids)


def _response_queryset(user, school):
    responses = QuizResponse.objects.filter(
        school=school,
        attempt__school=school,
        attempt__quiz__school=school,
        attempt__student__school=school,
        question__school=school,
        question__quiz_id=F("attempt__quiz_id"),
    ).filter(Q(selected_choice__isnull=True) | Q(selected_choice__school=school))
    if user.role == "teacher":
        teacher = user.teacher_profile
        if not teacher:
            raise Http404("Teacher profile not found")
        responses = responses.filter(attempt__quiz__teacher=teacher)
    return responses


def get_manual_grading_responses(attempt, school, include_auto=False):
    responses = None if include_auto else getattr(
        attempt, "prefetched_grading_responses", None
    )
    if responses is None:
        responses = attempt.responses.filter(
            school=school,
            question__school=school,
            question__quiz_id=F("attempt__quiz_id"),
        ).filter(Q(selected_choice__isnull=True) | Q(selected_choice__school=school))
        responses = responses.select_related("question")

    if include_auto:
        return list(responses)

    question_snapshots = attempt.configuration_snapshot.get("questions", {})
    return [
        response
        for response in responses
        if requires_manual_grading(
            response.question,
            question_snapshots.get(str(response.question_id), {}),
        )
    ]


@transaction.atomic
def regrade_question(quiz, question_id, user, new_key_payload):
    if not isinstance(new_key_payload, dict):
        raise ValidationError({"new_key_payload": ["Answer key data must be an object."]})
    allowed_fields = {"choices", "tf_correct", "correct_answer", "config"}
    unknown_fields = set(new_key_payload) - allowed_fields
    if unknown_fields:
        raise ValidationError({
            "new_key_payload": ["Only answer-key fields may be changed during regrading."]
        })

    school = quiz.school
    question = get_object_or_404(
        Question.objects.select_for_update(), pk=question_id, quiz=quiz, school=school
    )
    question_data = {
        "question_type": question.question_type,
        "question_text": question.question_text,
        "marks": question.marks,
        "order": question.order,
        "explanation": question.explanation or "",
        "difficulty": question.difficulty,
        "negative_marks": question.negative_marks,
        "is_required": question.is_required,
        "config": deepcopy(question.config) if isinstance(question.config, dict) else {},
        "correct_answer": question.correct_answer_text or "",
    }
    if question.question_type == "multiple_choice":
        question_data["choices"] = [
            {
                "id": choice.pk,
                "text": choice.choice_text,
                "is_correct": choice.is_correct,
            }
            for choice in question.answer_choices.filter(school=school).order_by("order", "pk")
        ]
    question_data.update(new_key_payload)
    question = save_question(quiz, school, question_data, question)

    choice_snapshot = {
        str(choice.pk): {
            "text": choice.choice_text,
            "is_correct": choice.is_correct,
            "partial_credit": choice.partial_credit,
            "order": choice.order,
        }
        for choice in question.answer_choices.filter(school=school).order_by("order", "pk")
    }
    attempts = QuizAttempt.objects.select_for_update().filter(
        quiz=quiz, school=school
    ).order_by("pk")
    attempt_count = 0
    response_count = 0
    for attempt in attempts:
        configuration = deepcopy(attempt.configuration_snapshot)
        if not isinstance(configuration, dict):
            configuration = {}
        question_snapshots = configuration.setdefault("questions", {})
        if not isinstance(question_snapshots, dict):
            question_snapshots = {}
            configuration["questions"] = question_snapshots
        snapshot = question_snapshots.get(str(question.pk))
        if not isinstance(snapshot, dict):
            snapshot = {
                "question_id": question.pk,
                "order": question.order,
                "section_id": question.section_id,
                "group_id": question.group_id,
                "question_text": question.question_text,
                "question_type": question.question_type,
                "marks": question.marks,
                "negative_marks": question.negative_marks,
                "partial_credit": question.partial_credit,
                "explanation": question.explanation or "",
            }
        else:
            snapshot = dict(snapshot)
        snapshot["correct_answer_text"] = question.correct_answer_text or ""
        snapshot["config"] = deepcopy(question.config) if isinstance(question.config, dict) else {}
        if question.question_type in {"multiple_choice", "true_false"}:
            snapshot["choices"] = choice_snapshot
        question_snapshots[str(question.pk)] = snapshot
        attempt.configuration_snapshot = configuration
        attempt.save(update_fields=["configuration_snapshot"])

        responses = attempt.responses.filter(
            question_id=question.pk,
            school=school,
            question__school=school,
        ).filter(
            Q(selected_choice__isnull=True) | Q(selected_choice__school=school)
        ).select_related("question").prefetch_related("selected_choices")
        for response in responses:
            previous_marks = response.marks_awarded
            overridden = response.is_graded
            if not overridden and not requires_manual_grading(question, snapshot):
                response.check_correctness()
            response.grading_history = [
                *(response.grading_history or []),
                {
                    "action": "regrade",
                    "previous_marks_awarded": previous_marks,
                    "marks_awarded": response.marks_awarded,
                    "graded_by_id": user.pk,
                    "graded_at": timezone.now().isoformat(),
                    "grading_notes": "Regraded after the answer key was updated.",
                    "overridden": overridden,
                },
            ]
            response.save(update_fields=[
                "is_correct", "marks_awarded", "grading_history", "updated_at"
            ])
            response_count += 1

        attempt.calculate_score()
        attempt_count += 1

    schedule_quiz_analytics_refresh(quiz.pk, getattr(school, "pk", school))
    return {"attempt_count": attempt_count, "response_count": response_count}


def _attempt_queryset(user, school):
    attempts = QuizAttempt.objects.filter(
        school=school,
        quiz__school=school,
        student__school=school,
        is_submitted=True,
    )
    if user.role == "teacher":
        teacher = user.teacher_profile
        if not teacher:
            raise Http404("Teacher profile not found")
        attempts = attempts.filter(quiz__teacher=teacher)
    return attempts


def _max_marks(response):
    return response.attempt.configuration_snapshot.get("questions", {}).get(
        str(response.question_id), {}
    ).get("marks", response.question.marks)


def _apply_grade(response, user, marks_awarded, grading_notes):
    if not math.isfinite(marks_awarded):
        raise ValidationError({"marks_awarded": ["Enter a valid finite number."]})
    max_marks = _max_marks(response)
    if marks_awarded < 0:
        raise ValidationError({"marks_awarded": ["Marks cannot be negative."]})
    if marks_awarded > max_marks:
        raise ValidationError({
            "marks_awarded": [f"Marks cannot exceed the maximum marks for this question ({max_marks})."]
        })
    response.marks_awarded = marks_awarded
    response.grading_notes = grading_notes
    response.is_graded = True
    response.graded_by = user
    response.graded_at = timezone.now()
    response.grading_history = [
        *response.grading_history,
        {
            "marks_awarded": marks_awarded,
            "graded_by_id": user.pk,
            "graded_at": response.graded_at.isoformat(),
            "grading_notes": grading_notes,
        },
    ]
    question_type = response.attempt.configuration_snapshot.get(
        "questions", {}
    ).get(str(response.question_id), {}).get(
        "question_type", response.question.question_type
    )
    if question_type == "essay":
        response.is_correct = marks_awarded > 0
    else:
        response.is_correct = marks_awarded >= max_marks * 0.5
    response.save()


def _refresh_attempt_grading(attempt, school):
    attempt.calculate_score()
    manual_responses = get_manual_grading_responses(attempt, school)
    all_graded = all(item.is_graded for item in manual_responses)
    if all_graded and manual_responses:
        attempt.is_graded = True
        attempt.needs_grading = False
        attempt.save(update_fields=["is_graded", "needs_grading"])
    schedule_quiz_analytics_refresh(attempt.quiz_id, getattr(school, "pk", school))
    return all_graded


def grade_response(user, school, response_id, marks_awarded, grading_notes=""):
    response = get_object_or_404(_response_queryset(user, school), pk=response_id)
    marks_awarded = _float(marks_awarded, "marks_awarded")
    with transaction.atomic():
        _apply_grade(response, user, marks_awarded, grading_notes or "")
        all_graded = _refresh_attempt_grading(response.attempt, school)
    return response, all_graded


def bulk_grade_attempt(user, school, attempt_id, grades):
    attempt = get_object_or_404(_attempt_queryset(user, school), pk=attempt_id)
    if not grades:
        raise ValidationError({"grades": ["No grades provided."]})
    graded_count = 0
    errors = []
    with transaction.atomic():
        for item in grades:
            response_id = item.get("response_id")
            try:
                response = _response_queryset(user, school).get(pk=response_id, attempt=attempt)
                _apply_grade(response, user, _float(item.get("marks_awarded", 0), "marks_awarded"), item.get("grading_notes") or "")
                graded_count += 1
            except QuizResponse.DoesNotExist:
                errors.append(f"Response {response_id}: Not found")
            except ValidationError as error:
                errors.append(f"Response {response_id}: {'; '.join(error.messages) if hasattr(error, 'messages') else error}")
            except (TypeError, ValueError):
                errors.append(f"Response {response_id}: Invalid marks value")
        all_graded = _refresh_attempt_grading(attempt, school)
    return graded_count, errors, all_graded
