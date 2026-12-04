# Create your models here.
from django.db import models, transaction, IntegrityError
from django.contrib.auth.models import AbstractUser
from django.core.validators import MinValueValidator, MaxValueValidator
from django.core.exceptions import ValidationError
from django.db.models.deletion import ProtectedError
from django.utils.text import slugify
import random
import string
from datetime import date
from django.db.models import Q
from django.db.models.signals import post_save, pre_delete, post_delete
from django.dispatch import receiver
from django.contrib.auth.hashers import check_password, identify_hasher, make_password
import math
import secrets
import copy
from django.apps import apps

from django.core.exceptions import ValidationError
from django.utils import timezone
from django.db.models import Sum, Count, Avg
import json
from decimal import Decimal, ROUND_HALF_UP
from django.core.cache import cache
from .utils.grading import passing_marks_for


def is_password_hashed(value):
    if not value:
        return False
    try:
        identify_hasher(value)
        return True
    except ValueError:
        return False


def generate_unique_id(entity_type=None, length=5):
    """
    Generate a unique numeric ID based on entity type using cryptographically strong secrets.

    Parameters:
    entity_type (str): Type of entity ('student', 'teacher', 'class', etc.)
    length (int): Length of the random part of the ID

    Returns:
    str: A unique ID with appropriate prefix and format
    """
    # Get current date components for potential use in IDs
    from datetime import datetime

    current_year = datetime.now().year
    year_short = str(current_year)[-2:]  # Last two digits of year

    # Generate random numeric component using secrets
    random_part = "".join(secrets.choice(string.digits) for _ in range(length))

    # Format based on entity type
    if entity_type == "student":
        return f"ST-{year_short}{random_part}"
    elif entity_type == "teacher":
        return f"TE-{random_part}"
    elif entity_type in ("class", "CLS"):
        return f"CL-{random_part}"
    elif entity_type == "subject":
        return f"SB-{random_part}"
    elif entity_type == "assignment":
        return f"AS-{random_part}"
    elif entity_type == "assessment":
        return f"EV-{random_part}"
    elif entity_type in ("class_subject", "CS"):
        return f"CS-{random_part}"
    else:
        # Default format for other types
        return "".join(secrets.choice(string.digits) for _ in range(length))


def save_with_unique_id(
    instance,
    field_name,
    generator_fn,
    super_save_fn,
    *args,
    max_retries=5,
    on_id_assigned=None,
    **kwargs,
):
    """
    Save a model instance, generating and assigning a unique ID if not already set.
    Retries up to max_retries inside an atomic savepoint on IntegrityError, and raises
    a clear IntegrityError after that if exhausted.
    """
    if instance.pk is not None:
        return super_save_fn(*args, **kwargs)

    if getattr(instance, field_name, None):
        return super_save_fn(*args, **kwargs)

    last_error = None
    for attempt in range(max_retries):
        new_id = generator_fn()
        setattr(instance, field_name, new_id)
        if on_id_assigned:
            on_id_assigned(new_id)

        try:
            with transaction.atomic():
                return super_save_fn(*args, **kwargs)
        except IntegrityError as exc:
            last_error = exc
            instance.pk = None
            instance._state.adding = True
            continue

    raise IntegrityError(
        f"Failed to generate unique {field_name} for {instance.__class__.__name__} "
        f"after {max_retries} attempts: {last_error}"
    )


def generate_secure_password(length=12):
    """Generate a secure password with minimum requirements."""
    # Define character sets
    lowercase = string.ascii_lowercase
    uppercase = string.ascii_uppercase
    digits = string.digits
    special_chars = "!@#$%^&*"

    # Ensure at least one character from each set
    password = [
        secrets.choice(lowercase),
        secrets.choice(uppercase),
        secrets.choice(digits),
        secrets.choice(special_chars),
    ]

    # Fill the rest with random characters from all sets
    all_chars = lowercase + uppercase + digits + special_chars
    password.extend(secrets.choice(all_chars) for _ in range(length - 4))

    # Shuffle the password characters
    password_list = list(password)
    secrets.SystemRandom().shuffle(password_list)

    return "".join(password_list)


class User(AbstractUser):
    ROLES = (
        ("admin", "Administrator"),
        ("teacher", "Teacher"),
        ("student", "Student"),
        ("superadmin", "Super Administrator"),
    )
    role = models.CharField(max_length=20, choices=ROLES)
    full_name = models.CharField(max_length=255)
    email = models.EmailField(unique=True)
    # Nullable foreign keys to Teacher and Student
    teacher_profile = models.OneToOneField(
        "Teacher", on_delete=models.SET_NULL, null=True, blank=True
    )
    student_profile = models.OneToOneField(
        "Student", on_delete=models.SET_NULL, null=True, blank=True
    )
    # School association for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="users",
    )

    # For super admin users who manage multiple schools
    is_superadmin = models.BooleanField(default=False)

    # Forced password change on first login / temporary password
    must_change_password = models.BooleanField(default=False)

    # Last login tracking
    last_login_ip = models.GenericIPAddressField(null=True, blank=True)
    last_active = models.DateTimeField(null=True, blank=True)

    # Add related_name to resolve conflicts
    groups = models.ManyToManyField(
        "auth.Group", related_name="quiz_center_users", blank=True
    )
    user_permissions = models.ManyToManyField(
        "auth.Permission", related_name="quiz_center_users", blank=True
    )

    def __str__(self):
        if self.role == "teacher" and self.teacher_profile:
            return f"{self.teacher_profile.full_name} ({self.get_role_display()})"
        elif self.role == "student" and self.student_profile:
            return f"{self.student_profile.full_name} ({self.get_role_display()})"
        return f"{self.username} ({self.get_role_display()})"

    def is_school_admin(self):
        """Check if user is a school administrator"""
        return self.role == "admin" and self.school is not None

    def get_administered_schools(self):
        """Get schools administered by this user"""
        if self.role == "superadmin":
            return SchoolInformation.objects.all()
        elif self.is_school_admin():
            return SchoolInformation.objects.filter(pk=self.school.pk)
        return SchoolInformation.objects.none()

    def update_last_login(self, ip_address):
        """Update last login information"""
        self.last_login_ip = ip_address
        self.last_active = timezone.now()
        self.save(update_fields=["last_login_ip", "last_active"])

    @classmethod
    def get_by_email_or_username(cls, identifier):
        """Get user by email or username"""
        try:
            # First try to find by username
            return cls.objects.get(username=identifier)
        except cls.DoesNotExist:
            try:
                # Then try by email
                return cls.objects.get(email=identifier)
            except cls.DoesNotExist:
                return None


class AcademicYear(models.Model):
    name = models.CharField(max_length=20)  # e.g., "2024/2025"
    start_date = models.DateField()
    end_date = models.DateField()
    is_current = models.BooleanField(default=False)
    # Add school relationship for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="academic_years",
        null=True,
        blank=True,
    )

    class Meta:
        indexes = [
            models.Index(fields=["is_current"]),
            models.Index(fields=["school", "is_current"]),
        ]
        # Ensure academic years are unique per school
        unique_together = ["name", "school"]

    def clean(self):
        if self.start_date >= self.end_date:
            raise ValidationError("Start date must be before end date.")

    def save(self, *args, **kwargs):
        # If marked as current, make sure only one academic year is current per school
        if self.is_current:
            AcademicYear.objects.filter(school=self.school, is_current=True).exclude(
                pk=self.pk
            ).update(is_current=False)
        super().save(*args, **kwargs)

    def get_duration(self):
        return (self.end_date - self.start_date).days

    def __str__(self):
        school_name = self.school.name if self.school else "Unknown"
        return f"{self.name} ({school_name})"


class Term(models.Model):
    TERMS = ((1, "First Term"), (2, "Second Term"), (3, "Third Term"))

    academic_year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE)
    term_number = models.SmallIntegerField(choices=TERMS)
    start_date = models.DateField()
    end_date = models.DateField()
    is_current = models.BooleanField(default=False)
    # School is referenced through academic_year, but add a direct link for queries
    school = models.ForeignKey(
        "SchoolInformation", on_delete=models.CASCADE, related_name="terms", null=True
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["academic_year", "term_number"], name="unique_term"
            )
        ]
        indexes = [
            models.Index(fields=["is_current"]),
            models.Index(fields=["academic_year", "is_current"]),
            models.Index(fields=["school", "is_current"]),
        ]

    def clean(self):
        if self.start_date >= self.end_date:
            raise ValidationError("Start date must be before end date.")

        # Make sure term belongs to the same school as its academic year
        if (
            self.academic_year
            and self.school
            and self.academic_year.school != self.school
        ):
            raise ValidationError(
                "Term's school must match its academic year's school."
            )

    def save(self, *args, **kwargs):
        # Set school from academic year if not explicitly provided
        if self.academic_year and not self.school:
            self.school = self.academic_year.school

        # If marked as current, ensure only one term is current per school
        if self.is_current:
            Term.objects.filter(school=self.school, is_current=True).exclude(
                pk=self.pk
            ).update(is_current=False)
        super().save(*args, **kwargs)

    def get_duration(self):
        return (self.end_date - self.start_date).days

    def __str__(self):
        return f"{self.academic_year} - {self.get_term_number_display()}"


class Form(models.Model):
    """Model to represent the different forms/grade levels in the school system."""

    form_number = models.PositiveSmallIntegerField()
    name = models.CharField(max_length=50)  # e.g., "SHS 1", "SHS 2", "SHS 3"
    description = models.TextField(blank=True, null=True)
    # Add school relationship for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="forms",
        null=True,
    )

    class Meta:
        ordering = ["form_number"]
        indexes = [
            models.Index(fields=["form_number"]),
            models.Index(fields=["school", "form_number"]),
        ]
        # Ensure form numbers are unique per school
        unique_together = ["form_number", "school"]

    def __str__(self):
        school_name = self.school.name if self.school else "Unknown"
        return f"{self.name} ({school_name})"


class LearningArea(models.Model):
    """Model to represent different learning areas/programs offered."""

    code = models.CharField(max_length=30)  # e.g., "general_arts"
    name = models.CharField(max_length=100)  # e.g., "General Arts"
    description = models.TextField(blank=True, null=True)
    # Add school relationship for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="learning_areas",
        null=True,
    )

    class Meta:
        ordering = ["name"]
        indexes = [
            models.Index(fields=["code"]),
            models.Index(fields=["school", "code"]),
        ]
        # Ensure codes are unique per school
        unique_together = ["code", "school"]

    def __str__(self):
        school_name = self.school.name if self.school else "Unknown"
        return f"{self.name} ({school_name})"


class Department(models.Model):
    """Model to represent different departments within the school."""

    name = models.CharField(max_length=100)  # e.g., "Mathematics Department"
    code = models.CharField(max_length=10)  # e.g., "MATH"
    description = models.TextField(blank=True, null=True)
    head_of_department = models.ForeignKey(
        "Teacher",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="headed_department",
    )
    # Add school relationship for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="departments",
        null=True,
    )

    class Meta:
        ordering = ["name"]
        indexes = [
            models.Index(fields=["code"]),
            models.Index(fields=["school", "code"]),
        ]
        # Ensure codes are unique per school
        unique_together = ["code", "school"]

    def __str__(self):
        school_name = self.school.name if self.school else "Unknown"
        return f"{self.name} ({school_name})"


class Teacher(models.Model):
    GENDER_CHOICES = (
        ("M", "Male"),
        ("F", "Female"),
    )

    full_name = models.CharField(max_length=100)
    staff_id = models.CharField(max_length=10, unique=True, editable=False)
    department = models.ForeignKey(
        Department, on_delete=models.SET_NULL, null=True, blank=True
    )
    gender = models.CharField(
        max_length=1, choices=GENDER_CHOICES, blank=True, null=True
    )
    contact_number = models.CharField(max_length=15)
    email = models.EmailField(max_length=100, blank=True, null=True)
    profile_picture = models.ImageField(
        upload_to="profile_pictures/teachers/", null=True, blank=True
    )
    skip_user_creation = models.BooleanField(
        default=False, editable=False
    )  # Flag to skip automatic user creation
    is_active = models.BooleanField(default=True)
    account_active_before_archive = models.BooleanField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Add school relationship for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="teachers",
        null=True,
    )

    class Meta:
        indexes = [
            models.Index(fields=["staff_id"]),
            models.Index(fields=["school"]),
            models.Index(fields=["department"]),
        ]

    def clean(self):
        super().clean()
        if self.school_id and self.department_id:
            if self.department.school_id != self.school_id:
                raise ValidationError(
                    {"department": "Department must belong to the teacher's school."}
                )

    def save(self, *args, **kwargs):
        # Ensure teacher gets same school as its department if provided
        if not self.school_id and self.department_id and self.department.school_id:
            self.school = self.department.school

        save_with_unique_id(
            self,
            "staff_id",
            lambda: generate_unique_id(entity_type="teacher", length=6),
            super().save,
            *args,
            **kwargs,
        )

    def get_assigned_classes(self, academic_year=None, term=None):
        query = self.teachersubjectassignment_set.filter(is_active=True)
        if academic_year:
            query = query.filter(academic_year=academic_year)
        if term:
            query = query.filter(term=term)
        return query

    def can_enter_scores(self, class_obj, subject):
        return self.teachersubjectassignment_set.filter(
            class_assigned=class_obj, subject=subject, is_active=True
        ).exists()

    def total_assigned_classes(self):
        return self.teachersubjectassignment_set.filter(is_active=True).count()

    def __str__(self):
        school_name = self.school.name if self.school else "Unknown"
        return f"{self.full_name} ({self.staff_id}) - {school_name}"


