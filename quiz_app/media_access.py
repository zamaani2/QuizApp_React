from django.db.models import Q

from .models import (
    Question,
    QuizAttempt,
    SchoolAuthoritySignature,
    SchoolInformation,
    Student,
    Teacher,
)
from .utils.tenant_utils import get_user_school, is_authorized_superadmin


def can_access_uploaded_media(request, path):
    user = request.user
    if not getattr(user, "is_authenticated", False) or not getattr(
        user, "is_active", False
    ):
        return False

    superadmin = is_authorized_superadmin(user)
    school = get_user_school(request)
    if not superadmin and school is None:
        return False

    for model, field_name in (
        (Student, "profile_picture"),
        (Teacher, "profile_picture"),
        (SchoolInformation, "logo"),
        (SchoolInformation, "school_stamp"),
        (SchoolAuthoritySignature, "signature"),
    ):
        school_id_field = "pk" if model is SchoolInformation else "school_id"
        matching_files = model.objects.filter(**{field_name: path})
        if matching_files.exists():
            return superadmin or matching_files.filter(
                **{school_id_field: school.pk}
            ).exists()

    question = (
        Question.objects.filter(Q(image=path) | Q(audio_file=path))
        .select_related("quiz")
        .first()
    )
    if question is None or question.school_id != question.quiz.school_id:
        return False
    if superadmin:
        return True
    if school.pk != question.school_id:
        return False

    if getattr(user, "role", None) == "admin":
        return True
    if getattr(user, "role", None) == "teacher":
        teacher = getattr(user, "teacher_profile", None)
        return bool(teacher and question.quiz.teacher_id == teacher.pk)
    if getattr(user, "role", None) == "student":
        student = getattr(user, "student_profile", None)
        return bool(
            student
            and QuizAttempt.objects.filter(
                quiz_id=question.quiz_id,
                student_id=student.pk,
                school_id=question.school_id,
            ).exists()
        )
    return False
