"""
Unit and negative authorization tests for Phase 3 API endpoints.

Covers:
- GET /api/v1/superadmin/schools/
- GET /api/v1/superadmin/admins/
- GET /api/v1/students/ (cross-school negative isolation & teacher class-scoping)
- GET /api/v1/teachers/ (cross-school negative isolation)
- GET /api/v1/dashboard/admin/
"""
import datetime
from io import StringIO
from unittest.mock import patch
from django.core.management import call_command
from django.test import TestCase, Client
from django.urls import reverse

from .models import (
    User,
    SchoolInformation,
    Teacher,
    Student,
    Class,
    Department,
    AcademicYear,
    Term,
    TeacherSubjectAssignment,
    StudentClass,
    Subject,
    ClassTeacher,
    Quiz,
    QuizAttempt,
)


class Phase3ApiTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.password = "TestPassword-123!"

        # School A
        self.school_a = SchoolInformation.objects.create(
            name="School Alpha",
            short_name="ALPHA",
            slug="school-alpha",
            school_code="ALP01",
            address="1 Alpha Way",
            phone_number="1111111111",
            is_active=True,
        )
        self.academic_year_a = AcademicYear.objects.create(
            name="2026-2027",
            start_date=datetime.date(2026, 1, 1),
            end_date=datetime.date(2026, 12, 31),
            school=self.school_a,
            is_current=True,
        )
        self.term_a = Term.objects.create(
            academic_year=self.academic_year_a,
            term_number=1,
            start_date=datetime.date(2026, 1, 1),
            end_date=datetime.date(2026, 4, 30),
            is_current=True,
            school=self.school_a,
        )

        # School B (for cross-school isolation tests)
        self.school_b = SchoolInformation.objects.create(
            name="School Beta",
            short_name="BETA",
            slug="school-beta",
            school_code="BET01",
            address="2 Beta Blvd",
            phone_number="2222222222",
            is_active=True,
        )
        self.academic_year_b = AcademicYear.objects.create(
            name="2026-2027",
            start_date=datetime.date(2026, 1, 1),
            end_date=datetime.date(2026, 12, 31),
            school=self.school_b,
            is_current=True,
        )

        # Users
        self.superadmin = User.objects.create_user(
            username="super_alpha",
            email="super@system.test",
            password=self.password,
            role="superadmin",
            is_superadmin=True,
        )
        self.admin_a = User.objects.create_user(
            username="admin_alpha",
            email="admin@alpha.test",
            password=self.password,
            role="admin",
            school=self.school_a,
        )
        self.admin_b = User.objects.create_user(
            username="admin_beta",
            email="admin@beta.test",
            password=self.password,
            role="admin",
            school=self.school_b,
        )

        # Department & Teacher in School A
        self.dept_a = Department.objects.create(
            name="Math",
            code="MTH",
            school=self.school_a,
        )
        self.teacher_a_profile = Teacher.objects.create(
            full_name="Teacher Alpha",
            contact_number="12345",
            school=self.school_a,
            department=self.dept_a,
        )
        self.teacher_a_user = User.objects.get(teacher_profile=self.teacher_a_profile)
        self.teacher_a_user.set_password(self.password)
        self.teacher_a_user.save()

        # Teacher in School B
        self.teacher_b_profile = Teacher.objects.create(
            full_name="Teacher Beta",
            contact_number="67890",
            school=self.school_b,
        )

        # Class & Students in School A
        self.class_a = Class.objects.create(
            name="Class 1A",
            academic_year=self.academic_year_a,
            school=self.school_a,
        )
        self.student_a1_profile = Student.objects.create(
            admission_number="STD-A01",
            full_name="Student Alpha 1",
            date_of_birth="2010-01-01",
            gender="M",
            parent_contact="1234",
            admission_date="2026-01-01",
            school=self.school_a,
        )
        self.student_a1_user = User.objects.get(student_profile=self.student_a1_profile)
        self.student_a1_user.set_password(self.password)
        self.student_a1_user.save()

        # Enroll student in Class A
        StudentClass.objects.create(
            student=self.student_a1_profile,
            assigned_class=self.class_a,
            school=self.school_a,
            is_active=True,
        )

        # Student in School B
        self.student_b1_profile = Student.objects.create(
            admission_number="STD-B01",
            full_name="Student Beta 1",
            date_of_birth="2010-01-01",
            gender="F",
            parent_contact="5678",
            admission_date="2026-01-01",
            school=self.school_b,
        )

    # 1. Superadmin Schools API
    def test_superadmin_schools_permitted_for_superadmin(self):
        self.client.force_login(self.superadmin)
        response = self.client.get(reverse("quiz_app:api_superadmin_schools"))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["count"], 2)
        names = [s["name"] for s in data["results"]]
        self.assertIn("School Alpha", names)
        self.assertIn("School Beta", names)

    def test_superadmin_schools_forbidden_for_admin_and_teacher(self):
        self.client.force_login(self.admin_a)
        response = self.client.get(reverse("quiz_app:api_superadmin_schools"))
        self.assertEqual(response.status_code, 403)

        self.client.force_login(self.teacher_a_user)
        response = self.client.get(reverse("quiz_app:api_superadmin_schools"))
        self.assertEqual(response.status_code, 403)

    def test_superadmin_school_api_creates_school_and_rejects_invalid_input(self):
        response = self.client.post(
            reverse("quiz_app:api_superadmin_schools"),
            {
                "name": "North School",
                "short_name": "NORTH",
                "address": "3 North Road",
                "phone_number": "3333333333",
                "email": "office@north.test",
                "website": "https://north.test",
            },
        )
        self.assertEqual(response.status_code, 401)

        self.client.force_login(self.superadmin)
        response = self.client.post(
            reverse("quiz_app:api_superadmin_schools"),
            {
                "name": "North School",
                "short_name": "NORTH",
                "address": "3 North Road",
                "phone_number": "3333333333",
                "email": "office@north.test",
                "website": "https://north.test",
            },
        )
        self.assertEqual(response.status_code, 201, response.content)
        school = SchoolInformation.objects.get(pk=response.json()["school_id"])
        self.assertEqual(school.slug, "north-school")
        self.assertEqual(school.created_by, self.superadmin)

        invalid = self.client.post(
            reverse("quiz_app:api_superadmin_schools"),
            {"name": "", "short_name": "", "address": "", "phone_number": ""},
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(invalid.json()["code"], "VALIDATION_ERROR")

        delete = self.client.delete(
            reverse(
                "quiz_app:api_superadmin_school_detail",
                args=[school.pk],
            )
        )
        self.assertEqual(delete.status_code, 200, delete.content)
        self.assertFalse(SchoolInformation.objects.filter(pk=school.pk).exists())

    def test_superadmin_school_api_detail_update_validation_and_safe_delete(self):
        self.client.force_login(self.superadmin)
        self.school_a.current_academic_year = self.academic_year_a
        self.school_a.current_term = self.term_a
        self.school_a.save()

        detail_url = reverse(
            "quiz_app:api_superadmin_school_detail", args=[self.school_a.pk]
        )
        detail = self.client.get(detail_url)
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(
            detail.json()["school"]["current_academic_year"]["name"],
            self.academic_year_a.name,
        )
        self.assertEqual(detail.json()["school"]["current_term"]["name"], "Term 1")
        self.assertEqual(len(detail.json()["school"]["academic_years"]), 1)

        update = self.client.post(
            detail_url,
            {
                "name": "School Alpha Updated",
                "short_name": "ALPHA",
                "address": "Updated address",
                "phone_number": "1111111111",
                "is_active": "false",
                "current_academic_year": str(self.academic_year_a.pk),
                "current_term": str(self.term_a.pk),
            },
        )
        self.assertEqual(update.status_code, 200, update.content)
        self.school_a.refresh_from_db()
        self.assertEqual(self.school_a.name, "School Alpha Updated")
        self.assertFalse(self.school_a.is_active)

        other_year = AcademicYear.objects.create(
            name="2027-2028",
            start_date=datetime.date(2027, 1, 1),
            end_date=datetime.date(2027, 12, 31),
            school=self.school_a,
        )
        invalid_term = self.client.post(
            detail_url,
            {
                "name": self.school_a.name,
                "short_name": self.school_a.short_name,
                "address": self.school_a.address,
                "phone_number": self.school_a.phone_number,
                "current_academic_year": str(other_year.pk),
                "current_term": str(self.term_a.pk),
            },
        )
        self.assertEqual(invalid_term.status_code, 400)
        self.assertIn("current_term", invalid_term.json()["fields"])

        blocked_delete = self.client.delete(detail_url)
        self.assertEqual(blocked_delete.status_code, 400)
        self.assertTrue(SchoolInformation.objects.filter(pk=self.school_a.pk).exists())

    def test_superadmin_current_period_update_syncs_flags_and_preserves_omissions(self):
        self.client.force_login(self.superadmin)
        self.school_a.current_academic_year = self.academic_year_a
        self.school_a.current_term = self.term_a
        self.school_a.save()
        AcademicYear.objects.filter(pk=self.academic_year_a.pk).update(
            is_current=False
        )
        Term.objects.filter(pk=self.term_a.pk).update(is_current=False)

        next_year = AcademicYear.objects.create(
            name="2027-2028",
            start_date=datetime.date(2027, 1, 1),
            end_date=datetime.date(2027, 12, 31),
            school=self.school_a,
        )
        next_term = Term.objects.create(
            academic_year=next_year,
            term_number=1,
            start_date=datetime.date(2027, 1, 1),
            end_date=datetime.date(2027, 4, 30),
            school=self.school_a,
        )
        detail_url = reverse(
            "quiz_app:api_superadmin_school_detail", args=[self.school_a.pk]
        )
        school_fields = {
            "name": self.school_a.name,
            "short_name": self.school_a.short_name,
            "address": self.school_a.address,
            "phone_number": self.school_a.phone_number,
        }

        response = self.client.post(
            detail_url,
            {
                **school_fields,
                "current_academic_year": str(next_year.pk),
                "current_term": str(next_term.pk),
            },
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.school_a.refresh_from_db()
        self.academic_year_a.refresh_from_db()
        self.term_a.refresh_from_db()
        next_year.refresh_from_db()
        next_term.refresh_from_db()
        self.assertEqual(self.school_a.current_academic_year, next_year)
        self.assertEqual(self.school_a.current_term, next_term)
        self.assertFalse(self.academic_year_a.is_current)
        self.assertFalse(self.term_a.is_current)
        self.assertTrue(next_year.is_current)
        self.assertTrue(next_term.is_current)

        response = self.client.post(detail_url, school_fields)
        self.assertEqual(response.status_code, 200, response.content)
        self.school_a.refresh_from_db()
        self.assertEqual(self.school_a.current_academic_year, next_year)
        self.assertEqual(self.school_a.current_term, next_term)

    def test_check_current_period_reports_and_repairs_flag_mismatches(self):
        SchoolInformation.objects.filter(pk=self.school_a.pk).update(
            current_academic_year=self.academic_year_a,
            current_term=self.term_a,
        )
        AcademicYear.objects.filter(school=self.school_a).update(is_current=False)
        AcademicYear.objects.filter(pk=self.academic_year_b.pk).update(
            is_current=False
        )
        Term.objects.filter(school=self.school_a).update(is_current=False)

        report = StringIO()
        call_command("check_current_period", stdout=report)
        self.assertIn(f"School #{self.school_a.pk}", report.getvalue())
        self.assertIn("found 1 with inconsistent", report.getvalue())
        self.assertFalse(
            AcademicYear.objects.get(pk=self.academic_year_a.pk).is_current
        )

        repair_report = StringIO()
        call_command("check_current_period", "--fix", stdout=repair_report)
        self.assertIn("repaired 1 of 1", repair_report.getvalue())
        self.assertTrue(
            AcademicYear.objects.get(pk=self.academic_year_a.pk).is_current
        )
        self.assertFalse(
            AcademicYear.objects.get(pk=self.academic_year_b.pk).is_current
        )
        self.assertTrue(Term.objects.get(pk=self.term_a.pk).is_current)

    def test_superadmin_school_api_is_forbidden_to_school_admin(self):
        self.client.force_login(self.admin_a)
        create = self.client.post(reverse("quiz_app:api_superadmin_schools"), {})
        detail = self.client.get(
            reverse(
                "quiz_app:api_superadmin_school_detail", args=[self.school_a.pk]
            )
        )
        self.assertEqual(create.status_code, 403)
        self.assertEqual(detail.status_code, 403)

    def test_superadmin_school_pages_always_redirect_to_react(self):
        self.client.force_login(self.superadmin)
        list_url = reverse("quiz_app:superadmin_school_list")
        detail_url = reverse(
            "quiz_app:superadmin_school_detail", args=[self.school_a.pk]
        )
        edit_url = reverse(
            "quiz_app:superadmin_school_edit", args=[self.school_a.pk]
        )
        create_url = reverse("quiz_app:superadmin_school_create")

        self.assertRedirects(
            self.client.get(list_url),
            "/app/superadmin/schools",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(list_url + "?classic=1"),
            "/app/superadmin/schools",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(detail_url),
            f"/app/superadmin/schools/{self.school_a.pk}",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(detail_url + "?classic=1"),
            f"/app/superadmin/schools/{self.school_a.pk}",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(edit_url),
            f"/app/superadmin/schools/{self.school_a.pk}/edit",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(create_url),
            "/app/superadmin/schools/new",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(create_url + "?classic=1"),
            "/app/superadmin/schools/new",
            fetch_redirect_response=False,
        )

    def test_superadmin_dashboard_returns_system_metrics_and_activity(self):
        response = self.client.get(reverse("quiz_app:api_superadmin_dashboard"))
        self.assertEqual(response.status_code, 401)

        self.client.force_login(self.superadmin)
        response = self.client.get(reverse("quiz_app:api_superadmin_dashboard"))
        self.assertEqual(response.status_code, 200)
        data = response.json()

        self.assertEqual(data["stats"]["total_schools"], 2)
        self.assertIn("total_users", data["stats"])
        self.assertIn("total_attempts", data["stats"])
        self.assertIn("schools_with_users", data)
        self.assertIn("schools_with_students", data)
        self.assertIn("recent_quizzes", data)
        self.assertEqual(
            {school["name"] for school in data["recent_schools"]},
            {"School Alpha", "School Beta"},
        )

    def test_superadmin_dashboard_forbidden_for_school_admin(self):
        self.client.force_login(self.admin_a)
        response = self.client.get(reverse("quiz_app:api_superadmin_dashboard"))
        self.assertEqual(response.status_code, 403)

    # 2. Superadmin Admins API
    def test_superadmin_admins_permitted_for_superadmin(self):
        self.client.force_login(self.superadmin)
        response = self.client.get(reverse("quiz_app:api_superadmin_admins"))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        usernames = [a["username"] for a in data["results"]]
        self.assertIn("admin_alpha", usernames)
        self.assertIn("admin_beta", usernames)
        admin = next(a for a in data["results"] if a["username"] == "admin_alpha")
        self.assertEqual(admin["full_name"], self.admin_a.full_name or self.admin_a.username)
        self.assertEqual(admin["school"]["name"], self.school_a.name)
        self.assertIn("last_login_ip", admin)

    def test_superadmin_admin_api_create_detail_update_and_delete(self):
        self.client.force_login(self.superadmin)
        admins_url = reverse("quiz_app:api_superadmin_admins")
        create = self.client.post(
            admins_url,
            {
                "username": "new_school_admin",
                "email": "new-admin@alpha.test",
                "full_name": "New School Admin",
                "school": str(self.school_a.pk),
            },
        )
        self.assertEqual(create.status_code, 201, create.content)
        self.assertTrue(create.json()["password_setup_email_scheduled"])
        admin = User.objects.get(pk=create.json()["admin_id"])
        self.assertEqual(admin.role, "admin")
        self.assertEqual(admin.school, self.school_a)
        self.assertTrue(admin.is_active)
        self.assertTrue(admin.has_usable_password())

        detail_url = reverse("quiz_app:api_superadmin_admin_detail", args=[admin.pk])
        detail = self.client.get(detail_url)
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["admin"]["school"]["id"], self.school_a.pk)

        update = self.client.post(
            detail_url,
            {
                "email": "updated-admin@beta.test",
                "full_name": "Updated School Admin",
                "school": str(self.school_b.pk),
                "is_active": "false",
                "password": "Temporary-Admin-Password-9!",
            },
        )
        self.assertEqual(update.status_code, 200, update.content)
        admin.refresh_from_db()
        self.assertEqual(admin.email, "updated-admin@beta.test")
        self.assertEqual(admin.full_name, "Updated School Admin")
        self.assertEqual(admin.school, self.school_b)
        self.assertFalse(admin.is_active)
        self.assertTrue(admin.check_password("Temporary-Admin-Password-9!"))

        filtered = self.client.get(
            admins_url, {"school": self.school_b.pk, "is_active": "false"}
        )
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual([item["id"] for item in filtered.json()["results"]], [admin.pk])

        delete = self.client.delete(detail_url)
        self.assertEqual(delete.status_code, 200, delete.content)
        self.assertFalse(User.objects.filter(pk=admin.pk).exists())

    def test_superadmin_admin_api_rejects_invalid_and_duplicate_values(self):
        self.client.force_login(self.superadmin)
        url = reverse("quiz_app:api_superadmin_admins")
        missing = self.client.post(url, {})
        self.assertEqual(missing.status_code, 400)
        self.assertIn("username", missing.json()["fields"])

        duplicate = self.client.post(
            url,
            {
                "username": "admin_alpha",
                "email": "different@alpha.test",
                "full_name": "Duplicate Username",
                "school": str(self.school_a.pk),
            },
        )
        self.assertEqual(duplicate.status_code, 400)
        self.assertIn("username", duplicate.json()["fields"])

        invalid_school = self.client.post(
            url,
            {
                "username": "invalid_school_admin",
                "email": "invalid-school@alpha.test",
                "full_name": "Invalid School",
                "school": "999999",
            },
        )
        self.assertEqual(invalid_school.status_code, 400)
        self.assertIn("school", invalid_school.json()["fields"])

    def test_superadmin_admin_api_permissions_and_self_delete_protection(self):
        detail_url = reverse("quiz_app:api_superadmin_admin_detail", args=[self.admin_a.pk])
        self.assertEqual(self.client.get(reverse("quiz_app:api_superadmin_admins")).status_code, 401)

        self.client.force_login(self.admin_a)
        self.assertEqual(self.client.get(detail_url).status_code, 403)

        self.client.force_login(self.admin_a)
        self_url = reverse("quiz_app:api_superadmin_admin_detail", args=[self.admin_a.pk])
        with patch("quiz_app.api_views.is_authorized_superadmin", return_value=True):
            self_delete = self.client.delete(self_url)
        self.assertEqual(self_delete.status_code, 400)
        self.assertEqual(self_delete.json()["code"], "SELF_DELETE_FORBIDDEN")
        self.assertTrue(User.objects.filter(pk=self.admin_a.pk).exists())

    def test_superadmin_admin_pages_always_redirect_to_react(self):
        self.client.force_login(self.superadmin)
        list_url = reverse("quiz_app:superadmin_admin_list")
        detail_url = reverse("quiz_app:superadmin_admin_detail", args=[self.admin_a.pk])
        create_url = reverse("quiz_app:superadmin_admin_create")
        edit_url = reverse("quiz_app:superadmin_admin_edit", args=[self.admin_a.pk])

        self.assertRedirects(
            self.client.get(list_url),
            "/app/superadmin/admins",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(list_url + "?classic=1"),
            "/app/superadmin/admins",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(detail_url),
            f"/app/superadmin/admins/{self.admin_a.pk}",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(detail_url + "?classic=1"),
            f"/app/superadmin/admins/{self.admin_a.pk}",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(create_url),
            "/app/superadmin/admins/new",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(create_url + "?classic=1"),
            "/app/superadmin/admins/new",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(edit_url),
            f"/app/superadmin/admins/{self.admin_a.pk}/edit",
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(edit_url + "?classic=1"),
            f"/app/superadmin/admins/{self.admin_a.pk}/edit",
            fetch_redirect_response=False,
        )

    def test_superadmin_admins_forbidden_for_non_superadmin(self):
        self.client.force_login(self.admin_a)
        response = self.client.get(reverse("quiz_app:api_superadmin_admins"))
        self.assertEqual(response.status_code, 403)

    # 3. Students API (Cross-school isolation)
    def test_students_api_admin_scoped_to_own_school(self):
        self.client.force_login(self.admin_a)
        response = self.client.get(reverse("quiz_app:api_students"))
        self.assertEqual(response.status_code, 200)
        data = response.json()

        admissions = [s["admission_number"] for s in data["results"]]
        self.assertIn("STD-A01", admissions)
        # Verify cross-school negative isolation: School B student must NOT be visible
        self.assertNotIn("STD-B01", admissions)
        student = next(item for item in data["results"] if item["admission_number"] == "STD-A01")
        self.assertIn("admission_date", student)
        self.assertIn("form_id", student)
        self.assertIn("learning_area_id", student)
        self.assertIn("class_name", student)

    def test_students_api_forbidden_for_student_role(self):
        self.client.force_login(self.student_a1_user)
        response = self.client.get(reverse("quiz_app:api_students"))
        self.assertEqual(response.status_code, 403)

    def test_students_api_teacher_scoped_to_assigned_classes(self):
        # Teacher with no assignments sees 0 students
        self.client.force_login(self.teacher_a_user)
        response = self.client.get(reverse("quiz_app:api_students"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 0)

        # Now assign Teacher A to Class A
        subject_a = Subject.objects.create(
            subject_name="Algebra",
            subject_code="ALG01",
            school=self.school_a,
        )
        TeacherSubjectAssignment.objects.create(
            teacher=self.teacher_a_profile,
            class_assigned=self.class_a,
            subject=subject_a,
            academic_year=self.academic_year_a,
            school=self.school_a,
            is_active=True,
        )

        response = self.client.get(reverse("quiz_app:api_students"))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["count"], 1)
        self.assertEqual(data["results"][0]["admission_number"], "STD-A01")

    # 4. Teachers API (Cross-school isolation)
    def test_teachers_api_admin_scoped_to_own_school(self):
        self.client.force_login(self.admin_a)
        response = self.client.get(reverse("quiz_app:api_teachers"))
        self.assertEqual(response.status_code, 200)
        data = response.json()

        names = [t["full_name"] for t in data["results"]]
        self.assertIn("Teacher Alpha", names)
        # Verify cross-school negative isolation: School B teacher must NOT be visible
        self.assertNotIn("Teacher Beta", names)
        teacher = next(item for item in data["results"] if item["full_name"] == "Teacher Alpha")
        self.assertIn("department_id", teacher)
        self.assertIn("assigned_classes_count", teacher)

    def test_teachers_api_forbidden_for_teacher_and_student(self):
        self.client.force_login(self.teacher_a_user)
        response = self.client.get(reverse("quiz_app:api_teachers"))
        self.assertEqual(response.status_code, 403)

        self.client.force_login(self.student_a1_user)
        response = self.client.get(reverse("quiz_app:api_teachers"))
        self.assertEqual(response.status_code, 403)

    # 5. Admin Dashboard API
    def test_admin_dashboard_api(self):
        self.client.force_login(self.admin_a)
        response = self.client.get(reverse("quiz_app:api_admin_dashboard"))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["school_name"], "School Alpha")
        self.assertEqual(data["total_students"], 1)
        self.assertEqual(data["total_teachers"], 1)
        self.assertEqual(data["total_classes"], 1)
        self.assertEqual(data["active_term"], self.term_a.get_term_number_display())

    def test_superadmin_admin_update_without_is_active_leaves_it_active(self):
        """Updating an admin without is_active leaves its active status unchanged."""
        self.client.force_login(self.superadmin)
        detail_url = reverse("quiz_app:api_superadmin_admin_detail", args=[self.admin_a.pk])

        # Initially admin_a is active
        self.assertTrue(self.admin_a.is_active)

        # Update without is_active key in payload - remains active
        res = self.client.post(
            detail_url,
            {
                "email": "updated_active_admin@alpha.test",
                "full_name": "Updated Name",
                "school": str(self.school_a.pk),
            },
        )
        self.assertEqual(res.status_code, 200, res.content)
        self.admin_a.refresh_from_db()
        self.assertTrue(self.admin_a.is_active)
        self.assertEqual(self.admin_a.full_name, "Updated Name")

        # Explicitly deactivate with is_active="false"
        res2 = self.client.post(
            detail_url,
            {
                "email": "updated_active_admin@alpha.test",
                "full_name": "Updated Name",
                "school": str(self.school_a.pk),
                "is_active": "false",
            },
        )
        self.assertEqual(res2.status_code, 200, res2.content)
        self.admin_a.refresh_from_db()
        self.assertFalse(self.admin_a.is_active)

        # Update again without is_active key - should remain inactive (unchanged)
        res3 = self.client.post(
            detail_url,
            {
                "email": "updated_active_admin@alpha.test",
                "full_name": "Updated Name 2",
                "school": str(self.school_a.pk),
            },
        )
        self.assertEqual(res3.status_code, 200, res3.content)
        self.admin_a.refresh_from_db()
        self.assertFalse(self.admin_a.is_active)

        # Explicitly reactivate with is_active="true"
        res4 = self.client.post(
            detail_url,
            {
                "email": "updated_active_admin@alpha.test",
                "full_name": "Updated Name 3",
                "school": str(self.school_a.pk),
                "is_active": "true",
            },
        )
        self.assertEqual(res4.status_code, 200, res4.content)
        self.admin_a.refresh_from_db()
        self.assertTrue(self.admin_a.is_active)

    def test_superadmin_admin_update_weak_password_rejected(self):
        """Updating an admin with a weak password is rejected with validation error."""
        self.client.force_login(self.superadmin)
        detail_url = reverse("quiz_app:api_superadmin_admin_detail", args=[self.admin_a.pk])

        # Weak passwords rejected
        for weak_pwd in ["123", "password", "short"]:
            res = self.client.post(
                detail_url,
                {
                    "email": self.admin_a.email,
                    "full_name": "Admin Alpha",
                    "school": str(self.school_a.pk),
                    "password": weak_pwd,
                },
            )
            self.assertEqual(res.status_code, 400, f"Weak password '{weak_pwd}' was not rejected")
            data = res.json()
            self.assertEqual(data["code"], "VALIDATION_ERROR")
            self.assertIn("password", data["fields"])

        # Password remains unchanged on the admin
        self.admin_a.refresh_from_db()
        self.assertTrue(self.admin_a.check_password(self.password))

    def test_superadmin_admin_delete_keeps_records_it_created(self):
        """Deleting an admin user sets foreign keys to NULL without deleting the records."""
        self.client.force_login(self.superadmin)
        creator_admin = User.objects.create_user(
            username="record_creator_admin",
            email="creator@alpha.test",
            password=self.password,
            role="admin",
            school=self.school_a,
        )
        test_school = SchoolInformation.objects.create(
            name="School By Admin",
            short_name="SBA",
            slug="school-by-admin",
            address="Some address",
            phone_number="12345678",
            created_by=creator_admin,
            updated_by=creator_admin,
        )
        teacher_assignment = ClassTeacher.objects.create(
            teacher=self.teacher_a_profile,
            class_assigned=self.class_a,
            academic_year=self.academic_year_a,
            school=self.school_a,
            assigned_by=creator_admin,
        )

        detail_url = reverse("quiz_app:api_superadmin_admin_detail", args=[creator_admin.pk])
        del_res = self.client.delete(detail_url)
        self.assertEqual(del_res.status_code, 200, del_res.content)
        self.assertFalse(User.objects.filter(pk=creator_admin.pk).exists())

        # School still exists and created_by / updated_by are SET_NULL
        self.assertTrue(SchoolInformation.objects.filter(pk=test_school.pk).exists())
        test_school.refresh_from_db()
        self.assertIsNone(test_school.created_by)
        self.assertIsNone(test_school.updated_by)

        # Assignment still exists and assigned_by is SET_NULL
        self.assertTrue(ClassTeacher.objects.filter(pk=teacher_assignment.pk).exists())
        teacher_assignment.refresh_from_db()
        self.assertIsNone(teacher_assignment.assigned_by)

    def test_superadmin_school_with_quiz_cannot_be_deleted(self):
        """School deletion is blocked when it has quizzes, classes, enrollments or attempts."""
        self.client.force_login(self.superadmin)
        isolated_school = SchoolInformation.objects.create(
            name="Isolated School",
            short_name="ISOLATED",
            slug="isolated-school",
            address="Addr",
            phone_number="987654321",
        )
        detail_url = reverse("quiz_app:api_superadmin_school_detail", args=[isolated_school.pk])

        subject = Subject.objects.create(
            subject_code="SB-TEST",
            subject_name="Test Subject",
            school=isolated_school,
        )
        # Add a quiz to isolated_school
        quiz = Quiz.objects.create(
            title="School Quiz",
            school=isolated_school,
            subject=subject,
            teacher=self.teacher_a_profile,
            pass_percentage=50,
        )

        # Delete should be blocked because it has a quiz
        res = self.client.delete(detail_url)
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json()["code"], "SCHOOL_HAS_ASSOCIATED_RECORDS")
        self.assertTrue(SchoolInformation.objects.filter(pk=isolated_school.pk).exists())

        # Add attempt to isolated_school
        attempt = QuizAttempt.objects.create(
            quiz=quiz,
            student=self.student_a1_profile,
            school=isolated_school,
        )
        # Remove quiz directly would cascade attempt, so test attempt blocking first:
        res_attempt = self.client.delete(detail_url)
        self.assertEqual(res_attempt.status_code, 400)
        self.assertEqual(res_attempt.json()["code"], "SCHOOL_HAS_ASSOCIATED_RECORDS")
        attempt.delete()
        quiz.delete()

        # Add a class to isolated_school
        school_class = Class.objects.create(
            name="Class Isolated 1",
            academic_year=self.academic_year_a,
            school=isolated_school,
        )
        res_class = self.client.delete(detail_url)
        self.assertEqual(res_class.status_code, 400)
        self.assertEqual(res_class.json()["code"], "SCHOOL_HAS_ASSOCIATED_RECORDS")

        # Add student enrollment (StudentClass) to isolated_school
        enrollment = StudentClass.objects.create(
            student=self.student_a1_profile,
            assigned_class=self.class_a,
            school=isolated_school,
        )
        school_class.delete()
        res_enrollment = self.client.delete(detail_url)
        self.assertEqual(res_enrollment.status_code, 400)
        self.assertEqual(res_enrollment.json()["code"], "SCHOOL_HAS_ASSOCIATED_RECORDS")

        # Remove enrollment, now deletion should succeed
        enrollment.delete()
        subject.delete()
        res_success = self.client.delete(detail_url)
        self.assertEqual(res_success.status_code, 200)
        self.assertFalse(SchoolInformation.objects.filter(pk=isolated_school.pk).exists())

    def test_superadmin_school_update_preserves_omitted_optional_fields(self):
        """School update preserves absent optional fields and allows explicit empty/false."""
        self.client.force_login(self.superadmin)
        school = SchoolInformation.objects.create(
            name="Field Test School",
            short_name="FTS",
            slug="field-test-school",
            address="Original Address",
            phone_number="12345678",
            postal_code="90210",
            email="fts@example.com",
            website="https://fts.example.com",
            school_code="CODE-123",
            motto="Learn and grow",
            vision="A bright future",
            mission="Educate all",
            report_header="Header text",
            report_footer="Footer text",
            grading_system_description="Standard grading",
            is_active=True,
        )
        detail_url = reverse("quiz_app:api_superadmin_school_detail", args=[school.pk])

        # Partial update: only name and address changed; optional fields and is_active omitted
        res = self.client.post(
            detail_url,
            {
                "name": "Field Test School Updated",
                "short_name": "FTS",
                "address": "New Address",
                "phone_number": "12345678",
            },
        )
        self.assertEqual(res.status_code, 200, res.content)
        school.refresh_from_db()
        self.assertEqual(school.name, "Field Test School Updated")
        self.assertEqual(school.address, "New Address")
        self.assertEqual(school.postal_code, "90210")
        self.assertEqual(school.email, "fts@example.com")
        self.assertEqual(school.website, "https://fts.example.com")
        self.assertEqual(school.school_code, "CODE-123")
        self.assertEqual(school.motto, "Learn and grow")
        self.assertEqual(school.vision, "A bright future")
        self.assertEqual(school.mission, "Educate all")
        self.assertEqual(school.report_header, "Header text")
        self.assertEqual(school.report_footer, "Footer text")
        self.assertEqual(school.grading_system_description, "Standard grading")
        self.assertTrue(school.is_active)

        # Explicit empty values and is_active=false
        res2 = self.client.post(
            detail_url,
            {
                "name": "Field Test School Updated",
                "short_name": "FTS",
                "address": "New Address",
                "phone_number": "12345678",
                "postal_code": "",
                "email": "",
                "website": "",
                "school_code": "",
                "motto": "",
                "vision": "",
                "mission": "",
                "report_header": "",
                "report_footer": "",
                "grading_system_description": "",
                "is_active": "false",
            },
        )
        self.assertEqual(res2.status_code, 200, res2.content)
        school.refresh_from_db()
        self.assertIsNone(school.postal_code)
        self.assertIsNone(school.email)
        self.assertIsNone(school.website)
        self.assertIsNone(school.school_code)
        self.assertIsNone(school.motto)
        self.assertIsNone(school.vision)
        self.assertIsNone(school.mission)
        self.assertIsNone(school.report_header)
        self.assertIsNone(school.report_footer)
        self.assertIsNone(school.grading_system_description)
        self.assertFalse(school.is_active)