class Student(models.Model):
    GENDER_CHOICES = (
        ("M", "Male"),
        ("F", "Female"),
    )

    admission_number = models.CharField(max_length=10, unique=True, blank=True)
    full_name = models.CharField(max_length=100)
    date_of_birth = models.DateField(blank=True, null=True)
    gender = models.CharField(max_length=1, choices=GENDER_CHOICES)
    parent_contact = models.CharField(max_length=15, blank=True)
    admission_date = models.DateField(default=timezone.localdate, blank=True)
    profile_picture = models.ImageField(
        upload_to="profile_pictures/students/", null=True, blank=True
    )
    form = models.ForeignKey(Form, on_delete=models.SET_NULL, null=True, blank=True)
    learning_area = models.ForeignKey(
        LearningArea, on_delete=models.SET_NULL, null=True, blank=True
    )
    email = models.EmailField(max_length=100, blank=True, null=True)
    is_active = models.BooleanField(default=True)
    account_active_before_archive = models.BooleanField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Add school relationship for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="students",
        null=True,
    )

    class Meta:
        indexes = [
            models.Index(fields=["admission_number"]),
            models.Index(fields=["learning_area"]),
            models.Index(fields=["form"]),
            models.Index(fields=["school"]),
        ]

    def clean(self):
        super().clean()
        errors = {}
        if not self.school_id:
            errors["school"] = "Student must belong to a school."
        elif self.pk:
            previous_school_id = (
                type(self).objects.filter(pk=self.pk)
                .values_list("school_id", flat=True)
                .first()
            )
            if (
                previous_school_id is not None
                and previous_school_id != self.school_id
            ):
                errors["school"] = (
                    "A student's school cannot be changed without a dedicated "
                    "school-transfer workflow."
                )
        if self.form_id and self.school_id != self.form.school_id:
            errors["form"] = "Form must belong to the student's school."
        if self.learning_area_id and self.school_id != self.learning_area.school_id:
            errors["learning_area"] = (
                "Learning area must belong to the student's school."
            )
        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        # Ensure student gets same school as its form or learning area if provided
        if not self.school_id:
            if self.form_id and self.form.school_id:
                self.school = self.form.school
            elif self.learning_area_id and self.learning_area.school_id:
                self.school = self.learning_area.school

        save_with_unique_id(
            self,
            "admission_number",
            lambda: generate_unique_id(entity_type="student", length=5),
            super().save,
            *args,
            **kwargs,
        )

    def get_current_class(self):
        if "studentclass_set" in getattr(self, "_prefetched_objects_cache", {}):
            current_enrollments = self._prefetched_objects_cache["studentclass_set"]
            return next(
                (
                    enrollment.assigned_class
                    for enrollment in current_enrollments
                    if enrollment.is_active
                    and enrollment.school_id == self.school_id
                    and enrollment.assigned_class.school_id == self.school_id
                ),
                None,
            )
        current_enrollment = (
            self.studentclass_set.filter(
                is_active=True,
                school_id=self.school_id,
                assigned_class__school_id=self.school_id,
            )
            .select_related("assigned_class")
            .first()
        )
        return current_enrollment.assigned_class if current_enrollment else None

    def get_class_history(self):
        return self.studentclass_set.all().order_by("-date_assigned")

    @property
    def current_form(self):
        current_class = self.get_current_class()
        return current_class.form if current_class else self.form

    @property
    def current_learning_area(self):
        current_class = self.get_current_class()
        return current_class.learning_area if current_class else self.learning_area

    def calculate_age(self):
        if not self.date_of_birth:
            return None
        today = date.today()
        return (
            today.year
            - self.date_of_birth.year
            - (
                (today.month, today.day)
                < (self.date_of_birth.month, self.date_of_birth.day)
            )
        )

    def __str__(self):
        school_name = self.school.name if self.school else "Unknown"
        return f"{self.full_name} ({self.admission_number}) - {school_name}"

    # Add this method to the Student model class
    def debug_get_current_class(self):
        """Debug method to diagnose issues with get_current_class"""
        logger = logging.getLogger(__name__)

        logger.info(
            f"Debugging get_current_class for student: {self.full_name} (ID: {self.id})"
        )

        # Check if StudentClass model exists
        try:
            logger.info("StudentClass model exists")
        except LookupError:
            logger.error("StudentClass model does not exist")
            return None

        # Get all class assignments for this student
        all_assignments = StudentClass.objects.filter(student=self)
        logger.info(f"Total class assignments found: {all_assignments.count()}")

        # Get active class assignments
        active_assignments = all_assignments.filter(is_active=True)
        logger.info(f"Active class assignments found: {active_assignments.count()}")

        # Log details of each assignment
        for idx, assignment in enumerate(all_assignments):
            logger.info(f"Assignment {idx+1}:")
            logger.info(
                f"  - Class: {assignment.assigned_class.name if assignment.assigned_class else 'None'}"
            )
            logger.info(f"  - Active: {assignment.is_active}")
            logger.info(f"  - Date Assigned: {assignment.date_assigned}")
            logger.info(
                f"  - School: {assignment.school.name if assignment.school else 'None'}"
            )

        # Get the current class using the original method
        current_class = self.get_current_class()
        if current_class:
            logger.info(
                f"Current class found: {current_class.name} (ID: {current_class.id})"
            )
        else:
            logger.info("No current class found")

        return current_class


class Class(models.Model):
    class_id = models.CharField(max_length=10, unique=True, editable=False)
    name = models.CharField(max_length=20)  # e.g., "1Science", "2Art1"
    form = models.ForeignKey(Form, on_delete=models.SET_NULL, null=True)
    learning_area = models.ForeignKey(
        LearningArea, on_delete=models.SET_NULL, null=True
    )
    academic_year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE)
    maximum_students = models.SmallIntegerField(default=40)
    is_active = models.BooleanField(default=True)
    # Add school relationship for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="classes",
        null=True,
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["name", "academic_year"], name="unique_class_name_academic_year"
            )
        ]
        indexes = [
            models.Index(fields=["name"]),
            models.Index(fields=["form"]),
            models.Index(fields=["learning_area"]),
            models.Index(fields=["academic_year"]),
            models.Index(fields=["school"]),
        ]

    def clean(self):
        super().clean()
        errors = {}
        academic_year_school_id = (
            self.academic_year.school_id if self.academic_year_id else None
        )
        school_id = self.school_id or academic_year_school_id
        if self.maximum_students <= 0:
            errors["maximum_students"] = "Maximum students must be greater than zero."
        if not school_id:
            errors["school"] = "Class must belong to a school."
        else:
            if academic_year_school_id != school_id:
                errors["academic_year"] = "Academic year must belong to the class school."
            if self.form_id and self.form.school_id != school_id:
                errors["form"] = "Form must belong to the class school."
            if self.learning_area_id and self.learning_area.school_id != school_id:
                errors["learning_area"] = (
                    "Learning area must belong to the class school."
                )
        if self.pk and self.academic_year_id:
            previous_academic_year_id = (
                type(self).objects.filter(pk=self.pk)
                .values_list("academic_year_id", flat=True)
                .first()
            )
            if (
                previous_academic_year_id is not None
                and previous_academic_year_id != self.academic_year_id
            ):
                has_history = (
                    StudentClass.objects.filter(assigned_class_id=self.pk).exists()
                    or ClassSubject.objects.filter(class_name_id=self.pk).exists()
                    or ClassTeacher.objects.filter(class_assigned_id=self.pk).exists()
                    or TeacherSubjectAssignment.objects.filter(
                        class_assigned_id=self.pk
                    ).exists()
                    or self.assigned_quizzes.exists()
                )
                if has_history:
                    errors["academic_year"] = (
                        "A class's academic year cannot change after academic "
                        "history has been recorded."
                    )
        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        # Ensure class gets same school as its form, learning area, or academic year
        if not self.school_id:
            if self.form_id and self.form.school_id:
                self.school = self.form.school
            elif self.learning_area_id and self.learning_area.school_id:
                self.school = self.learning_area.school
            elif self.academic_year_id and self.academic_year.school_id:
                self.school = self.academic_year.school

        save_with_unique_id(
            self,
            "class_id",
            lambda: generate_unique_id("CLS"),
            super().save,
            *args,
            **kwargs,
        )

    def get_current_student_count(self):
        if hasattr(self, "current_student_count"):
            return self.current_student_count
        return StudentClass.objects.filter(
            assigned_class=self,
            is_active=True,
            school=self.school,
            student__school=self.school,
        ).count()

    def is_class_full(self):
        return self.get_current_student_count() >= self.maximum_students

    def __str__(self):
        school_name = self.school.name if self.school else "Unknown"
        return f"{self.name} ({school_name})"


class ClassTeacher(models.Model):
    """
    Tracks the assignment of teachers to classes with history and status.
    Similar to TeacherSubjectAssignment but specifically for class teacher role.
    """

    teacher = models.ForeignKey(Teacher, on_delete=models.CASCADE)
    class_assigned = models.ForeignKey(Class, on_delete=models.CASCADE)
    academic_year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE)
    date_assigned = models.DateField(auto_now_add=True)
    assigned_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True
    )
    is_active = models.BooleanField(default=True)
    # Add school relationship for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="class_teachers",
        null=True,
    )

    class Meta:
        indexes = [
            models.Index(fields=["teacher", "is_active"]),
            models.Index(fields=["class_assigned", "academic_year", "is_active"]),
            models.Index(fields=["academic_year", "is_active"]),
            models.Index(fields=["school", "is_active"]),
        ]

    def clean(self):
        super().clean()
        if self.is_active:
            existing = ClassTeacher.objects.filter(
                class_assigned=self.class_assigned,
                academic_year=self.academic_year,
                is_active=True,
                school=self.school,  # Add school filter for multi-tenancy
            ).exclude(pk=self.pk)

            if existing.exists():
                raise ValidationError(
                    f"There is already an active class teacher for {self.class_assigned} "
                    f"for {self.academic_year}."
                )

    def save(self, *args, **kwargs):
        # Ensure class teacher assignment gets school from teacher, class, or academic year
        if not self.school:
            if self.teacher and self.teacher.school:
                self.school = self.teacher.school
            elif self.class_assigned and self.class_assigned.school:
                self.school = self.class_assigned.school
            elif self.academic_year and self.academic_year.school:
                self.school = self.academic_year.school

        super().save(*args, **kwargs)

    def __str__(self):
        school_name = self.school.name if self.school else "Unknown"
        return f"{self.teacher.full_name} - Class Teacher for {self.class_assigned.name} ({school_name})"


