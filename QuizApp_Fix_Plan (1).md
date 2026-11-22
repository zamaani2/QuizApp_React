# QuizApp_React — Fix Plan (status-annotated)

**Repo:** `zamaani2/QuizApp_React` (Django 5.0 backend + React/Vite frontend)
**Status verified:** 2026-11-21 against commit `16501ad` on `main`
**Method:** code review through the GitHub connector. Nothing was executed: no tests, no Docker, no browser. CI results were not checked.

This file replaces the earlier status labels, several of which were out of date (for example P1-20 and P1-22 were marked "Not implemented" but are in the code, and the legacy dead code is already removed).

**Legend:** ✅ Implemented (verified in code) · 🟡 Partial · ⬜ Not implemented · 🆕 New problem found while verifying

**Totals (original 37 items):** 24 ✅ · 4 🟡 · 9 ⬜ · plus 4 🆕 items.
The companion `QuizApp_Concurrency_Scaling_Plan.md` is untouched: 0 of 22 items are implemented.

## How to use this file

1. Work through **Remaining work** in rank order (Rank 1 first). IDs are stable, so commits and issues can refer to them.
2. Each remaining item has a **Prompt** for Claude Code / Codex / Cursor. Every prompt starts by telling the agent to re-read the code and confirm the problem still exists.
3. Implemented items keep a one-line evidence note. Their original prompts are in this file's git history (commit before this one).
4. After each change run `python manage.py test` and `cd frontend && npm run lint && npm run typecheck && npm test`.

### Shared preamble (prepend to every prompt)

```text
Repo: zamaani2/QuizApp_React — Django 5.0 backend (quiz_app/, quiz_system/) and React 18 + Vite + TypeScript frontend (frontend/).
Rules: first read the files named below and confirm the problem exists as described; if it doesn't, stop and tell me why.
Make the smallest change that fixes it. Add or update tests (backend: quiz_app/tests.py or a new test module; frontend: vitest).
Do not change unrelated behaviour. At the end, list the files changed and the commands you ran.
```

---

# Status of all items

