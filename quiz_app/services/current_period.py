from django.core.exceptions import ValidationError
from django.db import transaction

from quiz_app.models import AcademicYear, SchoolInformation, Term


def set_school_current_period(school, year, term):
    if not school.pk:
        raise ValidationError({"school": "The school must be saved first."})

    if year is not None and year.school_id != school.pk:
        raise ValidationError(
            {"current_academic_year": "The academic year must belong to this school."}
        )
    if term is not None:
        if term.school_id != school.pk:
            raise ValidationError(
                {"current_term": "The term must belong to this school."}
            )
        if year is None or term.academic_year_id != year.pk:
            raise ValidationError(
                {
                    "current_term": (
                        "The term must belong to the selected academic year."
                    )
                }
            )

    with transaction.atomic():
        locked_school = SchoolInformation.objects.select_for_update().get(
            pk=school.pk
        )
        locked_school.current_academic_year = year
        locked_school.current_term = term
        locked_school.save(
            update_fields=["current_academic_year", "current_term"]
        )

        AcademicYear.objects.filter(school=locked_school).update(is_current=False)
        if year is not None:
            AcademicYear.objects.filter(
                pk=year.pk, school=locked_school
            ).update(is_current=True)

        Term.objects.filter(school=locked_school).update(is_current=False)
        if term is not None:
            Term.objects.filter(pk=term.pk, school=locked_school).update(
                is_current=True
            )

    school.current_academic_year = year
    school.current_term = term