class StudentClass(models.Model):
    student = models.ForeignKey(Student, on_delete=models.CASCADE)
    assigned_class = models.ForeignKey(Class, on_delete=models.CASCADE)
    date_assigned = models.DateField(auto_now_add=True)
    is_active = models.BooleanField(default=True)
    assigned_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True
    )
    # Add school relationship for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="student_classes",
        null=True,
    )

    class Meta:
        indexes = [
            models.Index(fields=["student", "is_active"]),
            models.Index(fields=["assigned_class", "is_active"]),
            models.Index(fields=["student", "assigned_class", "is_active"]),
            models.Index(fields=["school", "is_active"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["student", "school"],
                condition=models.Q(is_active=True, school__isnull=False),
                name="unique_active_student_enrollment_per_school",
            )
        ]

    def clean(self):
        super().clean()
        if self.pk:
            previous_values = (
                type(self).objects.filter(pk=self.pk)
                .values("student_id", "assigned_class_id", "school_id", "is_active")
                .first()
            )
            if previous_values:
                for field in ("student_id", "assigned_class_id", "school_id"):
                    if previous_values[field] != getattr(self, field):
                        raise ValidationError({
                            field.removesuffix("_id"): (
                                "Enrollment history cannot be reassigned; "
                                "create a new enrollment record."
                            )
                        })
                if not previous_values["is_active"] and self.is_active:
                    raise ValidationError({
                        "is_active": (
                            "A historical enrollment cannot be reactivated; "
                            "create a new enrollment record."
                        )
                    })

        school_id = (
            self.school_id
            or (self.student.school_id if self.student_id else None)
            or (self.assigned_class.school_id if self.assigned_class_id else None)
        )
        if (
            school_id is None
            or self.student.school_id != school_id
            or self.assigned_class.school_id != school_id
            or self.assigned_class.academic_year.school_id != school_id
            or not self.student.is_active
            or not self.assigned_class.is_active
        ):
            raise ValidationError(
                "Active student, active class, and enrollment must belong to the same school."
            )

        if self.is_active:
            existing = StudentClass.objects.filter(
                student=self.student, is_active=True, school_id=school_id
            ).exclude(pk=self.pk)

            if existing.exists():
                raise ValidationError(
                    f"Student {self.student} is already assigned to an active class in this school."
                )
            current_count = StudentClass.objects.filter(
                assigned_class=self.assigned_class,
                is_active=True,
                school_id=school_id,
                student__school_id=school_id,
            ).exclude(pk=self.pk).count()
            if current_count >= self.assigned_class.maximum_students:
                raise ValidationError({
                    "assigned_class": "The selected class has reached its capacity."
                })

    def save(self, *args, **kwargs):
        # Ensure student class gets school from student, assigned class, or assigned_by
        if not self.school:
            if self.student and self.student.school:
                self.school = self.student.school
            elif self.assigned_class and self.assigned_class.school:
                self.school = self.assigned_class.school
            elif self.assigned_by and self.assigned_by.school:
                self.school = self.assigned_by.school

        super().save(*args, **kwargs)

    def __str__(self):
        school_name = self.school.name if self.school else "Unknown"
        return f"{self.student} - {self.assigned_class} ({school_name})"


class Subject(models.Model):
    subject_code = models.CharField(max_length=10, unique=True, editable=False)
    subject_name = models.CharField(max_length=100)
    learning_area = models.ForeignKey(
        LearningArea, on_delete=models.SET_NULL, null=True
    )  # Changed to ForeignKey
    department = models.ForeignKey(
        Department, on_delete=models.CASCADE, null=True, blank=True
    )
    # Add school relationship for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="subjects",
        null=True,
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        indexes = [
            models.Index(fields=["learning_area"]),
            models.Index(fields=["department"]),
            models.Index(fields=["school"]),
        ]
        # Ensure subject codes are unique per school
        unique_together = ["subject_code", "school"]

    def clean(self):
        super().clean()
        errors = {}
        if self.school_id and self.department_id:
            if self.department.school_id != self.school_id:
                errors["department"] = (
                    "Department must belong to the subject's school."
                )
        if self.school_id and self.learning_area_id:
            if self.learning_area.school_id != self.school_id:
                errors["learning_area"] = (
                    "Learning area must belong to the subject's school."
                )
        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        # Ensure subject gets same school as its department or learning area if provided
        if not self.school_id:
            if self.department_id and self.department.school_id:
                self.school = self.department.school
            elif self.learning_area_id and self.learning_area.school_id:
                self.school = self.learning_area.school

        save_with_unique_id(
            self,
            "subject_code",
            lambda: generate_unique_id(entity_type="subject", length=5),
            super().save,
            *args,
            **kwargs,
        )

    def __str__(self):
        school_name = self.school.name if self.school else "Unknown"
        return f"{self.subject_code} - {self.subject_name} ({school_name})"


class TeacherSubjectAssignment(models.Model):
    assignment_id = models.CharField(max_length=10, unique=True, editable=False)
    teacher = models.ForeignKey(Teacher, on_delete=models.CASCADE)
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE)
    class_assigned = models.ForeignKey(Class, on_delete=models.CASCADE)
    academic_year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE)
    date_assigned = models.DateField(auto_now_add=True)
    assigned_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True
    )
    is_active = models.BooleanField(default=True)

    # Add new fields for tracking assignment history
    last_modified = models.DateTimeField(auto_now=True)
    previous_teacher = models.ForeignKey(
        Teacher,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="previous_assignments",
    )
    assignment_history = models.JSONField(default=list, blank=True)

    # Add school relationship for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="teacher_subject_assignments",
        null=True,
    )

    class Meta:
        indexes = [
            models.Index(fields=["teacher", "is_active"]),
            models.Index(fields=["class_assigned", "subject", "is_active"]),
            models.Index(fields=["academic_year", "is_active"]),
            models.Index(
                fields=["subject", "class_assigned", "academic_year", "is_active"]
            ),
            models.Index(fields=["school", "is_active"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["school", "subject", "class_assigned", "academic_year"],
                condition=models.Q(is_active=True, school__isnull=False),
                name="unique_active_teacher_subject_assignment_per_school",
            )
        ]

    def clean(self):
        super().clean()
        if not all(
            (
                self.teacher_id,
                self.subject_id,
                self.class_assigned_id,
                self.academic_year_id,
            )
        ):
            raise ValidationError(
                "Teacher, subject, class, and academic year are required."
            )
        school_id = (
            self.school_id
            or (self.class_assigned.school_id if self.class_assigned_id else None)
        )
        if (
            school_id is None
            or self.teacher.school_id != school_id
            or self.subject.school_id != school_id
            or self.class_assigned.school_id != school_id
            or not self.class_assigned.is_active
            or self.academic_year.school_id != school_id
            or not self.teacher.is_active
        ):
            raise ValidationError(
                "Teacher, subject, class, academic year, and assignment must belong to the same school."
            )

        if not ClassSubject.objects.filter(
            subject_id=self.subject_id,
            class_name_id=self.class_assigned_id,
            academic_year_id=self.academic_year_id,
            school_id=school_id,
        ).exists():
            raise ValidationError(
                "The subject must be allocated to the selected class and academic year."
            )

        if self.is_active:
            existing = TeacherSubjectAssignment.objects.filter(
                subject=self.subject,
                class_assigned=self.class_assigned,
                academic_year=self.academic_year,
                is_active=True,
                school_id=school_id,
            ).exclude(pk=self.pk)

            if existing.exists():
                raise ValidationError(
                    f"There is already an active assignment for {self.subject} in {self.class_assigned} "
                    f"for {self.academic_year}."
                )

    def save(self, *args, **kwargs):
        # Ensure assignment gets school from teacher, subject, class, or academic year
        if not self.school_id:
            if self.teacher_id and self.teacher.school_id:
                self.school = self.teacher.school
            elif self.subject_id and self.subject.school_id:
                self.school = self.subject.school
            elif self.class_assigned_id and self.class_assigned.school_id:
                self.school = self.class_assigned.school
            elif self.academic_year_id and self.academic_year.school_id:
                self.school = self.academic_year.school

        # Track assignment history when a teacher is changed
        if self.pk:  # If this is an update
            try:
                old_instance = TeacherSubjectAssignment.objects.get(pk=self.pk)
                if old_instance.teacher != self.teacher:
                    self.previous_teacher = old_instance.teacher

                    # Add to assignment history
                    history_entry = {
                        "date": date.today().isoformat(),
                        "previous_teacher_id": old_instance.teacher.staff_id,
                        "previous_teacher_name": old_instance.teacher.full_name,
                        "new_teacher_id": self.teacher.staff_id,
                        "new_teacher_name": self.teacher.full_name,
                        "action": "reassigned",
                    }

                    if isinstance(self.assignment_history, list):
                        self.assignment_history.append(history_entry)
                    else:
                        self.assignment_history = [history_entry]
            except TeacherSubjectAssignment.DoesNotExist:
                pass

        save_with_unique_id(
            self,
            "assignment_id",
            lambda: generate_unique_id(entity_type="assignment", length=5),
            super().save,
            *args,
            **kwargs,
        )

    @classmethod
    def get_teacher_workload(cls, teacher_id, academic_year=None, school=None):
        """
        Get a summary of a teacher's workload

        Args:
            teacher_id: The ID of the teacher
            academic_year: Optional academic year filter
            school: Optional school filter for multi-tenancy

        Returns:
            dict: Summary of teacher's workload
        """
        query = cls.objects.filter(teacher__staff_id=teacher_id, is_active=True)

        if academic_year:
            query = query.filter(academic_year=academic_year)

        if school:
            query = query.filter(school=school)

        # Group by class and count subjects
        class_summary = {}
        for assignment in query:
            class_name = assignment.class_assigned.name
            if class_name not in class_summary:
                class_summary[class_name] = {
                    "class_id": assignment.class_assigned.id,
                    "subjects": [],
                }

            class_summary[class_name]["subjects"].append(
                {
                    "subject_id": assignment.subject.id,
                    "subject_name": assignment.subject.subject_name,
                    "assignment_id": assignment.assignment_id,
                }
            )

        return {
            "total_classes": len(class_summary),
            "total_subjects": query.count(),
            "class_details": class_summary,
        }

    def __str__(self):
        school_name = self.school.name if self.school else "Unknown"
        return (
            f"{self.teacher} - {self.subject} - {self.class_assigned} ({school_name})"
        )


class ClassSubject(models.Model):
    class_subject_id = models.CharField(max_length=10, unique=True, editable=False)
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE)
    class_name = models.ForeignKey(Class, on_delete=models.CASCADE)
    academic_year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE)
    # Add direct school field for multi-tenancy
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="class_subjects",
        null=True,
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["subject", "class_name", "academic_year"],
                name="unique_class_subject",
            )
        ]
        indexes = [
            models.Index(fields=["subject"]),
            models.Index(fields=["class_name"]),
            models.Index(fields=["academic_year"]),
            models.Index(fields=["school"]),
        ]

    def clean(self):
        super().clean()
        if not all((self.subject_id, self.class_name_id, self.academic_year_id)):
            raise ValidationError(
                "Subject, class, and academic year are required."
            )
        school_id = (
            self.school_id
            or (self.class_name.school_id if self.class_name_id else None)
        )
        if (
            school_id is None
            or self.class_name.school_id != school_id
            or self.subject.school_id != school_id
            or self.academic_year.school_id != school_id
            or not self.class_name.is_active
            or not self.subject.is_active
            or self.class_name.academic_year_id != self.academic_year_id
        ):
            raise ValidationError(
                "Subject allocation, subject, class, and academic year must belong to the same school and year."
            )

    def save(self, *args, **kwargs):
        # Automatically set school from related models if not provided
        if not self.school_id:
            if self.class_name_id and self.class_name.school_id:
                self.school = self.class_name.school
            elif self.subject_id and self.subject.school_id:
                self.school = self.subject.school

        save_with_unique_id(
            self,
            "class_subject_id",
            lambda: generate_unique_id("CS"),
            super().save,
            *args,
            **kwargs,
        )

    def __str__(self):
        return f"{self.subject.subject_name} in {self.class_name.name} ({self.academic_year.name})"


class SchoolAuthoritySignature(models.Model):
    """
    Model to store signatures of different school authorities that can appear on reports.
    """

    AUTHORITY_TYPES = (
        ("headmaster", "Headmaster/Principal"),
        ("academic_head", "Academic Headmaster"),
        ("deputy_head", "Deputy Headmaster"),
        ("exam_officer", "Examination Officer"),
        ("other", "Other Authority"),
    )

    authority_type = models.CharField(max_length=20, choices=AUTHORITY_TYPES)
    name = models.CharField(max_length=100)
    title = models.CharField(max_length=100)
    signature = models.ImageField(upload_to="static/signatures/")
    is_active = models.BooleanField(default=True)
    custom_title = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text="Custom title if 'Other Authority' is selected",
    )

    # Link to school information
    school = models.ForeignKey(
        "SchoolInformation",
        on_delete=models.CASCADE,
        related_name="authority_signatures",
    )

    # Metadata
    date_created = models.DateTimeField(auto_now_add=True)
    last_updated = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("school", "authority_type")
        verbose_name = "School Authority Signature"
        verbose_name_plural = "School Authority Signatures"

    def clean(self):
        if self.authority_type == "other" and not self.custom_title:
            raise ValidationError(
                "Custom title is required when 'Other Authority' is selected."
            )

    def display_title(self):
        """Return the appropriate title to display."""
        if self.authority_type == "other":
            return self.custom_title
        return self.get_authority_type_display()

    def __str__(self):
        return f"{self.name} - {self.display_title()}"


class SchoolInformation(models.Model):
    """
    Model to store school information that can be used in reports and official documents.
    Modified to support multiple schools in a multi-tenant architecture.
    """

    name = models.CharField(max_length=100)
    short_name = models.CharField(
        max_length=20, help_text="Abbreviation or short name of the school"
    )
    slug = models.SlugField(
        max_length=100,
        unique=True,
        help_text="URL-friendly version of the school name, used in subdomains",
        default="default-school",  # Add a default value
    )
    address = models.TextField()
    postal_code = models.CharField(max_length=20, blank=True, null=True)
    phone_number = models.CharField(max_length=20)
    email = models.EmailField(blank=True, null=True)
    website = models.URLField(blank=True, null=True)

    # School identifiers
    school_code = models.CharField(
        max_length=20, blank=True, null=True, help_text="Official school code/ID"
    )

    # Visual elements
    logo = models.ImageField(upload_to="static/school_image/", blank=True, null=True)
    school_stamp = models.ImageField(
        upload_to="static/school_image/", blank=True, null=True
    )

    # Report card elements
    report_header = models.TextField(
        blank=True, null=True, help_text="Custom header text for reports"
    )
    report_footer = models.TextField(
        blank=True, null=True, help_text="Custom footer text for reports"
    )

    # School motto and vision
    motto = models.CharField(max_length=200, blank=True, null=True)
    vision = models.TextField(blank=True, null=True)
    mission = models.TextField(blank=True, null=True)

    # System settings
    grading_system_description = models.TextField(
        blank=True,
        null=True,
        help_text="Description of the grading system to appear on reports",
    )

    # Current Term and Academic Year Settings
    current_academic_year = models.ForeignKey(
        AcademicYear,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="current_for_school",
    )
    current_term = models.ForeignKey(
        Term,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="current_for_school",
    )

    # Active flag (now indicates if the school is active, not singleton pattern)
    is_active = models.BooleanField(default=True)

    # Metadata
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_school_info",
    )
    updated_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_school_info",
    )
    date_created = models.DateTimeField(auto_now_add=True)
    last_updated = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "School Information"
        verbose_name_plural = "School Information"

    def save(self, *args, **kwargs):
        """
        Update the active status of related academic year and term records.
        """
        # Generate slug if not provided
        if not self.slug:
            self.slug = slugify(self.name)

        # Save the object first
        super().save(*args, **kwargs)

        # Update current academic year status
        if self.current_academic_year:
            # Turn off is_current for all other academic years for this school
            AcademicYear.objects.filter(
                school=self,
                is_current=True,
            ).exclude(
                pk=self.current_academic_year.pk
            ).update(is_current=False)

            # Set the selected academic year as current
            AcademicYear.objects.filter(pk=self.current_academic_year.pk).update(
                is_current=True
            )

        # Update current term status
        if self.current_term:
            # Turn off is_current for all terms for this school
            Term.objects.filter(
                school=self,
                is_current=True,
            ).exclude(
                pk=self.current_term.pk
            ).update(is_current=False)

            # Set the selected term as current
            Term.objects.filter(pk=self.current_term.pk).update(is_current=True)

    def get_signature(self, authority_type):
        """Get the active signature for a specific authority type."""
        try:
            return self.authority_signatures.get(
                authority_type=authority_type, is_active=True
            )
        except SchoolAuthoritySignature.DoesNotExist:
            return None

    @property
    def headmaster_signature(self):
        """Convenience method to get the headmaster's signature."""
        return self.get_signature("headmaster")

    @property
    def academic_head_signature(self):
        """Convenience method to get the academic headmaster's signature."""
        return self.get_signature("academic_head")

    @classmethod
    def get_active(cls):
        """
        Get the active school information record.
        This method is maintained for backward compatibility.
        In multi-tenant context, it should be called with a school parameter.
        """
        try:
            return cls.objects.filter(is_active=True).first()
        except cls.DoesNotExist:
            # Return the most recently updated record if no active record exists
            return cls.objects.order_by("-last_updated").first()

    @classmethod
    def get_school_by_slug(cls, slug):
        """Get a school by its slug."""
        try:
            return cls.objects.get(slug=slug, is_active=True)
        except cls.DoesNotExist:
            return None

    @classmethod
    def get_current_academic_year(cls, school=None):
        """Get the current academic year for a specific school."""
        if school:
            # First check if the school has a current academic year set directly
            if school.current_academic_year:
                return school.current_academic_year

            # If not, look for an academic year marked as current for this school
            current_year = AcademicYear.objects.filter(
                school=school, is_current=True
            ).first()
            if current_year:
                return current_year

        # For superadmins or if no school-specific year is found
        if not school:
            # Return any academic year marked as current (for superadmins)
            return AcademicYear.objects.filter(is_current=True).first()

        # If we get here, there's no current academic year for this school
        return None

    @classmethod
    def get_current_term(cls, school=None):
        """Get the current term for a specific school."""
        if school:
            if (
                school.current_term
                and school.current_term.school_id == school.pk
            ):
                return school.current_term
            return Term.objects.filter(school=school, is_current=True).first()
        return Term.objects.filter(is_current=True).first()

    def __str__(self):
        return self.name