| ID | Title | Status | Evidence / what remains |
|----|-------|--------|-------------------------|
| P0-6 | First passwords for students | ✅ | `user_temporary_passwords_api_view`, `must_change_password` (migration 0016), truthful bulk-reset counts. See N-3 for the batch cap. |
| P0-7 | Environment/config traps | 🟡 | LocMem cache fallback and `media_data` volume done. Open: `.env.example` Redis host, `vercel.json`, tracked bundle. |
| P0-2 | Expired attempts never finalised | 🟡 | Code done (`attempt_finalisation.py`, command, lazy hooks in teacher views). The `finaliser` compose service likely fails: see N-1. |
| P0-1 | Result page shows 0 pts | ✅ | `marks_awarded` used in `student_quiz_result_api_view`. |
| P0-3 | Legacy POST bypasses exam rules | ✅ | Legacy start/save/submit return 410; dead code removed. |
| P0-5 | Login throttle locks out a lab | ⬜ | Still 30 failed logins per IP per 15 min (`rate_limiting.py`). |
| P0-4 | `urlencode` import | ✅ | Imported in `quiz_app/urls.py`. |
| P0-8 | Started quiz shows "Completed" | ✅ | `in_prog` checked first; attempts counted from submitted only. |
| P1-1 | Pass-mark rounding | ✅ | `utils/grading.passing_marks_for`, `recompute_passing_marks` command. JS preview in `QuizSettings.tsx` not checked. |
| P1-2 | Analytics on every attempt save | ⬜ | Signal `update_quiz_analytics` unchanged; `submit()` still saves twice. |
| P1-13 | Request timeout, queue dead-ends | ✅ | 20 s default timeout, TIMEOUT retry, auth-required and terminal states. Side effect: see N-2. |
| P1-3 | ID collisions | ✅ | `save_with_unique_id` (5 retries in a savepoint, `secrets`); count-based `quiz_id` removed. |
| P1-4 | Fill-blank editor eats spaces | ✅ | Fixed; test types "New York \| NYC" with `userEvent`. |
| P1-6 | Grading screen wipes marks | ✅ | Dirty tracking, "Save all", unload guard, next ungraded. Minor leftover: N-4. |
| P1-5 | Fractional marks | ✅ | `_validate_marks`; editor `min=1 step=1`. |
| P1-8 | Live vs snapshot totals | ✅ | `snapshot_total_marks/passing_marks` used in teacher, student and export code. |
| P1-10 | Student import robustness | ✅ | `normalize_date_value`, dry run, offset/limit batches. Batch timing: see N-2. |
| P1-7 | Results/grading lists truncated | ✅ | `_parse_pagination` in both views, real `count`. |
| P1-21 | Session-expiry handling | ✅ | `setOnUnauthorized` in `client.ts`. `RoleGuard` wiring not verified. |
| P1-9 | Regrade / review auto-graded | ✅ | `regrade_question`, regrade endpoint, `include_auto` grading. |
| P1-11 | Publish bypass / validity | ✅ | `save_quiz` no longer touches status; `update_quiz_status` checks `question.is_valid()`. |
| P1-12 | Raw error text to students | ✅ | `_student_server_error_response`. |
| P1-17 | CI mirrors production | ✅ | Postgres 16, Redis 7, `DEBUG=False`, `check --deploy`, migrations check, frontend lint/typecheck/test/build, Docker build. |
| P1-14 | Hardening (NaN, quiz password) | ⬜ | `_float` accepts `nan`; quiz password plaintext and unthrottled. |
| P1-18 | Deployment hardening | ✅ | `SECURE_*` env settings, non-root image, scoped `get_current_term`, placeholder email for shared parent emails. |
| P1-15 | Results options, edit warnings | 🟡 | Live-quiz warning in the question editor (tested). Results-option wording and date-time display not checked. |
| P1-22 | Current year/term two code paths | ✅ | `services/current_period.set_school_current_period`, `check_current_period` command. |
| P1-20 | School settings footguns | ✅ | Year/term only when supplied; `is_active` superadmin-only; 2 MB image check. |
| P1-19 | Year rollover / promotion | ✅ | `enrollments_promote_api_view`. UI not checked. |
| P1-16 | Export per-section columns | ⬜ | Snapshot totals done; no section columns; "pending" is essay-only. |
| P2-1 | Admin setup checklist | ⬜ | No setup-status endpoint. |
| P2-2 | Student UX bundle | 🟡 | Question counts annotated. Flag-for-review, nav, ordering confirm not done. |
| P2-3 | Teacher assignment reassignment | ✅ | `CONFIRM_REASSIGN` flow. |
| P2-4 | Superadmin edit semantics | ⬜ | Admin update still sets `is_active` False when the key is absent. |
| P2-5 | Enrollment/assignment pagination | ⬜ | Still `count: len(data)`. |
| P2-6 | Regression test pack | ⬜ | No `REGRESSION_MATRIX.md`. |
| P2-7 | Repo hygiene | ⬜ | No root README, `vercel.json`, `.vite`, `.vscode`, stale plan `.md` and tracked bundle remain. |
| N-1 | 🆕 Finaliser container lacks `ALLOWED_HOSTS` | 🆕 | See Rank 1. |
| N-2 | 🆕 20 s timeout cuts off long admin calls | 🆕 | See Rank 4. |
| N-3 | 🆕 Temporary passwords: 500 per request | 🆕 | See Rank 5. |
| N-4 | 🆕 Grading checkbox discards unsaved marks | 🆕 | See Rank 10. |

---

# Remaining work (highest priority first)

## Rank 1 · N-1 — Finaliser container probably fails to start [🆕, Critical]

**Where:** `docker-compose.yml` (`finaliser` service), `quiz_system/settings.py`, `.dockerignore`.
**Problem:** the `finaliser` service passes only `DEBUG`, `SECRET_KEY`, `DB_*` and `REDIS_URL`. With `DEBUG` False, settings raise `ImproperlyConfigured` when `ALLOWED_HOSTS` is empty. `.env` is excluded by `.dockerignore` and compose doesn't forward it. CI sets `ALLOWED_HOSTS`, so it can't catch this. Until fixed, only the lazy finalising in teacher views runs. **Check first:** `docker compose logs finaliser`.

