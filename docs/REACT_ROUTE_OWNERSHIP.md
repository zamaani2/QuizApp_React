# React Route Ownership

The React/Vite frontend owns all application page presentation. Django remains
the authentication, session, API, and data backend.

## Local development and production

| Environment | User-facing app | Backend |
|---|---|---|
| Vite development | `http://localhost:5173/app/student/` (and other `/app/*` React routes) | Django at `http://127.0.0.1:8000`, reached through the Vite proxy |
| Production | `/app/*` and `/auth-app/*` | Django serves the React mount shells/static bundles and the API |

The Vite origin is the development UI URL. The Vite proxy sends `/api/*`,
authentication, session, and other configured backend requests to Django.
Port `8000` is not the normal browser-facing app URL during Vite development.

## React-owned routes

| React route | Owner | Django data/auth surface |
|---|---|---|
| `/auth-app/*` | React authentication and account-recovery UI | `/api/v1/me/`, `/login/`, `/superadmin/login/`, `/logout/`, `/password-reset/*` |
| `/app/superadmin/*` | React superadmin workspace | `/api/v1/superadmin/*`, `/api/v1/users/` |
| `/app/admin/*` | React school-administration workspace | `/api/v1/dashboard/admin/`, `/api/v1/students/`, `/api/v1/teachers/`, `/api/v1/users/`, `/api/v1/classes/`, `/api/v1/subjects/`, `/api/v1/academic-years/`, `/api/v1/terms/`, `/api/v1/school-structure/*`, `/api/v1/enrollments/`, `/api/v1/teacher-assignments/` |
| `/app/teacher/*` | React teacher workspace | `/api/v1/dashboard/teacher/`, `/api/v1/teacher/*` (including quiz, section, stimulus-group, question assignment, and grading writes) |
| `/app/student/*` | React student workspace | `/api/v1/dashboard/student/`, `/api/v1/student/*` (including section-aware quiz taking and section submission) |

## Legacy Django URLs

Retired page GET routes redirect to a React route; a `?classic=1` query does
not restore Django presentation. Authentication pages redirect to the React
auth shell, logout is POST-only, and API, utility, and download endpoints keep
their backend responses. Legacy student, teacher, user, quiz, question, assignment, and grading
mutation handlers return `410 Gone` with a pointer to the corresponding
`/api/v1/` endpoint. React feature screens use the versioned JSON APIs for
directory writes, assessment writes, imports, exports, and bulk actions.
Password-reset links open the React auth shell, while Django validates the
email request and one-time reset token and sends email.

The only Django templates retained are `react_app.html` and
`auth_core_app.html`. They are mount shells, not feature UIs. See
[LEGACY_DJANGO_TEMPLATE_CATALOG.md](./LEGACY_DJANGO_TEMPLATE_CATALOG.md) for
the template inventory and retirement policy.

### Teacher assessment routes

The teacher workspace uses `/app/teacher/quizzes` for the quiz list and quiz
overview/settings, `/app/teacher/questions` for question selection and authoring,
and `/app/teacher/assignments` for class assignments. Legacy quiz, question and
assignment URLs redirect to these React routes. Quiz-specific assignment
redirects preserve the quiz as `?quiz=<id>`. Old question editor and import URLs
redirect to `/app/teacher/questions/<quizId>/...`; the React route definitions
omit `/app` because the router uses `/app` as its basename.

Publishing a quiz with sections requires every section to contain at least one
question and every quiz question to belong to a section. The teacher workspace
reports `SECTION_EMPTY` or `QUESTION_UNSECTIONED` with a human-readable reason
when these conditions are not met. A quiz with recorded attempts cannot be
deleted; teachers can archive it instead.

On mobile, Home, Quizzes, Grading, and Results remain in the bottom navigation;
Questions and Assignments are available from the accessible More sheet.

### Student workspace and accessibility standards

The student workspace (`/app/student/*`) routes include:
- `/app/student/dashboard` - Single "Up next" prioritized focus card, schedule, and recent results
- `/app/student/quizzes` - Available, upcoming, and past quizzes with search and filter tabs
- `/app/student/quizzes/:id` - Pre-exam details, rules, section breakdowns, and start verification
- `/app/student/take/:attemptId` - Focus examination mode, offline queue sync, timed sections, collapsible stimulus passages, flag for review, and question navigator
- `/app/student/attempts` - Comprehensive assessment attempt history, filter tabs, and mini score trends
- `/app/student/attempts/:id/result` - Detailed score breakdown, provisional status handling, and question review
- `/app/student/profile` - Student academic record, enrollments, and performance statistics

Accessibility and readability requirements implemented:
1. **Type Scale**: Standard body text is 16px (`1rem`), secondary text is 14px (`0.875rem`), with a strict 12px (`0.75rem`) minimum floor across all badges, stat labels, and tab controls.
2. **Touch Targets**: All interactive elements (buttons, bottom tabs, navigator pills, header icon buttons, and toggles) maintain a minimum 44px x 44px touch and focus target.
3. **Color & Non-Color Semantics**: Shared surfaces, text, status colors, and light/dark values are defined in `frontend/src/styles/tokens.css`; the four accent palettes and their light/dark variants are defined in `frontend/src/styles/semantic-tokens.css`. Student muted text uses the shared muted-text alias. Some legacy feature selectors retain fixed colors, so those accents and status colors do not all follow the active accent or dark mode yet. Status is also communicated with visible labels and quiz-navigation state indicators, rather than color alone.
4. **Motion & Navigation**: `prefers-reduced-motion` suppresses all transitions and animations. Skip links (`#student-main-content` and `#quiz-question-container`) provide rapid keyboard traversal. Exactly one `h1` landmark heading per page.
5. **Live Regions**: Screen readers receive polite status announcements for autosave network sync (`role="status" aria-live="polite" aria-atomic="true"`) and milestone timer updates (10, 5, and 1 minute intervals). Full exam flows can be completed entirely using keyboard navigation.