# Helper functions for easy access to current settings
def get_current_academic_year():
    """Helper function to get the current academic year."""
    return SchoolInformation.get_current_academic_year()


def get_current_term(school=None):
    """Helper function to get the current term, optionally scoped to a school."""
    return SchoolInformation.get_current_term(school)


@receiver(post_save, sender=Student)
def create_student_user(sender, instance, created, **kwargs):
    """
    Create a user account for a newly created student.

    This function creates a user account when a new student is created,
    with username based on admission number and a secure random password.
    A password setup link is sent instead of emailing the generated password.
    """
    if created:
        # Check if a user already exists for this student
        if User.objects.filter(student_profile=instance).exists():
            return  # User already exists, don't create another one

        # Use admission number as username
        username = instance.admission_number

        # Check if a user with this username already exists
        if User.objects.filter(username=username).exists():
            # Append a random string to ensure uniqueness
            raise ValidationError(
                "A user with this admission number already exists. Please use a different admission number."
            )

        # Generate secure password
        password = generate_secure_password()
        user_email = instance.email
        if not user_email or User.objects.filter(email=user_email).exists():
            user_email = f"{instance.admission_number}@example.com"

        # Create user account with school field set from student
        user = User.objects.create(
            username=username,
            email=user_email,
            full_name=instance.full_name,
            role="student",
            password=make_password(password),
            student_profile=instance,
            school=instance.school,  # Set the school from the student instance
        )

        # Send a password setup link only to a supplied email address.
        if instance.email and user.email == instance.email:
            from .account_security import schedule_password_setup_email

            schedule_password_setup_email(user)


@receiver(pre_delete, sender=Student)
def delete_student_user(sender, instance, **kwargs):
    """
    Delete associated user account when a student is deleted.

    This signal handler ensures that when a student record is deleted,
    the corresponding user account is also deleted to maintain data integrity.
    """
    # Find and delete the associated user account
    User.objects.filter(student_profile=instance).delete()


@receiver(post_save, sender=Teacher)
def create_teacher_user(sender, instance, created, **kwargs):
    """
    Create a user account for a newly created teacher.

    This function creates a user account when a new teacher is created,
    with username based on staff_id and a secure random password.
    A password setup link is sent instead of emailing the generated password.
    """
    if created and not instance.skip_user_creation:
        # Check if a user already exists for this teacher
        if User.objects.filter(teacher_profile=instance).exists():
            return  # User already exists, don't create another one

        # Use staff_id as username
        username = instance.staff_id

        # Check if a user with this username already exists
        if User.objects.filter(username=username).exists():
            # Raise error if username already exists
            raise ValidationError(
                "A user with this staff ID already exists. Please use a different staff ID."
            )

        # Generate secure password
        password = generate_secure_password()

        # Create user account
        user = User.objects.create(
            username=username,
            email=instance.email
            or f"{instance.staff_id}@example.com",  # Use email if available or generate one
            full_name=instance.full_name,
            role="teacher",
            password=make_password(password),
            teacher_profile=instance,
            school=instance.school,  # Set the school from the teacher instance
        )

        # Send a password setup link only to a supplied email address.
        if instance.email:
            from .account_security import schedule_password_setup_email

            schedule_password_setup_email(user)


@receiver(pre_delete, sender=Teacher)
def delete_teacher_user(sender, instance, **kwargs):
    """
    Delete associated user account when a teacher is deleted.

    This signal handler ensures that when a teacher record is deleted,
    the corresponding user account is also deleted to maintain data integrity.
    """
    # Find and delete the associated user account
    User.objects.filter(teacher_profile=instance).delete()


# Add model for centralized OAuth credentials storage
class OAuthCredentialStore(models.Model):
    """Store OAuth credentials for service accounts"""

    service_name = models.CharField(max_length=100, unique=True)
    client_id = models.CharField(max_length=255)
    client_secret = models.CharField(max_length=255)
    refresh_token = models.TextField()
    access_token = models.TextField(blank=True, null=True)
    token_uri = models.CharField(
        max_length=255, default="https://oauth2.googleapis.com/token"
    )
    scopes = models.JSONField(default=list)
    email = models.EmailField()
    is_active = models.BooleanField(default=True)
    last_updated = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.service_name} - {self.email}"

    @classmethod
    def get_email_credentials(cls):
        """Get credentials for email service"""
        return cls.objects.filter(service_name="gmail", is_active=True).first()


# Add these models at the end of the file, before any closing comments
class QuizCategory(models.Model):
    """Categories for organizing quizzes"""

    name = models.CharField(
        max_length=100, help_text="Category name (e.g., 'Midterm Exam', 'Practice Quiz')"
    )
    description = models.TextField(
        blank=True, null=True, help_text="Detailed description of the category"
    )
    color = models.CharField(
        max_length=7,
        default="#3B82F6",
        help_text="Hex color code for UI display (e.g., #3B82F6)",
    )
    icon = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        help_text="Icon class name for UI (e.g., 'fa-book', 'bi-book')",
    )
    is_active = models.BooleanField(
        default=True, help_text="Whether this category is currently active"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    school = models.ForeignKey(
        SchoolInformation,
        on_delete=models.CASCADE,
        related_name="quiz_categories",
        help_text="School this category belongs to",
    )

    class Meta:
        verbose_name = "Quiz Category"
        verbose_name_plural = "Quiz Categories"
        unique_together = [["name", "school"]]
        ordering = ["name"]
        indexes = [
            models.Index(fields=["school", "is_active"]),
            models.Index(fields=["name", "school"]),
        ]

    def __str__(self):
        return f"{self.name} - {self.school.name}"

    def get_quiz_count(self):
        """Get the count of active quizzes in this category"""
        return Quiz.objects.filter(category=self, is_active=True, status="published").count()

    def get_published_quiz_count(self):
        """Get the count of published quizzes in this category"""
        return Quiz.objects.filter(
            category=self, is_active=True, status="published"
        ).count()


class Quiz(models.Model):
    """Main quiz model with comprehensive features for quiz management"""

    DIFFICULTY_CHOICES = [
        ("easy", "Easy"),
        ("medium", "Medium"),
        ("hard", "Hard"),
    ]

    STATUS_CHOICES = [
        ("draft", "Draft"),
        ("published", "Published"),
        ("archived", "Archived"),
    ]

    quiz_id = models.CharField(
        max_length=15, unique=True, editable=False, help_text="Unique quiz identifier"
    )
    title = models.CharField(
        max_length=200, help_text="Quiz title (e.g., 'Mathematics Midterm Exam')"
    )
    description = models.TextField(
        blank=True, null=True, help_text="Detailed description of the quiz"
    )
    instructions = models.TextField(
        blank=True,
        null=True,
        help_text="Instructions for students taking the quiz",
    )
    slug = models.SlugField(
        max_length=220, unique=True, blank=True, help_text="URL-friendly identifier"
    )

    # Relationships
    subject = models.ForeignKey(
        Subject,
        on_delete=models.CASCADE,
        related_name="quizzes",
        help_text="Subject this quiz belongs to",
    )
    category = models.ForeignKey(
        QuizCategory,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="quizzes",
        help_text="Category for organizing quizzes",
    )
    teacher = models.ForeignKey(
        Teacher,
        on_delete=models.CASCADE,
        related_name="created_quizzes",
        help_text="Teacher who created this quiz",
    )
    classes = models.ManyToManyField(
        Class,
        related_name="assigned_quizzes",
        blank=True,
        help_text="Classes assigned to take this quiz",
    )
    academic_year = models.ForeignKey(
        AcademicYear,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="quizzes",
        help_text="Academic year this quiz belongs to",
    )
    term = models.ForeignKey(
        Term,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="quizzes",
        help_text="Term this quiz belongs to",
    )

    # Quiz settings
    difficulty = models.CharField(
        max_length=10,
        choices=DIFFICULTY_CHOICES,
        default="medium",
        help_text="Overall difficulty level of the quiz",
    )
    status = models.CharField(
        max_length=10,
        choices=STATUS_CHOICES,
        default="draft",
        help_text="Current status of the quiz",
    )
    time_limit = models.PositiveIntegerField(
        help_text="Time limit in minutes (0 for unlimited)", default=60
    )
    total_marks = models.PositiveIntegerField(
        default=0, help_text="Total marks for the quiz (auto-calculated)"
    )
    passing_marks = models.PositiveIntegerField(
        default=0, help_text="Minimum marks required to pass"
    )
    pass_percentage = models.FloatField(
        default=50.0,
        validators=[MinValueValidator(0.0), MaxValueValidator(100.0)],
        help_text="Passing percentage threshold (0-100)",
    )

    # Availability settings
    available_from = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Date and time when quiz becomes available",
    )
    available_until = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Date and time when quiz becomes unavailable",
    )
    max_attempts = models.PositiveIntegerField(
        default=1,
        validators=[MinValueValidator(1)],
        help_text="Maximum number of attempts allowed per student",
    )

    # Quiz behavior
    randomize_questions = models.BooleanField(
        default=False, help_text="Randomize question order for each attempt"
    )
    randomize_answers = models.BooleanField(
        default=False, help_text="Randomize answer choices order"
    )
    show_results_immediately = models.BooleanField(
        default=True, help_text="Show results immediately after submission"
    )
    results_released_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="When delayed quiz results were released to students",
    )
    show_correct_answers = models.BooleanField(
        default=True, help_text="Show correct answers after completion"
    )
    allow_review = models.BooleanField(
        default=True, help_text="Allow students to review their answers"
    )
    require_password = models.BooleanField(
        default=False, help_text="Require password to access quiz"
    )
    quiz_password = models.CharField(
        max_length=100, blank=True, null=True, help_text="Password to access quiz"
    )

    # Metadata
    is_active = models.BooleanField(
        default=True, help_text="Whether this quiz is active"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Multi-tenancy
    school = models.ForeignKey(
        SchoolInformation,
        on_delete=models.CASCADE,
        related_name="quizzes",
        help_text="School this quiz belongs to",
    )

    class Meta:
        verbose_name = "Quiz"
        verbose_name_plural = "Quizzes"
        indexes = [
            models.Index(fields=["subject", "status"]),
            models.Index(fields=["teacher", "status"]),
            models.Index(fields=["school", "status"]),
            models.Index(fields=["academic_year", "term", "status"]),
            models.Index(fields=["available_from", "available_until"]),
            models.Index(fields=["status", "is_active"]),
            models.Index(fields=["created_at"]),
        ]
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                check=models.Q(passing_marks__lte=models.F("total_marks")),
                name="passing_marks_not_exceed_total",
            ),
        ]

    def save(self, *args, **kwargs):
        # Set school from subject if not provided
        if not self.school_id and self.subject_id:
            self.school = self.subject.school

        # Set academic_year and term from school if not provided
        if not self.academic_year_id and self.school_id:
            self.academic_year = self.school.current_academic_year
        if not self.term_id and self.school_id:
            self.term = self.school.current_term

        # Ensure term belongs to academic_year
        if self.term_id and self.academic_year_id:
            if self.term.academic_year_id != self.academic_year_id:
                self.term = None

        if self.quiz_password and not is_password_hashed(self.quiz_password):
            self.quiz_password = make_password(self.quiz_password)

        has_custom_slug = bool(self.slug)
        base_slug = slugify(self.title or "quiz")

        def on_quiz_id_assigned(new_id):
            if not has_custom_slug:
                self.slug = f"{base_slug}-{new_id}"[:220]

        if not self.slug and self.quiz_id:
            self.slug = f"{base_slug}-{self.quiz_id}"[:220]

        save_with_unique_id(
            self,
            "quiz_id",
            lambda: generate_unique_id("QZ", length=8),
            super().save,
            *args,
            on_id_assigned=on_quiz_id_assigned,
            **kwargs,
        )

    def clean(self):
        errors = {}

        # Validate availability dates
        if self.available_from and self.available_until:
            if self.available_from >= self.available_until:
                errors["available_until"] = ValidationError(
                    "Available until date must be after available from date"
                )

        # Validate passing marks
        if self.passing_marks > self.total_marks:
            errors["passing_marks"] = ValidationError(
                "Passing marks cannot exceed total marks"
            )

        # Validate password requirement
        if self.require_password and not self.quiz_password:
            errors["quiz_password"] = ValidationError(
                "Password is required when 'Require password' is enabled"
            )

        # Validate time limit
        if self.time_limit < 0:
            errors["time_limit"] = ValidationError("Time limit cannot be negative")

        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return f"{self.title} - {self.subject.subject_name}"

    def is_available(self, student=None):
        """Check if quiz is currently available for a student"""
        now = timezone.now()

        # Check status
        if self.status != "published" or not self.is_active:
            return False, "Quiz is not published or active"

        # Check availability dates
        if self.available_from and now < self.available_from:
            return False, f"Quiz will be available from {self.available_from}"

        if self.available_until and now > self.available_until:
            return False, f"Quiz was available until {self.available_until}"

        # Check if student has exceeded max attempts
        if student:
            attempts_count = self.attempts.filter(
                student=student,
                school_id=self.school_id,
                student__school_id=self.school_id,
                quiz__school_id=self.school_id,
                is_submitted=True,
            ).count()
            if attempts_count >= self.max_attempts:
                return False, f"Maximum attempts ({self.max_attempts}) reached"

        return True, "Quiz is available"

    def can_student_attempt(self, student):
        """Check if a student can attempt this quiz"""
        is_avail, message = self.is_available(student)
        if not is_avail:
            return False, message

        # Check if student is in assigned classes
        if self.classes.exists():
            student_class = student.get_current_class()
            if not student_class or student_class not in self.classes.all():
                return False, "Student is not assigned to this quiz"

        return True, "Student can attempt this quiz"

    def get_question_count(self):
        """Get the total number of questions in this quiz"""
        return self.questions.count()

    def calculate_total_marks(self):
        """Calculate total marks, applying choose-N rules to section totals."""
        sections = list(self.sections.filter(school_id=self.school_id).order_by("order", "pk"))
        if not sections:
            total = self.questions.aggregate(total=Sum("marks"))["total"] or 0
        else:
            total = self.questions.filter(section__isnull=True).aggregate(
                total=Sum("marks")
            )["total"] or 0
            for section in sections:
                questions = self.questions.filter(section=section, school_id=self.school_id)
                section_marks = questions.aggregate(total=Sum("marks"))["total"] or 0
                if section.choose_n is not None:
                    section_marks = section.choose_n * (
                        questions.order_by().values_list("marks", flat=True).first() or 0
                    )
                total += section_marks
        pct = self.pass_percentage if self.pass_percentage is not None else 50.0
        passing_marks = passing_marks_for(total, pct)
        if self.total_marks != total or self.passing_marks != passing_marks:
            self.total_marks = total
            self.passing_marks = passing_marks
            self.save(update_fields=["total_marks", "passing_marks"])
        return total

    def get_completion_rate(self):
        """Get percentage of students who completed the quiz"""
        total_attempts = self.attempts.count()
        if total_attempts == 0:
            return 0
        completed_attempts = self.attempts.filter(is_completed=True).count()
        return round((completed_attempts / total_attempts) * 100, 2)

    def get_average_score(self):
        """Get average score for completed attempts"""
        result = (
            self.attempts.filter(is_completed=True).aggregate(avg_score=Avg("score"))
        )
        return round(result["avg_score"] or 0, 2)

    def get_participation_count(self):
        """Get the number of unique students who attempted this quiz"""
        return self.attempts.values("student").distinct().count()

    def get_best_score(self, student):
        """Get the best score for a specific student"""
        best_attempt = (
            self.attempts.filter(student=student, is_completed=True)
            .order_by("-score")
            .first()
        )
        return best_attempt.score if best_attempt else None

    def verify_password(self, password):
        """Verify quiz password"""
        if not self.require_password:
            return True
        if not self.quiz_password:
            return False
        if is_password_hashed(self.quiz_password):
            return check_password(password, self.quiz_password)
        return self.quiz_password == password