**Prompt:**
```text
[preamble]
Read docker-compose.yml (services web and finaliser), quiz_system/settings.py (ALLOWED_HOSTS and the ImproperlyConfigured
checks), .dockerignore, entrypoint.sh and quiz_app/management/commands/finalise_expired_attempts.py.
Problem: the finaliser service passes only DEBUG, SECRET_KEY, DB_* and REDIS_URL, so with DEBUG False settings raise
ImproperlyConfigured (no ALLOWED_HOSTS) and the finalise loop never runs.
Task: (1) define a YAML anchor (x-app-env) with the shared environment (DEBUG, SECRET_KEY, ALLOWED_HOSTS,
CSRF_TRUSTED_ORIGINS, DB_*, REDIS_URL, EMAIL_*, TRUSTED_PROXY_HEADER, SITE_URL, SESSION/CSRF cookie flags) and use it in
both web and finaliser; (2) make the finaliser loop print one summary line per run and write a heartbeat timestamp to the
cache or a file, with a compose healthcheck that fails if the heartbeat is older than 3 minutes; (3) document
`docker compose logs finaliser` and `docker compose exec finaliser python manage.py finalise_expired_attempts --dry-run`
in docs/LOCAL_DOCKER_SETUP.md; (4) add a test that runs call_command("finalise_expired_attempts") with DEBUG False and
only the variables the finaliser receives.
Verify with docker compose up -d: the finaliser logs a summary every minute and reports healthy.
```

## Rank 2 · P0-5 — Login throttle can lock out a whole lab [⬜, Critical]

**Where:** `quiz_app/rate_limiting.py` (limits `login: ip (30, 15 min)`), `quiz_app/views/auth.py`.
**Problem:** behind a school NAT or a Docker/LAN gateway every student shares one source IP, so 30 typos across the class lock everyone out at exam start.

**Prompt:**
```text
[preamble]
Read quiz_app/rate_limiting.py and quiz_app/views/auth.py (and superadmin_auth.py). Confirm failed logins are limited per IP
only (30 per 15 minutes) and that REMOTE_ADDR may be identical for every student behind NAT/Docker.
Change to: (a) a per-(username, IP) limit of 8 failures / 15 min, (b) a per-IP limit of 300 / 15 min, both read from
settings via env vars (AUTH_LOGIN_USER_LIMIT, AUTH_LOGIN_IP_LIMIT, AUTH_WINDOW_SECONDS). A successful login clears the
(username, IP) counter. Keep password-reset and password-change limits working.
Tests: the 9th bad attempt for one username is blocked while another username from the same IP can still log in;
the 301st failure from one IP is blocked; limits are configurable.
```

## Rank 3 · P0-7 — Environment and config leftovers [🟡, Critical]

**Done:** LocMem cache fallback when `DEBUG` is on and `REDIS_URL` is empty; `media_data` volume.
**Open:**
- `.env.example` still sets `DEBUG=True` with `REDIS_URL=redis://redis:6379/1`. Outside Docker the host `redis` doesn't resolve, so throttle calls fail.
- `vercel.json` still exists, with no `REDIS_URL`, migrations or frontend build.
- `quiz_app/static/react/` is still tracked in git (Docker overwrites it).
- Verify that uploaded media (logos, profile pictures, question images) is actually served in production.

**Prompt:**
```text
[preamble]
Read .env.example, quiz_system/settings.py (CACHES, MEDIA_*), quiz_system/urls.py, docker-compose.yml, vercel.json and
.gitignore.
Task: (1) .env.example: set REDIS_URL empty by default (comment: Docker Compose supplies redis://redis:6379/1) so local
DEBUG runs use the LocMem fallback; (2) delete vercel.json (Vercel is not a supported deployment; say so in the docs);
(3) add quiz_app/static/react/ to .gitignore and remove it from git (git rm -r --cached), confirming the Dockerfile still
copies the built assets from the frontend-builder stage and the CI docker job passes; (4) check whether /media/ is
served when DEBUG is False; if not, add a documented option (MEDIA_SERVE_FROM_DJANGO=true serving MEDIA_ROOT through a
guarded route, or a reverse-proxy recipe) and a test that an uploaded school logo URL returns 200 in that mode.
Do not change production defaults silently; list every behaviour change.
```

## Rank 4 · N-2 — The 20 s client timeout cuts off long admin calls [🆕, High]

**Where:** `frontend/src/api/client.ts` (default 20 s), `frontend/src/api/admin.ts` (`bulkImportStudents`, `bulkImportTeachers`), exports via `downloadAuthenticatedFile`.
**Problem:** P1-13 added a 20 s default timeout. A student import batch of 50 rows has been measured at about 31 s (password hashing per student), so the browser aborts while the server keeps working. A retry then reports "already exists". On a 1 vCPU server it is slower still.

