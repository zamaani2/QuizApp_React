from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand

from quiz_app.models import SchoolInformation
from quiz_app.services.current_period import set_school_current_period


class Command(BaseCommand):
    help = "Check that current academic year and term flags match each school's settings."

    def add_arguments(self, parser):
        parser.add_argument(
            "--fix",
            action="store_true",
            default=False,
            help="Repair flag mismatches using each school's current year and term.",
        )

    def handle(self, *args, **options):
        fix = options["fix"]
        checked = 0
        mismatches = 0
        repaired = 0

        schools = SchoolInformation.objects.select_related(
            "current_academic_year", "current_term"
        ).prefetch_related("academic_years", "terms").order_by("pk")

        for school in schools:
            checked += 1
            year = school.current_academic_year
            term = school.current_term
            invalid_year = year is not None and year.school_id != school.pk
            invalid_term = term is not None and (
                term.school_id != school.pk
                or year is None
                or term.academic_year_id != year.pk
            )
            year_flags_mismatch = any(
                item.is_current != (item.pk == school.current_academic_year_id)
                for item in school.academic_years.all()
            )
            term_flags_mismatch = any(
                item.is_current != (item.pk == school.current_term_id)
                for item in school.terms.all()
            )

            if not (
                invalid_year
                or invalid_term
                or year_flags_mismatch
                or term_flags_mismatch
            ):
                continue

            mismatches += 1
            self.stdout.write(
                self.style.WARNING(
                    f"School #{school.pk} ({school.name}) has inconsistent current "
                    "academic period settings."
                )
            )

            if not fix:
                continue

            try:
                set_school_current_period(school, year, term)
            except ValidationError as error:
                self.stderr.write(
                    self.style.ERROR(
                        f"Could not repair school #{school.pk}: {error}"
                    )
                )
                continue

            repaired += 1
            self.stdout.write(
                self.style.SUCCESS(f"Repaired current period flags for school #{school.pk}.")
            )

        if mismatches == 0:
            self.stdout.write(
                self.style.SUCCESS(
                    f"All {checked} school(s) have consistent current period settings."
                )
            )
        elif fix:
            self.stdout.write(
                f"Checked {checked} school(s): repaired {repaired} of {mismatches} "
                "inconsistent school(s)."
            )
        else:
            self.stdout.write(
                self.style.WARNING(
                    f"Checked {checked} school(s): found {mismatches} with inconsistent "
                    "current period settings. Run with --fix to repair valid selections."
                )
            )