class QuizSection(models.Model):
    school = models.ForeignKey(
        SchoolInformation, on_delete=models.CASCADE, related_name="quiz_sections"
    )
    quiz = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name="sections")
    title = models.CharField(max_length=200)
    instructions = models.TextField(blank=True)
    order = models.PositiveIntegerField(default=0)
    time_limit_minutes = models.PositiveIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1)]
    )
    choose_n = models.PositiveIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1)]
    )

    class Meta:
        ordering = ["order", "pk"]
        indexes = [models.Index(fields=["quiz", "order"])]

    def clean(self):
        errors = {}
        if self.quiz_id and self.school_id and self.quiz.school_id != self.school_id:
            errors["school"] = ValidationError("Section and quiz must belong to the same school.")
        if self.choose_n is not None and self.quiz_id and self.pk:
            questions = Question.objects.filter(
                quiz_id=self.quiz_id, school_id=self.school_id, section_id=self.pk
            )
            count = questions.count()
            if self.choose_n > count:
                errors["choose_n"] = ValidationError(
                    "Choose-N cannot exceed the number of questions in this section."
                )
            marks = list(questions.values_list("marks", flat=True).distinct()[:2])
            if len(marks) > 1:
                errors["choose_n"] = ValidationError(
                    "All questions in a Choose-N section must have equal marks."
                )
        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        if not self.school_id and self.quiz_id:
            self.school_id = self.quiz.school_id
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.quiz.title}: {self.title}"


class QuestionGroup(models.Model):
    school = models.ForeignKey(
        SchoolInformation, on_delete=models.CASCADE, related_name="question_groups"
    )
    quiz = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name="question_groups")
    section = models.ForeignKey(
        QuizSection,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="groups",
    )
    title = models.CharField(max_length=200)
    stimulus_text = models.TextField(blank=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "pk"]
        indexes = [models.Index(fields=["quiz", "section", "order"])]

    def clean(self):
        errors = {}
        if self.quiz_id and self.school_id and self.quiz.school_id != self.school_id:
            errors["school"] = ValidationError("Group and quiz must belong to the same school.")
        if self.section_id and self.quiz_id:
            if (
                self.section.quiz_id != self.quiz_id
                or self.section.school_id != self.school_id
            ):
                errors["section"] = ValidationError(
                    "A question group must belong to the same quiz and school as its section."
                )
        if self.pk and self.questions.exclude(
            quiz_id=self.quiz_id,
            school_id=self.school_id,
            section_id=self.section_id,
        ).exists():
            errors["section"] = ValidationError(
                "A group cannot move while its questions remain assigned to another section."
            )
        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        if not self.school_id and self.quiz_id:
            self.school_id = self.quiz.school_id
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.quiz.title}: {self.title}"


class Question(models.Model):
    """Individual questions within a quiz with comprehensive features"""

    QUESTION_TYPES = [
        ("multiple_choice", "Multiple Choice"),
        ("true_false", "True/False"),
        ("short_answer", "Short Answer"),
        ("essay", "Essay"),
        ("fill_blank", "Fill in the Blank"),
        ("matching", "Matching"),
        ("ordering", "Ordering"),
        ("numeric", "Numeric"),
        ("math_expression", "Math Expression"),
    ]

    DIFFICULTY_CHOICES = [
        ("easy", "Easy"),
        ("medium", "Medium"),
        ("hard", "Hard"),
    ]

    question_id = models.CharField(
        max_length=15, unique=True, editable=False, help_text="Unique question identifier"
    )
    quiz = models.ForeignKey(
        Quiz,
        on_delete=models.CASCADE,
        related_name="questions",
        help_text="Quiz this question belongs to",
    )
    section = models.ForeignKey(
        QuizSection,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="questions",
    )
    group = models.ForeignKey(
        QuestionGroup,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="questions",
    )
    question_type = models.CharField(
        max_length=20,
        choices=QUESTION_TYPES,
        help_text="Type of question (multiple choice, essay, etc.)",
    )
    question_text = models.TextField(help_text="The question text/content")
    explanation = models.TextField(
        blank=True,
        null=True,
        help_text="Explanation shown after answering (for feedback)",
    )
    correct_answer_text = models.TextField(
        blank=True,
        null=True,
        help_text="Correct answer for short answer/fill in blank questions (can be multiple answers separated by semicolons)",
    )
    config = models.JSONField(
        default=dict,
        blank=True,
        help_text="Question-type configuration, including answer keys and type-specific settings",
    )

    # Scoring
    marks = models.PositiveIntegerField(
        default=1,
        validators=[MinValueValidator(1)],
        help_text="Marks awarded for correct answer",
    )
    negative_marks = models.FloatField(
        default=0,
        validators=[MinValueValidator(0)],
        help_text="Marks deducted for wrong answer (negative marking)",
    )
    partial_credit = models.BooleanField(
        default=False, help_text="Allow partial credit for partially correct answers"
    )

    # Question settings
    difficulty = models.CharField(
        max_length=10,
        choices=DIFFICULTY_CHOICES,
        default="medium",
        help_text="Difficulty level of this question",
    )
    is_required = models.BooleanField(
        default=True, help_text="Whether this question is required to answer"
    )
    order = models.PositiveIntegerField(
        default=0, help_text="Display order within the quiz"
    )
    tags = models.JSONField(
        default=list,
        blank=True,
        help_text="Tags for categorizing questions (e.g., ['algebra', 'geometry'])",
    )

    # Media
    image = models.ImageField(
        upload_to="quiz_questions/",
        blank=True,
        null=True,
        help_text="Image associated with the question",
    )
    audio_file = models.FileField(
        upload_to="quiz_questions/audio/",
        blank=True,
        null=True,
        help_text="Audio file for the question (if applicable)",
    )

    # Metadata
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Multi-tenancy (inherited from quiz)
    school = models.ForeignKey(
        SchoolInformation,
        on_delete=models.CASCADE,
        related_name="quiz_questions",
        help_text="School this question belongs to",
    )

    class Meta:
        verbose_name = "Question"
        verbose_name_plural = "Questions"
        ordering = ["order", "created_at"]
        indexes = [
            models.Index(fields=["quiz", "order"]),
            models.Index(fields=["question_type"]),
            models.Index(fields=["difficulty"]),
            models.Index(fields=["school"]),
        ]
        constraints = [
            models.CheckConstraint(
                check=models.Q(marks__gte=1), name="question_marks_at_least_one"
            ),
            models.CheckConstraint(
                check=models.Q(negative_marks__gte=0),
                name="negative_marks_non_negative",
            ),
        ]

    def save(self, *args, **kwargs):
        # Set school from quiz
        if not self.school_id and self.quiz_id:
            self.school = self.quiz.school

        # Auto-set order if not provided
        if self.order == 0 and self.quiz:
            max_order = (
                Question.objects.filter(quiz=self.quiz).aggregate(
                    max_order=models.Max("order")
                )["max_order"]
                or 0
            )
            self.order = max_order + 1

        save_with_unique_id(
            self,
            "question_id",
            lambda: generate_unique_id("QU", length=8),
            super().save,
            *args,
            **kwargs,
        )

    def clean(self):
        errors = {}
        if self.section_id and (
            self.section.quiz_id != self.quiz_id
            or self.section.school_id != self.school_id
        ):
            errors["section"] = ValidationError(
                "A question section must belong to the same quiz and school."
            )
        if self.group_id and (
            self.group.quiz_id != self.quiz_id
            or self.group.school_id != self.school_id
            or self.group.section_id != self.section_id
        ):
            errors["group"] = ValidationError(
                "A question group must belong to the same quiz, school, and section."
            )
        if self.config:
            try:
                from .question_types import get_question_type

                self.config = get_question_type(self.question_type).validate_config(
                    self.config
                )
            except (TypeError, ValueError) as error:
                errors["config"] = ValidationError(str(error))

        # Validate answer choices for multiple choice and true/false
        if self.question_type in ["multiple_choice", "true_false"]:
            answer_choices = self.answer_choices.all()
            if answer_choices.count() < 2:
                errors["question_type"] = ValidationError(
                    f"{self.get_question_type_display()} questions must have at least 2 answer choices"
                )
            correct_choices = answer_choices.filter(is_correct=True).count()
            if correct_choices == 0:
                errors["answer_choices"] = ValidationError(
                    "At least one answer choice must be marked as correct"
                )

        # Validate correct_answer_text for text-based questions
        if self.question_type in ["short_answer", "fill_blank"]:
            if not self.correct_answer_text:
                errors["correct_answer_text"] = ValidationError(
                    f"{self.get_question_type_display()} questions require a correct answer text"
                )

        # Validate marks
        if self.marks < 1:
            errors["marks"] = ValidationError("Marks must be at least 1")

        if self.negative_marks is not None:
            if not math.isfinite(self.negative_marks):
                errors["negative_marks"] = ValidationError(
                    "Negative marks must be a finite number"
                )
            elif self.negative_marks < 0:
                errors["negative_marks"] = ValidationError(
                    "Negative marks cannot be negative"
                )

        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return f"Q{self.order}: {self.question_text[:50]}..."

    def get_correct_answer(self):
        """Get the correct answer(s) for this question"""
        if self.question_type in ["multiple_choice", "true_false"]:
            return self.answer_choices.filter(is_correct=True)
        elif self.question_type in ["short_answer", "fill_blank"]:
            # Return list of possible correct answers
            if self.correct_answer_text:
                return [
                    ans.strip()
                    for ans in self.correct_answer_text.split(";")
                    if ans.strip()
                ]
        return None

    def get_answer_choices(self):
        """Get all answer choices for multiple choice questions, ordered"""
        return self.answer_choices.all().order_by("order")

    def has_multiple_correct_answers(self):
        """Check if question has multiple correct answers"""
        if self.question_type in ["multiple_choice", "true_false"]:
            return self.answer_choices.filter(is_correct=True).count() > 1
        elif self.question_type in ["short_answer", "fill_blank"]:
            if self.correct_answer_text:
                answers = [
                    ans.strip()
                    for ans in self.correct_answer_text.split(";")
                    if ans.strip()
                ]
                return len(answers) > 1
        return False

    def get_answer_count(self):
        """Get the number of answer choices"""
        return self.answer_choices.count()

    def is_valid(self):
        """Check if question is valid (has required components)"""
        if self.question_type in ["multiple_choice", "true_false"]:
            return (
                self.answer_choices.count() >= 2
                and self.answer_choices.filter(is_correct=True).exists()
            )
        if self.question_type == "essay":
            return True

        config = self.config if isinstance(self.config, dict) else {}
        legacy_answer = self.correct_answer_text or ""
        try:
            from .question_types import get_question_type

            question_type = get_question_type(self.question_type)
            if self.question_type in {"short_answer", "fill_blank"}:
                config = question_type.validate_config(config)
                if self.question_type == "fill_blank" and config.get("blanks"):
                    return True
                answers = config.get("accepted_answers", [])
                if any(answer.strip() for answer in answers):
                    return True
                return any(answer.strip() for answer in legacy_answer.split(";"))

            if self.question_type == "matching":
                pairs = config.get("pairs")
                if pairs:
                    return len(question_type.validate_config(config)["pairs"]) >= 2
                legacy_pairs = [
                    {
                        "id": f"legacy-{index}",
                        "left": left.strip(),
                        "right": right.strip(),
                    }
                    for index, pair in enumerate(legacy_answer.split(";"))
                    if "=" in pair
                    for left, right in [pair.split("=", 1)]
                ]
                if not legacy_pairs:
                    return False
                normalized_pairs = question_type.validate_config(
                    {"pairs": legacy_pairs}
                )["pairs"]
                return len(normalized_pairs) >= 2

            if self.question_type == "ordering":
                items = config.get("items")
                if items:
                    items = question_type.validate_config(config)["items"]
                else:
                    items = [
                        item.strip()
                        for item in legacy_answer.split(";")
                        if item.strip()
                    ]
                if not items:
                    return False
                normalized = question_type.validate_config({"items": items})["items"]
                return len(normalized) >= 2

            if self.question_type == "numeric":
                if config.get("value") not in (None, "") or config.get("raw_value") not in (None, ""):
                    question_type.validate_config(config)
                    return True
                if legacy_answer.strip():
                    from .question_types.maths import _split_numeric_and_unit
                    num_part, unit_part = _split_numeric_and_unit(legacy_answer)
                    question_type.validate_config({"raw_value": num_part, "value": num_part, "unit": unit_part})
                    return True
                return False

            if self.question_type == "math_expression":
                answers = config.get("accepted_answers")
                if answers:
                    normalized = question_type.validate_config(config)
                    return bool(normalized.get("accepted_answers"))
                legacy_items = [item.strip() for item in legacy_answer.split(";") if item.strip()]
                if not legacy_items:
                    return False
                normalized = question_type.validate_config({"accepted_answers": legacy_items})
                return bool(normalized.get("accepted_answers"))
        except (TypeError, ValueError):
            return False
        return False