**Prompt:**
```text
[preamble]
Read frontend/src/api/client.ts (DEFAULT_TIMEOUT_MS), frontend/src/api/admin.ts (bulkImportStudents, bulkImportTeachers,
previewStudentImport, generateTemporaryPasswords), frontend/src/api/teacher.ts (export/download calls) and
frontend/src/features/admin/StudentImportDialog.tsx (batch size, retry behaviour).
Problem: the 20 s default timeout aborts slow but valid requests (student import batches, temporary-password
generation, exports) while the server completes them.
Task: (1) add per-call timeouts: imports 120_000 ms, temporary passwords 120_000 ms (route it through apiClient or
downloadAuthenticatedFile so it also gets the 401 handler), exports 120_000 ms; (2) reduce the import batch size to 20
rows (a named constant) and show per-batch progress; (3) on TIMEOUT during an import batch do not auto-retry: ask the
server which admission numbers from that batch already exist (or re-run a dry run) and resume from the first missing
row; (4) keep the 20 s default for ordinary calls.
Tests (vitest, fake timers): an import call passes a 120 s timeout; a TIMEOUT mid-batch does not duplicate rows and
resumes correctly.
```

## Rank 5 · N-3 — Temporary-password batches are too large [🆕, High]

**Where:** `user_temporary_passwords_api_view` in `quiz_app/directory_api_views.py` (up to 500 users per request), `frontend/src/features/admin/UserList.tsx`.
**Problem:** each `set_password` costs roughly 0.2–0.4 s of CPU, so a 500-user request can exceed gunicorn's 120 s timeout. The transaction rolls back and the admin gets no CSV.

**Prompt:**
```text
[preamble]
Read user_temporary_passwords_api_view in quiz_app/directory_api_views.py, generateTemporaryPasswords in
frontend/src/api/admin.ts and the bulk action in frontend/src/features/admin/UserList.tsx.
Problem: up to 500 users are hashed in one request; at 0.2-0.4 s each this can pass the 120 s gunicorn timeout.
Task: (1) lower the server cap to 100 users per request (setting TEMP_PASSWORD_MAX_BATCH, default 100); (2) in the UI
split selections into batches of 50, call them sequentially, merge the returned CSV rows into one downloaded file and
show progress ("Generated 100 of 400"); (3) if a batch fails, stop, keep the CSV rows already generated, and tell the
admin which users still need passwords (passwords for finished batches have already changed).
Tests: a 120-user request returns 400 with the limit message; the UI merges three batches into one CSV; a failed second
batch downloads the first batch's rows and lists the rest.
```

## Rank 6 · P1-2 — Analytics recomputed on every attempt save [⬜, High]

**Where:** `update_quiz_analytics` post_save receiver and `QuizAnalytics.calculate_analytics` in `quiz_app/models.py`; `QuizAttempt.submit/calculate_score`; `regrade_question` in `services/assessment_management.py`.
**Problem:** every save of a completed attempt recomputes analytics (queries per question plus a loop over all attempts), twice per submit, inside the submit transaction and updating one row per quiz. Submits for one quiz queue behind each other. Grading a response and regrading a question (one recompute per attempt inside one request) hit the same path.

**Prompt:**
```text
[preamble]
Read the post_save receiver update_quiz_analytics for QuizAttempt and QuizAnalytics.calculate_analytics in
quiz_app/models.py, QuizAttempt.submit/calculate_score, regrade_question and grade flows in
quiz_app/services/assessment_management.py, and every reader of QuizAnalytics (grep).
Task: remove the signal-driven recompute. Add QuizAnalytics.refresh_if_stale(max_age_seconds=300) used by the code that
displays analytics; trigger at most one refresh per quiz per minute from submit, grading and regrade flows via
transaction.on_commit and a cache lock (cache.add with a 60 s timeout). Keep displayed numbers identical, and make
calculate_analytics use snapshot passing marks (attempt.snapshot_passing_marks) for the pass rate.
Measure: queries and wall time of one submit and of regrading a question across 100 attempts, before and after
(CaptureQueriesContext) and report the numbers.
Tests: a submit issues no QuizAnalytics queries; 20 submits cause at most one refresh; regrade of 100 attempts triggers one
refresh; the analytics page still shows correct numbers.
```

## Rank 7 · P1-14 — Hardening: NaN marks, quiz-password guessing [⬜, Medium]

**Where:** `_float` in `services/assessment_management.py` (accepts `nan` and `inf`), `student_quiz_start_api_view` (no limit on wrong quiz passwords), `Quiz.verify_password` (plaintext `==`).