class AnswerChoice(models.Model):
    """Answer choices for multiple choice and true/false questions"""

    question = models.ForeignKey(
        Question,
        on_delete=models.CASCADE,
        related_name="answer_choices",
        help_text="Question this answer choice belongs to",
    )
    choice_text = models.CharField(
        max_length=500, help_text="The text content of this answer choice"
    )
    is_correct = models.BooleanField(
        default=False, help_text="Whether this is the correct answer"
    )
    order = models.PositiveIntegerField(
        default=0, help_text="Display order of this choice"
    )
    explanation = models.TextField(
        blank=True,
        null=True,
        help_text="Explanation for why this choice is correct/incorrect",
    )
    partial_credit = models.FloatField(
        default=0.0,
        validators=[MinValueValidator(0.0), MaxValueValidator(1.0)],
        help_text="Partial credit (0.0 to 1.0) if this choice is selected (for partial credit questions)",
    )

    # Multi-tenancy (inherited from question)
    school = models.ForeignKey(
        SchoolInformation,
        on_delete=models.CASCADE,
        related_name="answer_choices",
        help_text="School this answer choice belongs to",
    )

    class Meta:
        verbose_name = "Answer Choice"
        verbose_name_plural = "Answer Choices"
        ordering = ["order", "id"]
        indexes = [
            models.Index(fields=["question", "order"]),
            models.Index(fields=["question", "is_correct"]),
        ]
        constraints = [
            models.CheckConstraint(
                check=models.Q(partial_credit__gte=0.0, partial_credit__lte=1.0),
                name="partial_credit_range",
            ),
        ]

    def save(self, *args, **kwargs):
        # Set school from question
        if not self.school and self.question:
            self.school = self.question.school

        # Auto-set order if not provided
        if self.order == 0 and self.question:
            max_order = (
                AnswerChoice.objects.filter(question=self.question).aggregate(
                    max_order=models.Max("order")
                )["max_order"]
                or 0
            )
            self.order = max_order + 1

        super().save(*args, **kwargs)

    def clean(self):
        if not self.choice_text or not self.choice_text.strip():
            raise ValidationError("Answer choice text cannot be empty")

        if self.partial_credit < 0 or self.partial_credit > 1:
            raise ValidationError("Partial credit must be between 0.0 and 1.0")

    def __str__(self):
        correct_indicator = "✓" if self.is_correct else "✗"
        return f"{correct_indicator} {self.choice_text[:30]}..."


class QuizAttempt(models.Model):
    """Track individual student attempts at quizzes with comprehensive tracking"""

    attempt_id = models.CharField(
        max_length=15, unique=True, editable=False, help_text="Unique attempt identifier"
    )
    quiz = models.ForeignKey(
        Quiz,
        on_delete=models.CASCADE,
        related_name="attempts",
        help_text="Quiz being attempted",
    )
    student = models.ForeignKey(
        Student,
        on_delete=models.CASCADE,
        related_name="quiz_attempts",
        help_text="Student making this attempt",
    )

    # Attempt details
    attempt_number = models.PositiveIntegerField(
        default=1, help_text="Attempt number for this student (1st, 2nd, etc.)"
    )
    started_at = models.DateTimeField(
        auto_now_add=True, help_text="When the attempt was started"
    )
    completed_at = models.DateTimeField(
        null=True, blank=True, help_text="When the attempt was completed"
    )
    submitted_at = models.DateTimeField(
        null=True, blank=True, help_text="When the attempt was submitted"
    )

    # Academic context
    academic_year = models.ForeignKey(
        AcademicYear,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="quiz_attempts",
        help_text="Academic year when attempt was made",
    )
    term = models.ForeignKey(
        Term,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="quiz_attempts",
        help_text="Term when attempt was made",
    )

    # Scoring
    score = models.FloatField(
        default=0, validators=[MinValueValidator(0)], help_text="Total score achieved"
    )
    percentage = models.FloatField(
        default=0,
        validators=[MinValueValidator(0), MaxValueValidator(100)],
        help_text="Percentage score (0-100)",
    )
    total_questions = models.PositiveIntegerField(
        default=0, help_text="Total number of questions in the quiz"
    )
    correct_answers = models.PositiveIntegerField(
        default=0, help_text="Number of correct answers"
    )
    wrong_answers = models.PositiveIntegerField(
        default=0, help_text="Number of wrong answers"
    )
    unanswered = models.PositiveIntegerField(
        default=0, help_text="Number of unanswered questions"
    )

    # Status
    is_completed = models.BooleanField(
        default=False, help_text="Whether the attempt is completed"
    )
    is_submitted = models.BooleanField(
        default=False, help_text="Whether the attempt has been submitted"
    )
    time_taken = models.DurationField(
        null=True, blank=True, help_text="Total time taken for the attempt"
    )
    needs_grading = models.BooleanField(
        default=False,
        help_text="Whether one or more responses require manual grading",
    )
    is_graded = models.BooleanField(
        default=False, help_text="Whether all questions have been graded"
    )
    question_order = models.JSONField(default=list, blank=True)
    answer_order = models.JSONField(default=dict, blank=True)
    configuration_snapshot = models.JSONField(default=dict, blank=True)
    section_state = models.JSONField(default=dict, blank=True)

    # Additional data
    ip_address = models.GenericIPAddressField(
        null=True, blank=True, help_text="IP address of the student"
    )
    user_agent = models.TextField(
        blank=True, null=True, help_text="Browser user agent string"
    )
    notes = models.TextField(
        blank=True,
        null=True,
        help_text="Notes or comments about this attempt (for teachers)",
    )

    # Multi-tenancy (inherited from quiz)
    school = models.ForeignKey(
        SchoolInformation,
        on_delete=models.CASCADE,
        related_name="quiz_attempts",
        help_text="School this attempt belongs to",
    )

    class Meta:
        verbose_name = "Quiz Attempt"
        verbose_name_plural = "Quiz Attempts"
        unique_together = [["quiz", "student", "attempt_number"]]
        indexes = [
            models.Index(fields=["quiz", "student"]),
            models.Index(fields=["student", "started_at"]),
            models.Index(fields=["quiz", "is_completed"]),
            models.Index(fields=["school", "started_at"]),
            models.Index(fields=["academic_year", "term"]),
            models.Index(fields=["is_submitted", "needs_grading"]),
        ]
        ordering = ["-started_at"]
        constraints = [
            models.CheckConstraint(
                check=models.Q(score__gte=0), name="attempt_score_non_negative"
            ),
            models.CheckConstraint(
                check=models.Q(percentage__gte=0, percentage__lte=100),
                name="percentage_range",
            ),
        ]

    def save(self, *args, **kwargs):
        # Set school from quiz
        if not self.school_id and self.quiz_id:
            self.school = self.quiz.school

        # Set academic_year and term from quiz if not provided
        if not self.academic_year_id and self.quiz_id:
            self.academic_year = self.quiz.academic_year
        if not self.term_id and self.quiz_id:
            self.term = self.quiz.term

        # Calculate time taken if completed
        if self.completed_at and not self.time_taken:
            self.time_taken = self.completed_at - self.started_at

        # Auto-set attempt number if not provided (only if explicitly 1 or not set)
        # Note: This is a fallback. The view should always set attempt_number correctly.
        if self.attempt_number == 1 and self.quiz_id and self.student_id and self.pk is None:
            from django.db.models import Max
            max_attempt = QuizAttempt.objects.filter(
                quiz_id=self.quiz_id, 
                student_id=self.student_id,
                school_id=self.school_id
            ).aggregate(max_attempt=Max('attempt_number'))['max_attempt']
            self.attempt_number = (max_attempt + 1) if max_attempt else 1

        save_with_unique_id(
            self,
            "attempt_id",
            lambda: generate_unique_id("AT", length=8),
            super().save,
            *args,
            **kwargs,
        )

    def clean(self):
        if self.completed_at and self.started_at:
            if self.completed_at < self.started_at:
                raise ValidationError(
                    "Completed at cannot be before started at"
                )

        if self.submitted_at and self.started_at:
            if self.submitted_at < self.started_at:
                raise ValidationError(
                    "Submitted at cannot be before started at"
                )

    def __str__(self):
        return f"{self.student.full_name} - {self.quiz.title} (Attempt {self.attempt_number})"

    def capture_configuration(self):
        """Persist the quiz and question configuration used by this attempt."""
        if self.configuration_snapshot:
            return
        questions = list(
            self.quiz.questions.filter(school_id=self.school_id)
            .select_related("section", "group")
            .prefetch_related("answer_choices")
            .order_by("order", "pk")
        )
        sections = list(
            self.quiz.sections.filter(school_id=self.school_id)
            .prefetch_related("groups")
            .order_by("order", "pk")
        )
        groups = list(
            self.quiz.question_groups.filter(school_id=self.school_id)
            .order_by("section__order", "order", "pk")
        )
        if sections:
            question_ids = []
            for section in sections:
                section_question_ids = [
                    question.pk for question in questions
                    if question.section_id == section.pk
                ]
                if self.quiz.randomize_questions:
                    secrets.SystemRandom().shuffle(section_question_ids)
                question_ids.extend(section_question_ids)
            unsectioned_ids = [
                question.pk for question in questions if question.section_id is None
            ]
            if self.quiz.randomize_questions:
                secrets.SystemRandom().shuffle(unsectioned_ids)
            question_ids.extend(unsectioned_ids)
        else:
            question_ids = [question.pk for question in questions]
            if self.quiz.randomize_questions:
                secrets.SystemRandom().shuffle(question_ids)

        answer_order = {}
        question_snapshots = {}
        for question in questions:
            config = copy.deepcopy(question.config) if isinstance(question.config, dict) else {}
            choices = list(
                question.answer_choices.filter(school_id=self.school_id)
                .order_by("order", "pk")
            )
            from .question_types import get_question_type

            question_type_handler = get_question_type(question.question_type)
            if (
                question.question_type == "matching"
                and not config.get("pairs")
                and question.correct_answer_text
            ):
                config = question_type_handler.validate_config({
                    "pairs": [
                        {
                            "id": f"legacy-{index}",
                            "left": left.strip(),
                            "right": right.strip(),
                        }
                        for index, pair in enumerate(
                            question.correct_answer_text.split(";")
                        )
                        if "=" in pair
                        for left, right in [pair.split("=", 1)]
                    ]
                })
            elif (
                question.question_type == "ordering"
                and not config.get("items")
                and question.correct_answer_text
            ):
                config = question_type_handler.validate_config({
                    "items": [
                        item.strip()
                        for item in question.correct_answer_text.split(";")
                        if item.strip()
                    ]
                })
            elif (
                question.question_type in ["short_answer", "fill_blank"]
                and not config.get("accepted_answers")
                and not config.get("blanks")
                and question.correct_answer_text
            ):
                config = question_type_handler.validate_config({
                    "accepted_answers": [
                        answer.strip()
                        for answer in question.correct_answer_text.split(";")
                        if answer.strip()
                    ]
                })
            elif (
                question.question_type == "numeric"
                and config.get("value") in (None, "")
                and config.get("raw_value") in (None, "")
                and question.correct_answer_text
            ):
                from .question_types.maths import _split_numeric_and_unit

                num_part, unit_part = _split_numeric_and_unit(question.correct_answer_text)
                config = question_type_handler.validate_config({
                    "raw_value": num_part,
                    "value": num_part,
                    "unit": unit_part,
                })
            elif (
                question.question_type == "math_expression"
                and not config.get("accepted_answers")
                and question.correct_answer_text
            ):
                config = question_type_handler.validate_config({
                    "accepted_answers": [
                        answer.strip()
                        for answer in question.correct_answer_text.split(";")
                        if answer.strip()
                    ]
                })
            elif question.question_type == "true_false" and not config:
                config = {"allow_multiple": False}
            elif question.question_type == "multiple_choice" and (
                "allow_multiple" not in config
            ):
                config = {
                    "allow_multiple": sum(choice.is_correct for choice in choices) > 1
                }
            if config:
                config = question_type_handler.validate_config(config)

            if question.question_type == "ordering" and config.get("items"):
                choice_ids = [
                    f"item:{item_id}" for item_id in config["item_ids"]
                ]
                secrets.SystemRandom().shuffle(choice_ids)
            elif question.question_type == "matching" and config.get("pairs"):
                choice_ids = [
                    f"right:{pair['right_id']}" for pair in config["pairs"]
                ]
                secrets.SystemRandom().shuffle(choice_ids)
            elif question.question_type == "ordering" and question.correct_answer_text:
                choice_ids = [
                    f"item:{index}"
                    for index, item in enumerate(
                        item.strip()
                        for item in question.correct_answer_text.split(";")
                        if item.strip()
                    )
                ]
                secrets.SystemRandom().shuffle(choice_ids)
            else:
                choice_ids = [choice.pk for choice in choices]
            if self.quiz.randomize_answers and question.question_type != "ordering":
                secrets.SystemRandom().shuffle(choice_ids)
            answer_order[str(question.pk)] = choice_ids
            question_snapshots[str(question.pk)] = {
                "question_id": question.pk,
                "order": question.order,
                "section_id": question.section_id,
                "group_id": question.group_id,
                "question_text": question.question_text,
                "question_type": question.question_type,
                "marks": question.marks,
                "negative_marks": question.negative_marks,
                "partial_credit": question.partial_credit,
                "correct_answer_text": question.correct_answer_text or "",
                "config": config,
                "explanation": question.explanation or "",
                "choices": {
                    str(choice.pk): {
                        "text": choice.choice_text,
                        "is_correct": choice.is_correct,
                        "partial_credit": choice.partial_credit,
                        "order": choice.order,
                    }
                    for choice in choices
                },
            }

        self.question_order = question_ids
        self.answer_order = answer_order
        self.configuration_snapshot = {
            "quiz": {
                "title": self.quiz.title,
                "description": self.quiz.description or "",
                "instructions": self.quiz.instructions or "",
                "time_limit": self.quiz.time_limit,
                "total_marks": self.quiz.total_marks,
                "passing_marks": self.quiz.passing_marks,
                "randomize_questions": self.quiz.randomize_questions,
                "randomize_answers": self.quiz.randomize_answers,
                "show_results_immediately": self.quiz.show_results_immediately,
                "show_correct_answers": self.quiz.show_correct_answers,
                "allow_review": self.quiz.allow_review,
            },
            "questions": question_snapshots,
            "sections": [
                {
                    "id": section.pk,
                    "title": section.title,
                    "instructions": section.instructions,
                    "order": section.order,
                    "time_limit_minutes": section.time_limit_minutes,
                    "choose_n": section.choose_n,
                    "groups": [
                        {
                            "id": group.pk,
                            "title": group.title,
                            "stimulus_text": group.stimulus_text,
                            "order": group.order,
                        }
                        for group in section.groups.filter(school_id=self.school_id)
                    ],
                }
                for section in sections
            ],
            "groups": [
                {
                    "id": group.pk,
                    "section_id": group.section_id,
                    "title": group.title,
                    "stimulus_text": group.stimulus_text,
                    "order": group.order,
                }
                for group in groups
            ],
        }
        self.total_questions = len(question_ids)
        self.save(
            update_fields=[
                "question_order",
                "answer_order",
                "configuration_snapshot",
                "total_questions",
            ]
        )

    def calculate_score(self):
        """Calculate and update the score for this attempt"""
        from .question_types import requires_manual_grading

        responses = list(
            self.responses.select_related("question", "selected_choice").prefetch_related(
                "selected_choices"
            )
        )
        total_score = Decimal("0")
        correct_count = 0
        wrong_count = 0
        needs_grading = False

        for response in responses:
            selected_choice_ids = {
                choice.pk for choice in response.selected_choices.all()
            }
            if response.selected_choice_id:
                selected_choice_ids.add(response.selected_choice_id)
            response._selected_choice_ids_for_score = selected_choice_ids
            # Check if response needs manual grading
            snapshot = self.configuration_snapshot.get("questions", {}).get(
                str(response.question_id), {}
            )
            if (
                requires_manual_grading(response.question, snapshot)
                and not response.is_graded
            ):
                needs_grading = True
                continue

            if not response.is_graded:
                response.check_correctness()
                response.save(update_fields=["is_correct", "marks_awarded", "updated_at"])

            # Calculate score based on marks awarded
            awarded_marks = Decimal(str(response.marks_awarded or 0))
            if awarded_marks > 0:
                total_score += awarded_marks
                if response.is_correct:
                    correct_count += 1
                else:
                    wrong_count += 1
            elif awarded_marks < 0:
                total_score += awarded_marks  # Negative marks
                wrong_count += 1
            else:
                wrong_count += 1

        # Scores support hundredths of a mark. Sum as decimals to avoid
        # binary-float artifacts such as 13.100000000000001.
        rounded_score = max(Decimal("0"), total_score).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        self.score = float(rounded_score)
        quiz_snapshot = self.configuration_snapshot.get("quiz", {})
        self.total_questions = len(
            self.configuration_snapshot.get("questions", {})
        ) or self.quiz.get_question_count()
        self.correct_answers = correct_count
        self.wrong_answers = wrong_count
        answered_question_ids = {
            response.question_id
            for response in responses
            if response.selected_choice_id
            or response.text_answer
            or response.answer_data
            or response._selected_choice_ids_for_score
        }
        self.unanswered = max(0, self.total_questions - len(answered_question_ids))
        snapshot_total_marks = self.snapshot_total_marks
        self.percentage = (
            float(
                (rounded_score / Decimal(str(snapshot_total_marks)) * 100).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
            )
            if snapshot_total_marks > 0
            else 0
        )
        self.needs_grading = needs_grading
        self.is_graded = not needs_grading

        self.save(
            update_fields=[
                "score",
                "percentage",
                "total_questions",
                "correct_answers",
                "wrong_answers",
                "unanswered",
                "needs_grading",
                "is_graded",
            ]
        )

        return self.score

    def get_grade(self):
        """Get letter grade based on percentage"""
        if self.percentage >= 90:
            return "A+"
        elif self.percentage >= 80:
            return "A"
        elif self.percentage >= 70:
            return "B"
        elif self.percentage >= 60:
            return "C"
        elif self.percentage >= 50:
            return "D"
        else:
            return "F"

    @property
    def snapshot_total_marks(self):
        """Total marks from configuration snapshot with fallback to live quiz."""
        snapshot = (
            self.configuration_snapshot
            if isinstance(self.configuration_snapshot, dict)
            else {}
        )
        quiz_data = (
            snapshot.get("quiz")
            if isinstance(snapshot.get("quiz"), dict)
            else {}
        )
        val = quiz_data.get("total_marks")
        if val is not None:
            return val
        return self.quiz.total_marks if self.quiz else 0

    @property
    def snapshot_passing_marks(self):
        """Passing marks from configuration snapshot with fallback to live quiz."""
        snapshot = (
            self.configuration_snapshot
            if isinstance(self.configuration_snapshot, dict)
            else {}
        )
        quiz_data = (
            snapshot.get("quiz")
            if isinstance(snapshot.get("quiz"), dict)
            else {}
        )
        val = quiz_data.get("passing_marks")
        if val is not None:
            return val
        return self.quiz.passing_marks if self.quiz else 0

    def is_passed(self):
        """Check if student passed the quiz"""
        return self.score >= self.snapshot_passing_marks

    def get_time_remaining(self):
        """Get remaining time for the quiz"""
        time_limit_minutes = self.configuration_snapshot.get("quiz", {}).get(
            "time_limit", self.quiz.time_limit
        )
        if self.is_completed or time_limit_minutes == 0:
            return timezone.timedelta(0)

        time_limit = timezone.timedelta(minutes=time_limit_minutes)
        elapsed = timezone.now() - self.started_at
        remaining = time_limit - elapsed

        return remaining if remaining > timezone.timedelta(0) else timezone.timedelta(0)

    def get_duration_minutes(self):
        """Get the duration of the attempt in minutes"""
        if not self.time_taken:
            return None
        return round(self.time_taken.total_seconds() / 60, 2)

    def is_time_expired(self):
        """Check if time limit has been exceeded"""
        time_limit = self.configuration_snapshot.get("quiz", {}).get(
            "time_limit", self.quiz.time_limit
        )
        if time_limit == 0:
            return False
        return self.get_time_remaining() <= timezone.timedelta(0)

    def submit(self):
        """Submit the attempt"""
        if not self.is_submitted:
            self.is_submitted = True
            self.submitted_at = timezone.now()
            if not self.is_completed:
                self.is_completed = True
                self.completed_at = timezone.now()
            self.calculate_score()
            self.save()
            schedule_quiz_analytics_refresh(self.quiz_id, self.school_id)

    def get_progress_percentage(self):
        """Get the percentage of questions answered"""
        if self.total_questions == 0:
            return 0
        answered = self.responses.count()
        return round((answered / self.total_questions) * 100, 2)