**Prompt:**
```text
[preamble]
Read _float/_apply_grade/save_question in quiz_app/services/assessment_management.py,
student_quiz_start_api_view in quiz_app/api_views.py and Quiz.verify_password / quiz_password in quiz_app/models.py.
Task: (1) reject non-finite numbers (math.isfinite) in _float for marks_awarded and negative_marks with a ValidationError;
(2) rate-limit wrong quiz-password attempts per (student, quiz) using quiz_app/rate_limiting.py (5 wrong per 10 minutes
-> 429 with a clear message); (3) store quiz passwords hashed (make_password) while letting the teacher set/replace them:
the API returns only "password_set": true, never the stored value; verify with check_password; keep verify_password
backward compatible with existing plaintext values until the quiz is saved again.
Update QuizSettings.tsx so it no longer expects the stored password back (show "Password set" with a Change button).
Tests for each point.
```

## Rank 8 · P1-15 — Results options and date display [🟡, Medium]

**Done:** live-quiz warning in `QuestionEditor.tsx` ("N students have attempted this quiz. Changes affect new attempts only."). **Verify before changing:** whether `QuizSettings.tsx` shows the same warning, whether "Hide until I release them" still saves `allow_review=true` with `show_correct_answers=false` (students would see their answers but never the keys after release), and whether `StudentQuizDetail.tsx` shows time as well as date for "Available until".

**Prompt:**
```text
[preamble]
Read frontend/src/features/teacher/QuizSettings.tsx (results options and payload), QuizDetail.tsx and
frontend/src/features/student/StudentQuizDetail.tsx. First report which of these already hold: the live-quiz warning in
settings; a way to choose what is shown after release; date AND time for available_from/available_until.
Then implement the missing ones: (1) for "Hide until I release them" add a second control "When released, show: score
only / score and answers / score, answers and correct answers" mapped to show_correct_answers and allow_review, with
matching copy; (2) the warning banner in settings when status is published and attempts exist; (3) toLocaleString for
available dates on the student detail page.
Tests: payload mapping for each choice; banner visibility; date-time rendering.
```

## Rank 9 · P1-16 — Export lacks per-section columns [⬜, Medium]

**Where:** `quiz_app/results_export_api.py`. Snapshot totals are done. Open: no section score columns, and "Pending grading" is decided by `question_type == "essay"` only.

**Prompt:**
```text
[preamble]
Read quiz_app/results_export_api.py and the section score helper in quiz_app/api_views.py (grep section scores).
Task: add one score column per section (title and max marks) when the quiz has sections, using the attempt snapshot;
decide "Pending grading" with get_manual_grading_responses instead of question_type == "essay" (annotate_pending_essays and
select_result_attempts must use the same rule); keep formula-injection neutralisation.
Tests: a sectioned quiz export has the extra columns with correct values; a short answer with no answer key shows
"Pending grading".
```

## Rank 10 · N-4 — "Show auto-graded answers" discards unsaved marks [🆕, Low]

**Where:** `frontend/src/features/teacher/GradingAttempt.tsx`. Toggling the checkbox calls `load()`, which resets `scores` and `notes` and drops unsaved edits without the unsaved-changes guard.

**Prompt:**
```text
[preamble]
Read frontend/src/features/teacher/GradingAttempt.tsx (load, includeAutoResponses, isRowDirty).
Problem: toggling "Show auto-graded answers" re-fetches the attempt and replaces scores/notes, discarding unsaved edits.
Task: when there are unsaved changes, ask for confirmation before toggling (same message as the navigation guard); when
loading after a toggle, merge: keep existing score/note values for rows that are dirty and only initialise rows that
are newly added.
Tests: typing marks then toggling keeps the typed value (or asks first); a clean toggle loads auto-graded rows.
```

## Rank 11 · P2-1 — Admin setup checklist [⬜, Low]

**Problem:** a school needs academic year, terms, current period, structure, classes, subjects, allocations, teacher assignments, students and enrollments before a teacher can publish a quiz; nothing tells the admin what is missing.