class QuizResponse(models.Model):
    """Individual responses to quiz questions with comprehensive scoring"""

    response_id = models.CharField(
        max_length=15, unique=True, editable=False, help_text="Unique response identifier"
    )
    attempt = models.ForeignKey(
        QuizAttempt,
        on_delete=models.CASCADE,
        related_name="responses",
        help_text="Quiz attempt this response belongs to",
    )
    question = models.ForeignKey(
        Question,
        on_delete=models.CASCADE,
        related_name="responses",
        help_text="Question being answered",
    )

    # Response data
    selected_choice = models.ForeignKey(
        AnswerChoice,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        help_text="Selected answer choice (for multiple choice/true-false)",
    )
    selected_choices = models.ManyToManyField(
        AnswerChoice,
        blank=True,
        related_name="responses",
        help_text="Multiple selected choices (for questions with multiple correct answers)",
    )
    text_answer = models.TextField(
        blank=True, null=True, help_text="Text answer (for short answer/essay questions)"
    )
    answer_data = models.JSONField(
        default=dict,
        blank=True,
        help_text="Structured answer for any registered question type",
    )
    client_sequence = models.PositiveBigIntegerField(
        default=0,
        help_text="Latest client save sequence accepted for this question in the attempt",
    )
    is_correct = models.BooleanField(
        default=False, help_text="Whether the response is correct"
    )

    # Scoring
    marks_awarded = models.FloatField(
        default=0, help_text="Marks awarded for this response"
    )
    is_graded = models.BooleanField(
        default=False, help_text="Whether this response has been manually graded"
    )
    graded_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="graded_responses",
        help_text="Teacher who graded this response",
    )
    graded_at = models.DateTimeField(
        null=True, blank=True, help_text="When this response was graded"
    )
    grading_notes = models.TextField(
        blank=True,
        null=True,
        help_text="Notes or feedback from the grader",
    )

    # Metadata
    answered_at = models.DateTimeField(
        auto_now_add=True, help_text="When the response was submitted"
    )
    updated_at = models.DateTimeField(
        auto_now=True, help_text="When the response was last updated"
    )
    grading_history = models.JSONField(default=list, blank=True)

    # Multi-tenancy (inherited from attempt)
    school = models.ForeignKey(
        SchoolInformation,
        on_delete=models.CASCADE,
        related_name="quiz_responses",
        help_text="School this response belongs to",
    )

    class Meta:
        verbose_name = "Quiz Response"
        verbose_name_plural = "Quiz Responses"
        unique_together = [["attempt", "question"]]
        indexes = [
            models.Index(fields=["attempt", "question"]),
            models.Index(fields=["question", "is_correct"]),
            models.Index(fields=["is_graded", "is_correct"]),
            models.Index(fields=["school", "answered_at"]),
        ]
        constraints = [
            models.CheckConstraint(
                check=models.Q(marks_awarded__gte=-100),
                name="marks_awarded_reasonable",
            ),
        ]

    def save(self, *args, **kwargs):
        # Set school from attempt
        if not self.school_id and self.attempt_id:
            self.school = self.attempt.school

        # Auto-check correctness and calculate marks unless manually graded.
        if not self.is_graded:
            self.check_correctness()

        save_with_unique_id(
            self,
            "response_id",
            lambda: generate_unique_id("RS", length=8),
            super().save,
            *args,
            **kwargs,
        )

    def __str__(self):
        return f"{self.attempt.student.full_name} - Q{self.question.order}"

    def check_correctness(self):
        """Check if the response is correct and calculate marks"""
        snapshot = self.attempt.configuration_snapshot.get("questions", {}).get(
            str(self.question_id), {}
        )
        question_type = snapshot.get("question_type", self.question.question_type)
        if self.is_graded:
            return
        from .question_types import grade_response

        grade_response(self.question, self, snapshot)

    def grade(self, marks, grader, notes=None):
        """Manually grade this response (for essay questions)"""
        max_marks = self.attempt.configuration_snapshot.get("questions", {}).get(
            str(self.question_id), {}
        ).get("marks", self.question.marks)
        self.marks_awarded = min(max(0, marks), max_marks)
        self.is_correct = self.marks_awarded >= (max_marks * 0.5)
        self.is_graded = True
        self.graded_by = grader
        self.graded_at = timezone.now()
        self.grading_history.append(
            {
                "marks_awarded": self.marks_awarded,
                "graded_by_id": grader.pk,
                "graded_at": self.graded_at.isoformat(),
                "grading_notes": notes or "",
            }
        )
        if notes:
            self.grading_notes = notes
        self.save()


class QuizAnalytics(models.Model):
    """Store comprehensive analytics data for quizzes"""

    quiz = models.OneToOneField(
        Quiz,
        on_delete=models.CASCADE,
        related_name="analytics",
        help_text="Quiz these analytics belong to",
    )

    # Participation metrics
    total_attempts = models.PositiveIntegerField(
        default=0, help_text="Total number of attempts"
    )
    completed_attempts = models.PositiveIntegerField(
        default=0, help_text="Number of completed attempts"
    )
    unique_students = models.PositiveIntegerField(
        default=0, help_text="Number of unique students who attempted"
    )
    average_score = models.FloatField(
        default=0, help_text="Average score across all completed attempts"
    )
    highest_score = models.FloatField(
        default=0, help_text="Highest score achieved"
    )
    lowest_score = models.FloatField(
        default=0, help_text="Lowest score achieved"
    )
    median_score = models.FloatField(
        default=0, help_text="Median score"
    )
    pass_rate = models.FloatField(
        default=0, help_text="Percentage of students who passed"
    )

    # Time metrics
    average_time_taken = models.DurationField(
        null=True, blank=True, help_text="Average time taken to complete"
    )
    fastest_completion = models.DurationField(
        null=True, blank=True, help_text="Fastest completion time"
    )
    slowest_completion = models.DurationField(
        null=True, blank=True, help_text="Slowest completion time"
    )

    # Grade distribution
    grade_distribution = models.JSONField(
        default=dict,
        blank=True,
        help_text="Distribution of grades (A+, A, B, C, D, F)",
    )

    # Question analytics
    question_analytics = models.JSONField(
        default=dict, blank=True, help_text="Detailed analytics per question"
    )

    # Performance trends
    performance_trends = models.JSONField(
        default=list,
        blank=True,
        help_text="Performance trends over time (for charts)",
    )

    # Last updated
    last_calculated = models.DateTimeField(
        auto_now=True, help_text="When analytics were last calculated"
    )

    # Multi-tenancy (inherited from quiz)
    school = models.ForeignKey(
        SchoolInformation,
        on_delete=models.CASCADE,
        related_name="quiz_analytics",
        help_text="School these analytics belong to",
    )

    class Meta:
        verbose_name = "Quiz Analytics"
        verbose_name_plural = "Quiz Analytics"
        indexes = [
            models.Index(fields=["quiz"]),
            models.Index(fields=["school", "last_calculated"]),
        ]

    def save(self, *args, **kwargs):
        # Set school from quiz
        if not self.school_id and self.quiz_id:
            self.school = self.quiz.school

        super().save(*args, **kwargs)

    def __str__(self):
        return f"Analytics for {self.quiz.title}"

    def calculate_analytics(self):
        """Calculate and update comprehensive analytics data"""
        attempts = self.quiz.attempts.all()
        completed_attempts = attempts.filter(is_completed=True)

        self.total_attempts = attempts.count()
        self.completed_attempts = completed_attempts.count()
        self.unique_students = attempts.values("student").distinct().count()

        # Reset analytics if no completed attempts
        if self.completed_attempts == 0:
            self.average_score = 0
            self.highest_score = 0
            self.lowest_score = 0
            self.median_score = 0
            self.pass_rate = 0
            self.average_time_taken = None
            self.fastest_completion = None
            self.slowest_completion = None
            self.grade_distribution = {}
            self.question_analytics = {}
            self.performance_trends = []
            self.save()
            return

        # Calculate scores
        completed_list = list(completed_attempts)
        scores = [a.score for a in completed_list]
        if scores:
            scores_sorted = sorted(scores)
            self.average_score = round(sum(scores) / len(scores), 2)
            self.highest_score = max(scores)
            self.lowest_score = min(scores)
            # Calculate median
            n = len(scores_sorted)
            if n % 2 == 0:
                self.median_score = round(
                    (scores_sorted[n // 2 - 1] + scores_sorted[n // 2]) / 2, 2
                )
            else:
                self.median_score = round(scores_sorted[n // 2], 2)

            # Calculate pass rate using snapshot passing marks
            passing_count = sum(
                1 for attempt in completed_list if attempt.score >= attempt.snapshot_passing_marks
            )
            self.pass_rate = round((passing_count / len(scores)) * 100, 2)

        # Calculate time metrics
        time_taken_list = [a.time_taken for a in completed_list if a.time_taken]
        if time_taken_list:
            total_seconds = sum(td.total_seconds() for td in time_taken_list)
            avg_seconds = total_seconds / len(time_taken_list)
            self.average_time_taken = timezone.timedelta(seconds=avg_seconds)
            self.fastest_completion = min(time_taken_list)
            self.slowest_completion = max(time_taken_list)

        # Calculate grade distribution
        grade_counts = {"A+": 0, "A": 0, "B": 0, "C": 0, "D": 0, "F": 0}
        for attempt in completed_list:
            grade = attempt.get_grade()
            if grade in grade_counts:
                grade_counts[grade] += 1
        self.grade_distribution = grade_counts

        # Calculate question-wise analytics
        question_stats = {}
        for question in self.quiz.questions.all():
            responses = QuizResponse.objects.filter(
                question=question, attempt__is_completed=True
            )
            total_responses = responses.count()

            if total_responses > 0:
                correct_responses = responses.filter(is_correct=True).count()
                accuracy = round((correct_responses / total_responses) * 100, 2)
                avg_marks = round(
                    responses.aggregate(avg=Avg("marks_awarded"))["avg"] or 0, 2
                )

                # Determine difficulty level based on accuracy
                if accuracy > 80:
                    difficulty = "easy"
                elif accuracy > 50:
                    difficulty = "medium"
                else:
                    difficulty = "hard"

                question_stats[str(question.id)] = {
                    "total_responses": total_responses,
                    "correct_responses": correct_responses,
                    "accuracy": accuracy,
                    "average_marks": avg_marks,
                    "difficulty_level": difficulty,
                    "question_type": question.question_type,
                    "question_order": question.order,
                }
            else:
                question_stats[str(question.id)] = {
                    "total_responses": 0,
                    "correct_responses": 0,
                    "accuracy": 0,
                    "average_marks": 0,
                    "difficulty_level": "unknown",
                    "question_type": question.question_type,
                    "question_order": question.order,
                }

        self.question_analytics = question_stats

        # Calculate performance trends (by date)
        trends = []
        attempts_by_date = (
            completed_attempts.extra(select={"date": "DATE(started_at)"})
            .values("date")
            .annotate(
                count=Count("id"),
                avg_score=Avg("score"),
                avg_percentage=Avg("percentage"),
            )
            .order_by("date")
        )
        for trend in attempts_by_date:
            trends.append(
                {
                    "date": (
                        trend["date"].isoformat()
                        if hasattr(trend["date"], "isoformat")
                        else str(trend["date"])
                        if trend["date"]
                        else None
                    ),
                    "attempts": trend["count"],
                    "average_score": round(trend["avg_score"] or 0, 2),
                    "average_percentage": round(trend["avg_percentage"] or 0, 2),
                }
            )
        self.performance_trends = trends

        self.save()

    def get_question_difficulty_summary(self):
        """Get summary of question difficulties"""
        easy = sum(
            1
            for q in self.question_analytics.values()
            if q.get("difficulty_level") == "easy"
        )
        medium = sum(
            1
            for q in self.question_analytics.values()
            if q.get("difficulty_level") == "medium"
        )
        hard = sum(
            1
            for q in self.question_analytics.values()
            if q.get("difficulty_level") == "hard"
        )
        return {"easy": easy, "medium": medium, "hard": hard}

    def refresh_if_stale(self, max_age_seconds=300):
        """Recompute analytics if last_calculated is older than max_age_seconds or missing."""
        if isinstance(self, Quiz):
            analytics, _ = QuizAnalytics.objects.get_or_create(
                quiz=self, defaults={"school": self.school}
            )
            return analytics.refresh_if_stale(max_age_seconds=max_age_seconds)
        now = timezone.now()
        if (
            not self.last_calculated
            or not self.pk
            or (now - self.last_calculated).total_seconds() > max_age_seconds
        ):
            self.calculate_analytics()
            return True
        return False

    @classmethod
    def refresh_for_quiz(cls, quiz, max_age_seconds=300):
        """Refresh analytics for quiz if stale."""
        analytics, _ = cls.objects.get_or_create(
            quiz=quiz, defaults={"school": quiz.school}
        )
        return analytics.refresh_if_stale(max_age_seconds=max_age_seconds)


def schedule_quiz_analytics_refresh(quiz_or_id, school_id=None):
    """
    Trigger at most one analytics refresh per quiz per minute from submit, grading
    and regrade flows via transaction.on_commit and a cache lock (cache.add with a 60 s timeout).
    """
    quiz_id = quiz_or_id.pk if hasattr(quiz_or_id, "pk") else quiz_or_id
    lock_key = f"quiz_analytics_refresh_lock_{quiz_id}"

    def _refresh():
        if cache.add(lock_key, "1", timeout=60):
            try:
                analytics, _ = QuizAnalytics.objects.get_or_create(
                    quiz_id=quiz_id,
                    defaults={"school_id": school_id} if school_id else {},
                )
                analytics.calculate_analytics()
            except Exception:
                pass

    transaction.on_commit(_refresh)


# Add field to Question model for correct answer text (for short answer and fill in blank questions)
# This should be added to the Question model above, but shown here for clarity
"""
Add this field to the Question model:
correct_answer_text = models.TextField(blank=True, null=True, help_text="Correct answer for short answer/fill in blank questions")
"""


# Receiver disconnected: analytics recomputes are now decoupled from attempt saves.
def update_quiz_analytics(sender, instance, created, **kwargs):
    """Legacy signal handler - analytics recompute is decoupled from attempt save."""
    pass


# Signal to update quiz total marks when questions are added/modified
@receiver(post_save, sender=Question)
def update_quiz_total_marks(sender, instance, **kwargs):
    """Update quiz total marks when questions are modified"""
    instance.quiz.calculate_total_marks()


@receiver(post_delete, sender=Question)
def update_quiz_total_marks_on_delete(sender, instance, **kwargs):
    """Update quiz total marks when questions are deleted"""
    instance.quiz.calculate_total_marks()


@receiver(pre_delete, sender=Question)
def protect_questions_used_by_attempts(sender, instance, **kwargs):
    if instance.quiz.attempts.exists():
        raise ProtectedError(
            "Questions in a quiz with attempts cannot be deleted.",
            [instance],
        )


@receiver(pre_delete, sender=AnswerChoice)
def protect_choices_used_by_attempts(sender, instance, **kwargs):
    if instance.question.quiz.attempts.exists() or QuizResponse.objects.filter(
        Q(selected_choice=instance) | Q(selected_choices=instance)
    ).exists():
        raise ProtectedError(
            "Answer choices in quizzes with attempts cannot be deleted.",
            [instance],
        )