**Prompt:**
```text
[preamble]
Read frontend/src/features/admin/AdminDashboard.tsx and the admin APIs for academic years, terms, structure (forms/learning
areas), classes, subjects, class-subject allocations, teacher assignments and enrollments in quiz_app/.
Task: add GET /api/v1/admin/setup-status/ (admin/superadmin, school-scoped) returning ordered steps
{key, title, done, count, link}: academic year, term, current period set, structure, classes, subjects, class-subject
allocations, teachers, teacher assignments, students, students with an active class, published quiz. Add a
"Getting started" card on AdminDashboard.tsx showing progress with deep links; hide it when every step is done.
Tests: a new school returns all steps not done in order; counts are school-scoped; completing a step flips it.
```

## Rank 12 · P2-2 — Student UX leftovers [🟡, Low]

**Done:** question counts are annotated in the list and dashboard queries. **Open:** flag-for-review and review summary, six crowded mobile tabs with duplicate icons, ordering "Confirm this order", dashboard time from the snapshot.

**Prompt:**
```text
[preamble]
Read frontend/src/features/student/StudentQuizTake.tsx, frontend/src/question-types/index.tsx (OrderingPlayer),
frontend/src/components/layout/StudentAppLayout.tsx and the student dashboard API.
Task: (1) "Flag for review" per question with palette markers and a review summary in the submit modal; (2) in
OrderingPlayer persist the initial order when the student presses "Confirm this order"; (3) reduce the mobile bottom nav
to 4-5 items with distinct Results and Progress icons; (4) compute dashboard time_remaining from the attempt snapshot's
time limit. Keep existing tests green and add tests for the new behaviour.
```

## Rank 13 · P2-4 — Superadmin admin/school edit semantics [⬜, Low]

**Where:** `superadmin_admin_detail_api_view` sets `admin.is_active = form.get("is_active", "") in {...}`, so a missing key deactivates the admin. It also uses `set_password` without validators.

**Prompt:**
```text
[preamble]
Read superadmin_admin_detail_api_view, superadmin_school_detail_api_view and _apply_school_form_data in
quiz_app/api_views.py and every ForeignKey to User or SchoolInformation in quiz_app/models.py (list their on_delete values).
Task: (1) treat absent keys as "unchanged" (is_active and optional fields) while still allowing explicit false/empty;
(2) validate admin passwords with validate_password; (3) if any created_by/assigned_by/updated_by FK is CASCADE, change it to
SET_NULL with a migration; (4) block school deletion when it has classes, quizzes, enrollments or attempts, not only
users/students/teachers.
Tests: updating an admin without is_active leaves it active; a weak password is rejected; deleting an admin keeps the
records it created; a school with a quiz cannot be deleted.
```

## Rank 14 · P2-5 — Pagination for enrollments and assignments [⬜, Low]

**Where:** `enrollments_api_view` and `teacher_assignments_api_view` still return `count: len(data)`.

**Prompt:**
```text
[preamble]
Read enrollments_api_view and teacher_assignments_api_view in quiz_app/api_views.py and the consumers
StudentEnrollmentsManager.tsx and TeacherAssignmentsManager.tsx.
Task: add page/page_size (default 50, max 200) and return {count: total, page, page_size, results} while keeping the
existing keys (enrollments/assignments) for backward compatibility; add pagination controls and "Showing X-Y of Z" to both
managers.
Tests: 120 rows paginate correctly; filters combine with pagination; existing field names unchanged.
```

## Rank 15 · P2-6 — Regression test pack [⬜, Low]

**Prompt:**
```text
[preamble]
Read this file and the existing tests (quiz_app/tests.py, quiz_app/test_*.py, frontend/src/**/*.test.tsx).
Task: for every item marked ✅ here, check that a test exists that would fail without the fix (for example P0-1:
student result API returns marks_awarded, not zero; P0-8: status "in_progress" with max_attempts=1; P1-1: 50% of 25 -> 13).
Create docs/REGRESSION_MATRIX.md (item ID, test file::name, status) and write the missing tests in
quiz_app/test_regressions.py and frontend/src/regressions.test.tsx. For items still open, use expectedFailure (backend) or
it.fails (vitest) so the suite stays green and flips when the item is fixed. Do not modify application code.
```

## Rank 16 · P2-7 — Repository hygiene [⬜, Low]

**Prompt:**
```text
[preamble]
Inspect the repository root and docs/.
Task: (1) write a root README.md (what the app is, 5-line architecture, local run with and without Docker, env variables table
from .env.example, how to run backend/frontend tests, deployment pointer to docs/LOCAL_DOCKER_SETUP.md); (2) move
"QuizApp UI Review, Migration Gaps and Implementation Plan (3).md" into docs/archive/ with a one-line banner saying it is
historical; (3) remove the committed .vite and .vscode folders and add them to .gitignore; (4) list (do not delete) dead code
candidates and unused imports. Do not change behaviour.
```

---

# Implemented — notes for verification

These were verified in code but not by running the app. Worth a quick manual check on a real device:
- **P1-21:** confirm `AuthProvider` registers `setOnUnauthorized` and that `RoleGuard` redirects to login when there is no user.
- **P1-19:** confirm the "Promote class" dialog exists in `StudentEnrollmentsManager.tsx` and previews before writing.
- **P1-1:** confirm the JS pass-mark preview in `QuizSettings.tsx` matches `passing_marks_for` (50% of 25 → 13).
- **P1-10:** confirm the import dialog runs the dry run first and shows row errors before committing.
- **P0-6:** confirm the forced password change redirect works for a student with a temporary password.

---

# Not issues (so you don't spend time on them)

- **Matching answer leak:** matching and ordering are always shuffled when an attempt is created.
- **Typed text lost at time-up:** debounced answers are flushed before every submit.
- **Multiple-choice with no correct answer:** the editor, the import and now the publish check all block it.
- **Quiz timezone handling:** the settings page converts to UTC ISO correctly even though `TIME_ZONE="UTC"`.
- **Change-password endpoint:** validators, throttle and session-hash update are correct.
- **Enrollment APIs and student directory list:** tenant-scoped, row-locked, history-preserving and prefetching.

---

# Pilot runbook (updated)

**Setup order before the first quiz can exist** (verify against your screens): academic year and terms → set the current year/term in School settings → forms/learning areas → classes → subjects → subject-to-class allocations → teacher subject assignments → student import and class enrollments → teacher creates the quiz. Teachers can't publish to a class until the allocations and assignments exist (P2-1 would automate this checklist).

**Bootstrap:**
1. `docker compose up -d`, then `docker compose exec web python manage.py createsuperuser`.
2. Create school admins in the superadmin screens. Without SMTP, set each school admin's password with `manage.py changepassword <username>`.
3. Students and teachers: select them in Users & Passwords and use **Generate temporary passwords** (downloads a CSV, forces a password change at first login). Do this in batches of about 50 until N-3 is fixed.
4. Check `docker compose logs finaliser` shows a summary line every minute (see N-1).
5. Set real `EMAIL_*` values in `.env` if you want setup links to work.

**Dress rehearsal (10 students, one real device each):**
1. Quiz with every question type, one timed section, one choose-N section, one essay.
2. Mid-exam: toggle airplane mode for 60 s, then reconnect; confirm "N answers waiting" clears.
3. Close a tab mid-exam and reopen it; confirm resume.
4. Let one student's time expire without touching anything; confirm the finaliser submits and scores them within about 2 minutes.
5. Let one session expire (or sign out in another tab); confirm the banner and that the answers are recoverable after signing in again.
6. Submit everyone within a 15-second window and watch response times (P1-2).
7. Grade the essay, release results, check the student result page shows marks per question.
8. Export results to Excel and compare totals with the teacher list and student views.

---

# Suggested order of work

| Sprint | Ranks | Outcome |
|--------|-------|---------|
| 1 | 1–3 | Finaliser actually runs, login can't lock out a lab, clean local/Docker setup |
| 2 | 4–6 | Long admin calls don't time out, safe password batches, fast submit bursts |
| 3 | 7–9 | Hardening, clear results options, fuller export |
| 4 | 10–16 | Polish, tests, repo hygiene |

After Sprint 1, run the dress rehearsal. For load and scaling work, use `QuizApp_Concurrency_Scaling_Plan.md` alongside Sprint 2.

# Master prompt (remaining work)

```text
Repo: zamaani2/QuizApp_React. Read QuizApp_Fix_Plan.md in the repo root.
Work through "Remaining work" in rank order (Rank 1 first), one branch and commit per item
(name: fix/<ID>-short-title). For each item: re-read the files named, confirm the problem still exists (skip and report if
not), implement the smallest fix, add tests, run the backend and frontend test commands, and summarise what changed.
When an item is finished, update its row in the status table at the top of this file (✅ plus one line of evidence).
Stop after each sprint and wait for my go-ahead.
Stop and ask me before any data migration that rewrites existing rows (P1-14 password hashing, P2-4 foreign-key changes).
```
