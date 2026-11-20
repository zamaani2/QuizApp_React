# QuizApp_React — Fix Plan with Ready-to-Use Prompts

**Repo:** `zamaani2/QuizApp_React` (Django 5.0 backend + React/Vite frontend)
**Original review at commit:** `4cd2845`
**Implementation status review:** 2026-11-19, against the current working tree (including uncommitted changes). Code reading only; tests, Docker, and browser checks were not run.

**Status labels:** Implemented = corresponding code is present; Partially implemented = some requested pieces remain; Not implemented = the planned fix is not present.

## How to use this file

1. **Work in rank order** (Rank 1 is the highest priority). The Priority overview table is sorted high to low; sections below follow the same order. IDs are stable, so you can refer to them in commits and issues.
2. Each item has a **confidence tag**:
   - **[Confirmed]** — the faulty logic is visible in the code I read.
   - **[Likely]** — follows from the code, but depends on runtime behaviour. Verify before fixing.
   - **[Verify]** — I couldn't see enough to be sure.
3. Each item has a **Prompt** you can paste into Claude Code / Codex / Cursor. Every prompt tells the agent to **read the code first and confirm the problem before changing anything**, because line numbers and names may have drifted since the review.
4. One fix per branch or commit. Run `python manage.py test` and `cd frontend && npm run lint && npm run typecheck && npm test` after each.

### Shared preamble (prepend to every prompt)

```text
Repo: zamaani2/QuizApp_React — Django 5.0 backend (quiz_app/, quiz_system/) and React 18 + Vite + TypeScript frontend (frontend/).
Rules: first read the files named below and confirm the problem exists as described; if it doesn't, stop and tell me why.
Make the smallest change that fixes it. Add or update tests (backend: quiz_app/tests.py or a new test module; frontend: vitest).
Do not change unrelated behaviour. At the end, list the files changed and the commands you ran.
```

---

## Priority overview (ranked, highest first)

| Rank | ID | Title | Band | Tag | Status | Why this rank |
|------|----|-------|------|-----|---------------|
| 1 | P0-6 | No workable way to give students their first password | Critical | Confirmed | Partially implemented | Without logins nothing else can be tested |
| 2 | P0-7 | Environment and config traps | Critical | Confirmed | Not implemented | Local login breaks, media 404s, stale deploy file |
| 3 | P0-2 | Expired attempts are never finalised | Critical | Confirmed | Implemented | Silent loss of unsubmitted answers |
| 4 | P0-1 | Student result page shows "0 / N pts" on every question | Critical | Confirmed | Implemented | Wrong marks on every student result screen |
| 5 | P0-3 | Legacy POST endpoints bypass exam rules | Critical | Confirmed | Partially implemented | Students can bypass section locks |
| 6 | P0-5 | Login throttle can lock out a whole lab | Critical | Likely | Not implemented | Whole class can be locked out at exam start |
| 7 | P0-4 | `urlencode` is not imported in `quiz_app/urls.py` | Critical | Confirmed | Implemented | 500 on old links (one-line fix) |
| 8 | P0-8 | Started quiz shows "Completed" in the student list | Critical | Confirmed | Implemented | Confusing status; recoverable from the detail page |
| 9 | P1-1 | Pass-mark rounding (Python and JavaScript) | High | Confirmed | Implemented | Wrong pass/fail decisions |
| 10 | P1-2 | Analytics recomputed on every attempt save | High | Confirmed signal / Likely impact | Not implemented | Submit bursts slow down or time out |
| 11 | P1-13 | No request timeout; save queue dead-ends on 401 | High | Confirmed | Partially implemented | Submit can hang; session expiry dead-ends |
| 12 | P1-3 | Random and count-based IDs collide | High | Confirmed | Implemented | Quiz creation 500 after a delete; ID collisions |
| 13 | P1-4 | Fill-in-blank editor eats spaces and `\|` | High | Confirmed | Implemented | Multi-word blank answers cannot be typed |
| 14 | P1-6 | Grading screen wipes unsaved marks | High | Confirmed | Implemented | Teachers lose typed marks |
| 15 | P1-5 | Fractional marks are silently truncated | High | Confirmed | Implemented | Half-marks silently altered |
| 16 | P1-8 | Teacher views and export use live quiz values; students see the snapshot | High | Confirmed | Implemented | Teacher, export and student totals disagree |
| 17 | P1-10 | Student import: Excel dates, timeouts, late errors | High | Likely | Implemented | Dates, dry-run validation, bounded batches, and admission-number CSV |
| 18 | P1-7 | Results and grading lists silently truncated | Medium | Confirmed | Implemented | Real pagination (page, page_size, total), class annotation/prefetch, UI controls |
| 19 | P1-21 | No session-expiry handling in the SPA | Medium | Confirmed | Implemented | Expired sessions redirect to login; exam drafts stay local |
| 20 | P1-9 | No regrade, and auto-graded answers can't be reviewed | Medium | Confirmed | Implemented | No fix path for a wrong answer key |
| 21 | P1-11 | Publish checks bypassable via `PATCH`; question validity unchecked | Medium | Confirmed | Partially implemented | API-only publish bypass; unchecked question validity |
| 22 | P1-12 | Raw exception text returned to students | Medium | Confirmed | Implemented | Unexpected errors are logged and return a generic retryable 500 |
| 23 | P1-17 | CI does not mirror production | Medium | Confirmed | Implemented | Django tests use PostgreSQL 16/Redis 7 with DEBUG=False; frontend and Docker builds are checked |
| 24 | P1-14 | Hardening: NaN marks, quiz-password guessing | Medium | Confirmed | Not implemented | Hardening against bad input and password guessing |
| 25 | P1-18 | Deployment hardening | Medium | Confirmed | Partially implemented | HTTPS settings, non-root runtime, term isolation, and duplicate-email placeholders; media and shared setup links remain |
| 26 | P1-15 | Settings page semantics and edit warnings | Medium | Confirmed | Partially implemented | Misleading results options; no edit warnings |
| 27 | P1-22 | Two code paths set the current year/term differently | Medium | Likely | Not implemented | Current year/term can disagree between paths |
| 28 | P1-20 | School-settings API footguns | Medium | Confirmed in the API; the UI sends safe values | Not implemented | API footguns (the UI itself is safe) |
| 29 | P1-19 | No year-rollover / promotion workflow | Medium | Confirmed | Not implemented | Blocks year 2, not a pilot |
| 30 | P1-16 | Export lacks per-section columns | Medium | Confirmed | Not implemented | Export convenience |
| 31 | P2-1 | Admin setup checklist (onboarding order) | Low | Verify | Not implemented | Admins must create 9+ things in the right order before the first quiz exists |
| 32 | P2-2 | Student UX bundle (S-2 to S-6 leftovers) | Low | Mixed | Partially implemented | Polish; not blocking |
| 33 | P2-3 | Teacher assignments: silent reassignment and cross-school checks | Low | Confirmed | Partially implemented | Admin-only, low blast radius |
| 34 | P2-4 | Superadmin admin/school updates: absent keys and cascades | Low | Verify | Partially implemented | Superadmin-only; trusted users |
| 35 | P2-5 | Pagination for enrollments and assignments; student-list cleanup | Low | Confirmed | Partially implemented | Fine at school scale for now |
| 36 | P2-6 | Regression test pack for every confirmed bug | Low | Mixed | Partially implemented | Consolidates the tests asked for in each prompt |
| 37 | P2-7 | Repository hygiene | Low | Confirmed | Not implemented | Housekeeping |

**Bands:** Critical = fix before any pilot · High = before a real exam · Medium = before wider rollout / year 2 · Low = cleanups and polish.

---

# Band 1 — Critical: fix before any pilot

## Rank 1 · P0-6 — No workable way to give students their first password [Confirmed]

**Implementation status: Partially implemented.** Temporary-password CSV generation, forced password change, and truthful email counts are present. The pilot runbook still says the bulk action does not exist.

**Where:** `quiz_app/account_security.py` (`generate_account_setup_password`, `can_receive_password_setup_email`, `schedule_password_setup_email`), `quiz_app/directory_api_views.py` (`user_bulk_password_reset_api_view`), `quiz_app/services/directory_management.py`, `frontend/src/features/admin/UserList.tsx`.
**Problem:**
- New and imported accounts get a random password that is never shown.
- Setup links go only to real emails; placeholder `@example.com` accounts are skipped silently, yet the API says "links sent for N users".
- Docker has no SMTP by default.
- The only manual path is Edit user → "Set password", one account at a time.
- The first school admin also needs SMTP or `manage.py changepassword`.

**Fix:**
1. Add an admin action **"Generate temporary passwords"** for selected users that sets a random readable password, sets `must_change_password=True`, and returns a one-time CSV (username, full name, class, temp password). Never store the plaintext.
2. Force a password change at first login when the flag is set.
3. Make bulk reset report `sent`, `skipped_no_email`, and `failed` counts.
4. Document the bootstrap in a pilot runbook (see bottom).

**Prompt:**
```text
[preamble]
Read quiz_app/account_security.py, quiz_app/directory_api_views.py (user_bulk_password_reset_api_view),
quiz_app/services/directory_management.py, quiz_app/account_api_views.py and
frontend/src/features/admin/UserList.tsx.
Problems: bulk reset reports success even when users have placeholder emails (no email is sent); there is no
bulk way to give students a first password; no forced password change.
Task:
1. Model: add a boolean must_change_password to User (migration) defaulting False.
2. Backend: POST /api/v1/.../users/temporary-passwords/ (follow the URL conventions in quiz_app/urls.py), admin
   or superadmin only, school-scoped. Body {user_ids}. For each user: set a random 10-char password from an
   unambiguous alphabet, set must_change_password=True, return a CSV download (username, full_name, role,
   class if student, temporary_password). Do not log or persist the plaintext. Cap at 500 users per request.
3. Fix user_bulk_password_reset_api_view to return counts {sent, skipped_no_email, failed} and a truthful message.
4. Login/me flow: when must_change_password is true, the React app must route to the change-password screen
   and block other routes until changed; change_password_api_view clears the flag.
5. UI: in UserList.tsx add a "Generate temporary passwords" bulk action that downloads the CSV; show the counts
   from bulk reset.
6. Tests for each backend piece, plus a vitest test for the forced-change redirect.
```

## Rank 2 · P0-7 — Environment and config traps [Confirmed]

**Implementation status: Not implemented.** The local Redis default still points to the Docker hostname; vercel.json and committed React build assets remain, and production media serving is not documented/configured as proposed.

| Issue | Where | Fix |
|---|---|---|
| `.env.example` sets `DEBUG=True` and `REDIS_URL=redis://redis:6379/1`. Outside Docker the host `redis` doesn't resolve, so login throttling errors. | `.env.example`, `quiz_system/settings.py` | Use `redis://localhost:6379/1` for local; keep the Docker value in `docker-compose.yml`. Or fall back to a local-memory cache when `DEBUG` is on and Redis is unset. |
| `vercel.json` is stale: no `REDIS_URL`, no migrations, no frontend build. Settings raise when `DEBUG` is off without Redis. | `vercel.json` | Delete it, or document Docker as the only supported deployment for now. |
| Uploaded media (logos, profile pictures, question images) returns 404 when `DEBUG=False`. | `quiz_system/urls.py` | Serve `/media/` from a reverse proxy or volume-backed static route, or use object storage. |
| Compiled bundle `quiz_app/static/react/` is committed; Docker overwrites it. | repo | Remove from git, add to `.gitignore`, build in Docker/CI. |

**Prompt:**
```text
[preamble]
Read .env.example, quiz_system/settings.py (CACHES, DEBUG handling, MEDIA_*), quiz_system/urls.py,
docker-compose.yml, Dockerfile and vercel.json.
Task:
1. .env.example: default REDIS_URL to redis://localhost:6379/1 with a comment that docker-compose overrides it;
   keep the Docker value inside docker-compose.yml.
2. Settings: when REDIS_URL is empty and DEBUG is True, use LocMemCache instead of failing; when DEBUG is False
   keep requiring REDIS_URL.
3. Media: add a documented way to serve MEDIA_ROOT in production in the Docker setup (named volume plus either
   an nginx service or a guarded django.views.static.serve route behind a setting MEDIA_SERVE_FROM_DJANGO).
   Do not serve media from Django by default in production without the setting.
4. Delete vercel.json (or replace with a README note that Vercel is unsupported) and say which you chose.
5. Add quiz_app/static/react/ to .gitignore and remove it from git; make sure Dockerfile still copies the
   built assets (it already copies from the frontend-builder stage).
Tests/verification: docker compose config validates; python manage.py check --deploy output is unchanged or better.
```

## Rank 3 · P0-2 — Expired attempts are never finalised [Confirmed]

**Implementation status: Implemented.** Management command, 60-second Docker finaliser, lazy teacher/export finalisation, and untimed-attempt policy are present.

**Where:** expiry is checked only inside the student take, save and section-submit API views (`quiz_app/api_views.py`) and the legacy views. There is no management command or job (`quiz_app/management/` does not exist). Teacher results, grading and export include only `is_submitted=True` attempts.
**Problem:** a student who loses power or connection and never reopens the page has answers that are never graded, never exported, and block a new attempt. The student UI says "The server will finalise the attempt…", which is untrue today.
**Fix:**
1. Add `python manage.py finalise_expired_attempts` using `_submit_attempt_safely` (in `quiz_app/views/student_quiz_management.py`) for every attempt where `is_submitted=False` and `attempt.is_time_expired()` (include a small grace, e.g. 30 s).
2. Run it every minute (cron on the host, or a `finaliser` service in `docker-compose.yml`).
3. Also finalise lazily when a teacher opens results, grading or export for a quiz.
4. Decide a policy for **untimed** attempts (`time_limit == 0`) — either leave them or cap them at `available_until`.

**Prompt:**
```text
[preamble]
Problem: attempts whose time limit has passed are only finalised when the student's browser calls the
take/save/submit endpoints. If the student never returns, the attempt stays is_submitted=False forever
and is missing from teacher results, grading and exports.
Task:
1. Read QuizAttempt (is_time_expired, submit) in quiz_app/models.py and _submit_attempt_safely in
   quiz_app/views/student_quiz_management.py, plus the section-timing helpers in quiz_app/api_views.py
   (_attempt_deadline_at, _section_progress).
2. Create quiz_app/management/commands/finalise_expired_attempts.py (add __init__.py files) that finds
   unsubmitted, timed attempts past their deadline (+30s grace) and finalises each in its own
   transaction using select_for_update, idempotently. Print a summary. Support --dry-run.
3. Add a service to docker-compose.yml that runs it every 60 seconds (loop with sleep) using the same image.
4. Add a helper finalise_expired_for_quiz(quiz) and call it at the start of teacher_results_api_view,
   teacher_grading_api_view and the results export for the quizzes in scope.
5. Tests: expired attempt gets finalised and scored from saved answers; non-expired is untouched; running
   twice is a no-op; untimed attempts are untouched.
6. Update the student time-up copy in frontend/src/features/student/StudentQuizTake.tsx only if the
   behaviour no longer matches ("The server will finalise...").
```

## Rank 4 · P0-1 — Student result page shows "0 / N pts" on every question [Confirmed]

**Implementation status: Implemented.** Student result serialization reads marks_awarded; the result page and print UI consume marks_obtained.

**Where:** `quiz_app/api_views.py` → `student_quiz_result_api_view`.
**Problem:** it computes `marks_obtained = getattr(resp, "score", 0) or 0`. `QuizResponse` has `marks_awarded`, not `score`, so every question reports 0. The frontend tests mock `marks_obtained`, so they don't catch it. The print report (`QuizResultPrint.tsx`) uses the same field.
**Fix:** read `marks_awarded` (default 0). Add a backend test that submits a correct answer and asserts `questions[i].marks_obtained == marks`.

**Prompt:**
```text
[preamble]
In quiz_app/api_views.py, student_quiz_result_api_view builds each question item with
marks_obtained = getattr(resp, "score", 0) or 0. The QuizResponse model has no "score" field; the
awarded marks live in marks_awarded. Confirm this by reading QuizResponse in quiz_app/models.py.
Fix it to use marks_awarded. Add a backend test (create a quiz with one MC question worth 5 marks,
a student attempt with the correct choice, submit, call the result API) asserting marks_obtained == 5,
and a second case where the answer is wrong and marks_obtained == 0 (or the negative-marking value).
Also check frontend/src/features/student/StudentQuizResult.tsx and QuizResultPrint.tsx render the
value correctly.
```

## Rank 5 · P0-3 — Legacy POST endpoints bypass exam rules [Confirmed]

**Implementation status: Partially implemented.** POST guards for start, save, and submit return 410. Dead code in the legacy GET handlers remains.

**Where:** `quiz_app/urls.py` → `react_owned_page(...)` redirects only GET/HEAD; POSTs reach the legacy views in `quiz_app/views/student_quiz_management.py` (`student_quiz_save_view`, `student_quiz_start_view`, `student_quiz_submit_view`).
**Problem:** the legacy save view has no section-lock, choose-N, or sequence checks. A student can POST answers to a locked or expired section from the browser console.
**Fix:** return HTTP 410 JSON for POSTs to the legacy student save/start/submit routes (as was already done for teacher routes). Delete the unreachable code after `return redirect(...)` in `student_quiz_take_view` and `student_quiz_result_detail_view`.

**Prompt:**
```text
[preamble]
Read quiz_app/urls.py (react_owned_page and the student quiz routes) and
quiz_app/views/student_quiz_management.py. Today GET/HEAD to legacy student pages redirect to /app/...
but POSTs still run the legacy views, e.g. student_quiz_save_view, which skips the section-lock,
choose-N and client_sequence rules enforced by student_quiz_save_api_view in quiz_app/api_views.py.
Task: make POST to the legacy student start/save/submit routes return JsonResponse
{"code": "GONE", "message": "Use the new quiz interface."} with status 410, matching how the teacher legacy
routes already behave (find that pattern in urls.py). Remove dead code after the early "return redirect"
statements in student_quiz_take_view and student_quiz_result_detail_view.
Tests: POST to each legacy route returns 410 and creates/changes no QuizResponse; the React API routes still work.
```

## Rank 6 · P0-5 — Login throttle can lock out a whole lab [Likely]

**Implementation status: Not implemented.** Login throttling still uses one IP-only limit (30 per 15 minutes), with no username+IP bucket or environment-configurable caps.

**Where:** `quiz_app/rate_limiting.py` (≈30 failed logins per IP per 15 minutes) and `quiz_app/views/auth.py`.
**Problem:** behind a school NAT, or Docker/LAN gateways where every request shares one source IP, 30 typos across a class lock everyone out at exam start.
**Fix:** key failures by **username + IP** with a low cap (e.g. 8 per 15 min), keep a **high** IP-only cap (e.g. 300), and make both env-configurable. Verify the exact current numbers in `rate_limiting.py`.

**Prompt:**
```text
[preamble]
Read quiz_app/rate_limiting.py and quiz_app/views/auth.py. Confirm that failed logins are limited per IP
only (about 30 per 15 minutes) and that REMOTE_ADDR may be the same for every student behind NAT/Docker.
Change to: (a) a per-(username, IP) limit of 8 failures / 15 min, (b) a per-IP limit of 300 / 15 min,
both read from settings via env vars (AUTH_LOGIN_USER_LIMIT, AUTH_LOGIN_IP_LIMIT, AUTH_WINDOW_SECONDS).
Successful login clears the (username, IP) counter. Keep password-reset and password-change limits working.
Tests: 9th bad attempt for one username is blocked while another username from the same IP can still log in;
301st failure from one IP is blocked.
```

## Rank 7 · P0-4 — `urlencode` is not imported in `quiz_app/urls.py` [Confirmed]

**Implementation status: Implemented.** urllib.parse.urlencode is imported in quiz_app/urls.py.

**Problem:** `react_owned_page` calls `urlencode({'next': request.path})` but the module doesn't import it. A **logged-out** visitor to any old Django URL (e.g. a bookmarked `/quizzes/`) gets a 500 instead of the login redirect.

**Prompt:**
```text
[preamble]
In quiz_app/urls.py, react_owned_page uses urlencode(...) but I don't see it imported. Confirm, then add
"from urllib.parse import urlencode". Add a test: an unauthenticated GET to two legacy URLs that use
react_owned_page redirects (302) to the login URL with a "next" parameter and never returns 500.
```

## Rank 8 · P0-8 — Started quiz shows "Completed" in the student list [Confirmed]

**Implementation status: Implemented.** The student quiz list checks for an in-progress attempt before marking the quiz completed; remaining attempts count submitted attempts.

**Where:** `quiz_app/api_views.py` → `student_quizzes_api_view`. The status checks `attempts_count >= max_attempts` **before** `in_prog`. With the default `max_attempts=1`, a started-but-unsubmitted quiz shows "Completed" and no Resume button in the list, and "1 of 1 attempts". Resume still works from the detail page.
**Fix:** check `in_prog` first; count only submitted attempts for the "attempts used" figure (and `remaining_attempts` in the detail API).

**Prompt:**
```text
[preamble]
In quiz_app/api_views.py read student_quizzes_api_view and student_quiz_detail_api_view. The item status is
set to "completed" when attempts_count >= quiz.max_attempts before the in-progress check, so with
max_attempts=1 an unsubmitted attempt is reported as completed and the frontend
(frontend/src/features/student/StudentQuizList.tsx) hides the Resume button.
Fix: evaluate in_prog first (status "in_progress"); compute attempts_count/remaining_attempts from submitted
attempts only. Tests: quiz with max_attempts=1 and an unsubmitted attempt returns status "in_progress" and
in_progress_attempt_id; after submitting it returns "completed".
```

---

# Band 2 — High: fix before a real exam

## Rank 9 · P1-1 — Pass-mark rounding (Python and JavaScript) [Confirmed]

**Implementation status: Implemented.** Backend uses the shared Decimal ceiling helper and the teacher preview rounds up.

**Where:** `Quiz.calculate_total_marks` in `quiz_app/models.py`, `save_quiz` in `quiz_app/services/assessment_management.py`, `Math.round` preview in `frontend/src/features/teacher/QuizSettings.tsx`.
**Problem:** Python's `round()` rounds half to even. 50% of 25 marks → 12 (so 48% passes), while the JS preview says "13 of 25". Students see "Passing mark 12 (48%)". The teacher results list also computes `is_passed` from the live quiz, while students see the snapshot value.
**Fix:** one shared helper using `Decimal` and ceiling; use it in both backend places and mirror it in the frontend preview.

**Prompt:**
```text
[preamble]
Read Quiz.calculate_total_marks (quiz_app/models.py), save_quiz (quiz_app/services/assessment_management.py),
QuizAttempt.is_passed, the pass-mark preview in frontend/src/features/teacher/QuizSettings.tsx and
student_quiz_detail_api_view (pass_percentage).
Problem: passing_marks = round(pct/100*total) uses banker's rounding in Python (12.5 -> 12) and Math.round in JS
(12.5 -> 13), so a 50% pass mark on 25 marks lets 48% pass and the UI disagrees with the backend.
Task: add quiz_app/utils/grading.py with passing_marks_for(total_marks, pass_percentage) using Decimal and
ceiling (no float error: 70% of 10 must be 7). Use it everywhere passing_marks is derived. In QuizSettings.tsx
use Math.ceil with the same epsilon-safe approach. Add a management command recompute_passing_marks that fixes
existing quizzes (dry-run by default, --apply to write; never touch attempt snapshots).
Tests: 50% of 25 -> 13, 70% of 10 -> 7, 33% of 3 -> 1, 0% -> 0, 100% -> total.
```

## Rank 10 · P1-2 — Analytics recomputed on every attempt save [Confirmed signal / Likely impact]

**Implementation status: Not implemented.** The QuizAttempt post_save signal still recalculates analytics for completed attempts.

**Where:** the `post_save` receiver `update_quiz_analytics` on `QuizAttempt` in `quiz_app/models.py`, calling `QuizAnalytics.calculate_analytics()`.
**Problem:** it fires whenever an attempt with `is_completed=True` is saved — twice per submit (`calculate_score` save, then the final `save()`), and again on every teacher grade. Each run issues several queries per question and loops over all attempts, and updates one analytics row per quiz inside the submit transaction. Submits for one quiz therefore likely queue behind each other. With a few hundred students and gunicorn's 120 s timeout, the last submits risk timing out.
**Fix:** remove the signal from the submit path. Recompute on demand (cached, with a short TTL) or via `transaction.on_commit` plus a debounce or the finaliser command.

**Prompt:**
```text
[preamble]
Read the post_save receiver update_quiz_analytics for QuizAttempt and QuizAnalytics.calculate_analytics in
quiz_app/models.py, QuizAttempt.submit/calculate_score, and where QuizAnalytics is read
(grep QuizAnalytics in quiz_app/).
Problem: every save of a completed attempt recomputes analytics synchronously (N queries per question plus a
loop over all attempts), twice per submission, inside the submit transaction, serialising on one row per quiz.
Task: remove the signal-driven recompute. Provide QuizAnalytics.refresh_if_stale(max_age_seconds=300) used by the
code paths that display analytics, and call a refresh from the finalise/grading flows only via
transaction.on_commit and at most once per quiz per minute. Keep displayed numbers identical.
Tests: submitting an attempt issues no analytics queries (assertNumQueries or a mock); analytics page still
returns correct numbers; N concurrent submits for one quiz do not touch QuizAnalytics.
```

## Rank 11 · P1-13 — No request timeout; save queue dead-ends on 401 [Confirmed]

**Implementation status: Partially implemented.** The API client has a 20-second timeout and the save queue handles timeout/auth failures with a student banner. Submitted-attempt draft cleanup and end-to-end behavior still need confirmation.

**Where:** `frontend/src/api/client.ts` (`fetch` with no `AbortController`); `frontend/src/features/student/StudentSaveQueue.ts`; `StudentQuizTake.tsx`.
**Problems:**
- A hung request on flaky Wi-Fi stalls the per-question save loop, and `flush()` waits on it, so Submit can sit on "Submitting…" for minutes. The time-up auto-submit uses the same path.
- The queue retries every error except three rule codes forever. A 401 after session expiry, or a 400 "already submitted" from a second device, just shows "Save issue · N waiting" with no instruction.
- Choose-N sections: the submit modal counts unanswered against `total_questions` and may warn wrongly (**verify** how the server computes the total).
- `quiz_draft_<id>` stays in `localStorage` on shared lab PCs unless a manual submit succeeds.

**Prompt:**
```text
[preamble]
Read frontend/src/api/client.ts, frontend/src/features/student/StudentSaveQueue.ts (+ its test) and
frontend/src/features/student/StudentQuizTake.tsx.
Task:
1. client.ts: add a default 20 s timeout using AbortSignal.timeout (fallback to AbortController), overridable
   per call; convert aborts into an ApiError with code "TIMEOUT" (status 0) so callers can treat it as retryable.
2. StudentSaveQueue: treat TIMEOUT and 5xx as retryable; treat 401/403 as "auth required" (stop retrying, call a
   new onAuthRequired callback); treat code QUIZ_ALREADY_SUBMITTED / "Quiz already submitted" as terminal
   (navigate to the result). Keep existing non-retryable rule codes.
3. StudentQuizTake: on auth-required show a persistent banner "Your session expired. Open a new tab, sign in,
   then return here; your answers are saved on this device." with a Retry button.
4. Remove quiz_draft_<attemptId> from localStorage whenever the attempt is known to be submitted (including the
   TIME_EXPIRED and result.submitted paths) and on logout.
5. Check how total_questions is computed for choose_n sections in student_quiz_take_api_view; make the submit
   modal count required answers (sum of choose_n for those sections) instead of all questions.
Tests (vitest): timeout is retried; 401 triggers onAuthRequired without a retry loop; draft cleared on
TIME_EXPIRED; choose-N modal counts correctly.
```

## Rank 12 · P1-3 — Random and count-based IDs collide [Confirmed]

**Implementation status: Implemented.** Unique-ID generation retries on IntegrityError; Quiz has an 8-digit generated ID and collision tests exist.

**Where:**
- `generate_unique_id` in `quiz_app/models.py`: 8 random digits for `question_id`, `response_id`, `attempt_id`, `quiz_id` fallback. Expect the first collision around ~12k rows.
- Admission numbers: `ST-yy` + 5 random digits (100k/year), so large imports can collide.
- `save_quiz` in `assessment_management.py` builds `quiz_id` as `QZ-{school}{count+1}`. **After deleting any quiz other than the newest, the next create hits the unique constraint**, and `_handle` in `assessment_api_views.py` doesn't catch `IntegrityError`, so the user gets a 500.

**Fix:** a collision-safe ID helper (retry loop with savepoint, or UUID/`secrets`), `quiz_id` from a locked max+1 or UUID, and `IntegrityError` handled as a retry or 409.

**Prompt:**
```text
[preamble]
Read generate_unique_id and the models that call it (Question, QuizResponse, QuizAttempt, Quiz, Student, Teacher,
Class) in quiz_app/models.py; save_quiz in quiz_app/services/assessment_management.py; _handle in
quiz_app/assessment_api_views.py.
Problems: (1) IDs are random digits with unique=True and no retry, so collisions will happen as data grows;
(2) save_quiz sets quiz_id from Quiz.objects.filter(school=school).count()+1, which collides after any delete;
(3) IntegrityError is not handled and becomes a 500.
Task: implement a helper that generates IDs with secrets, retries up to 5 times inside a savepoint on
IntegrityError, and raises a clear error after that. Use it in model save() methods. For quiz_id use the helper
(do not derive from count). Keep existing IDs unchanged (no data migration). Make _handle map IntegrityError to a
409 {"code": "CONFLICT"} as a last resort.
Tests: simulate a collision by patching the random source for the first call; delete a quiz in the middle and
create another successfully; creating 2000 attempts/responses in a test does not fail.
```

## Rank 13 · P1-4 — Fill-in-blank editor eats spaces and `|` [Confirmed]

**Implementation status: Implemented.** Fill-in-blank inputs retain raw drafts and parse on blur/save.

**Where:** `frontend/src/features/teacher/QuestionEditor.tsx`, blank-answer input.
**Problem:** the input is controlled by `blankGroups`; every keystroke splits on `|`, trims, filters empty strings, and re-joins. A trailing space or `|` disappears as you type, so "New York" becomes "NewYork" and alternatives can't be typed (pasting works).
**Fix:** keep the raw text per blank in state; parse into groups on blur and on save.

**Prompt:**
```text
[preamble]
Read frontend/src/features/teacher/QuestionEditor.tsx (the fill_blank section: blankGroups, the input with id
blank-answer-{index}) and QuestionEditor.test.tsx.
Problem: the input value is blankGroups[index].join(" | ") and onChange re-parses and trims on every
keystroke, so typing a space at the end of a word or a "|" is immediately removed (multi-word answers and
alternatives cannot be typed; paste works).
Task: store the raw string for each blank (blankDrafts: string[]) and render that; parse to blankGroups only on
blur and inside handleSave/validate. Keep the dirty-state snapshot working. Tests (userEvent.type, not
fireEvent.change): typing "New York | NYC" results in groups [["New York","NYC"]]; validation still requires
one answer per blank.
```

## Rank 14 · P1-6 — Grading screen wipes unsaved marks [Confirmed]

**Implementation status: Implemented.** The grading screen tracks dirty rows, protects navigation, and supports bulk saving without reloading away other edits.

**Where:** `frontend/src/features/teacher/GradingAttempt.tsx`.
**Problem:** saving one response calls `load()`, which resets `scores` and `notes` for **all** responses from the server. Marks typed into other cards are lost. The bulk endpoint `/grading/<id>/bulk/` exists but the UI doesn't use it.
**Fix:** "Save all" using the bulk endpoint, and update only the saved response's state; add "Next ungraded".

**Prompt:**
```text
[preamble]
Read frontend/src/features/teacher/GradingAttempt.tsx, frontend/src/api/teacher.ts (updateQuizResponseGrade and
any bulk grading client), and teacher_grading_bulk_api_view in quiz_app/assessment_api_views.py.
Problem: submitGrade() reloads the whole attempt and load() overwrites scores/notes for every card, discarding
unsaved edits on other cards. The bulk endpoint is unused.
Task: (1) after a single save, update only that response from the API result and keep other drafts;
(2) add a "Save all changes" button that sends only dirty rows through the bulk endpoint and shows per-row errors;
(3) warn on navigation with unsaved marks; (4) add "Save and next ungraded attempt" using the queue order.
Add a bulk client function if missing. Tests: typing marks on two cards then saving one keeps the other's value;
bulk save sends only changed rows.
```

## Rank 15 · P1-5 — Fractional marks are silently truncated [Confirmed]

**Implementation status: Implemented.** The API validates whole-number marks and the editor uses integer marks.

**Where:** the editor allows `min="0.1" step="any"`; `save_question` does `marks = _int(data.get("marks"), "marks", 1) or 1`, and `_int(1.5)` → 1, `_int(0.5)` → 0 → `or 1` → 1.
**Fix (simplest):** integer marks only. UI `min=1 step=1`; API rejects non-integers with a field error instead of truncating. (Decimal marks would need a model/migration change — only do that if you need half-marks.)

**Prompt:**
```text
[preamble]
Read save_question and _int in quiz_app/services/assessment_management.py and the Scoring section of
frontend/src/features/teacher/QuestionEditor.tsx, and the Question.marks field in quiz_app/models.py.
Problem: the UI accepts 0.5/1.5 marks, but the API converts with int() and "or 1", silently storing 1.
Task: make marks integer-only end to end: UI min=1 step=1 with a clear error for decimals; API raises
ValidationError({"marks": ["Marks must be a whole number of at least 1."]}) for non-integers or values < 1
(accept 2, "2", 2.0; reject 1.5, 0.5, 0, "abc"). Apply the same check in the question import
(_validate_question_import_row already does this for imports — keep it consistent).
Tests for each case.
```

## Rank 16 · P1-8 — Teacher views and export use live quiz values; students see the snapshot [Confirmed]

**Implementation status: Implemented.** Attempt snapshot total/pass marks are used in teacher, student, and export paths in the current working tree; regression coverage was added.

**Where:** `teacher_results_api_view` (`a.quiz.total_marks`, `a.quiz.passing_marks`), `teacher_result_detail_api_view` (`attempt.quiz.total_marks`), `quiz_app/results_export_api.py`, student `past_attempts` and dashboard (`a.quiz.total_marks`).
**Problem:** after a quiz is edited, scores, totals, and pass/fail disagree between teacher, export, and student views.
**Fix:** add `QuizAttempt.snapshot_total_marks` and `snapshot_passing_marks` properties that read `configuration_snapshot["quiz"]` with a fallback, and use them everywhere.

**Prompt:**
```text
[preamble]
grep for ".quiz.total_marks" and ".quiz.passing_marks" in quiz_app/api_views.py and quiz_app/results_export_api.py.
Problem: these use the live Quiz, while student result views use attempt.configuration_snapshot["quiz"].
Task: add properties on QuizAttempt (snapshot_total_marks, snapshot_passing_marks) reading the snapshot with a
fallback to the live quiz; replace usages in teacher results, teacher result detail, the export, student dashboard,
student quiz detail past_attempts, and is_passed computations so all views agree.
Tests: edit the quiz's total marks after an attempt is submitted; teacher list, export and student result all
still show the original total and the same pass/fail.
```

## Rank 17 · P1-10 — Student import: Excel dates, timeouts, late errors [Likely]

**Implementation status: Implemented.** Date values are normalized for Excel date cells and accept ISO, ISO datetime, and `DD/MM/YYYY` inputs. The API validates the full roster without writing, then commits in batches of 50; the dialog displays row errors before confirmation and reports batch progress. Successful generated admission numbers are returned and available as a CSV download.

**Where:** `quiz_app/utils/import_utils.py`, `quiz_app/services/directory_management.py` (`import_students`), `frontend/src/features/admin/StudentImportDialog.tsx`.
**Problems:**
- XLSX date cells and date strings now normalize to ISO dates before model validation.
- Measured the original 500-row import at 367.47 seconds. A 50-row write request took 31.00 seconds in the same local test environment, so large imports use bounded batches rather than increasing gunicorn timeouts.
- Dry-run row errors are shown before confirmation; successful admission numbers are returned and downloadable as CSV.

**Prompt:**
```text
[preamble]
Read quiz_app/utils/import_utils.py, import_students in quiz_app/services/directory_management.py, and
frontend/src/features/admin/StudentImportDialog.tsx.
Task:
1. Dates: accept YYYY-MM-DD, DD/MM/YYYY, and Excel datetime/date cells (normalise to date in import_utils;
   also accept "2010-05-12T00:00:00").
2. Add a dry_run mode to the import API that validates every row (required fields, duplicates, dates, class)
   and returns row-level errors without writing; the dialog should run it first and show errors before the
   admin confirms.
3. Measure import time for 500 rows in a test/benchmark; if > 60 s, process in chunks of 50 with progress polling
   or move to a background thread/command; do not raise gunicorn timeouts globally.
4. Return the generated admission numbers in the result and offer them as a CSV download.
Tests: xlsx with real date cells imports; dd/mm/yyyy imports; dry run writes nothing and reports row errors.
```

---

# Band 3 — Medium: fix before wider rollout

## Rank 18 · P1-7 — Results and grading lists silently truncated [Confirmed]

**Implementation status: Implemented.** Real pagination (`page`, `page_size` capped at 100, `count`, `total_pages`), `current_class_name` annotated/prefetched in SQL, manual-grading SQL filters, and UI "Showing X–Y of Z" controls on results and grading queue.

**Where:** `teacher_results_api_view` returns at most 250 rows, with `count=len(results)`; `teacher_grading_api_view` stops at 100. Neither tells the teacher. Per-row `get_current_class()` is N+1, and the grading list with `include_graded=1` scans every graded attempt.
**Fix:** real pagination (`page`, `page_size`, `total`), UI "Showing X of Y", prefetch/annotate the class, and filter manual-grading attempts in SQL.

**Prompt:**
```text
[preamble]
Read teacher_results_api_view and teacher_grading_api_view in quiz_app/api_views.py and the consumers
frontend/src/features/teacher/QuizResultsList.tsx and GradingQueue.tsx.
Problem: hard caps (250 / 100) with count = number returned, N+1 on student.get_current_class(), and a scan of
all graded attempts to find manual ones.
Task: add page and page_size (max 100) params, return {count: total, page, page_size, results}; annotate or
prefetch the current class; keep existing filters; update both UIs with pagination controls and a
"Showing X–Y of Z" label. Keep the response backward compatible for fields already used.
Tests: 300 attempts paginate correctly and count is 300; page_size is capped.
```

## Rank 19 · P1-21 — No session-expiry handling in the SPA [Confirmed]

**Implementation status: Implemented.** The shared API client notifies the AuthProvider once for unauthorized API and download requests. The initial `/me` bootstrap and student exam requests opt out; later session failures redirect to `/login/` with the current path in `next`. RoleGuard redirects missing users while retaining the restricted message for authenticated users with the wrong role.

**Where:** `frontend/src/api/client.ts`, `frontend/src/auth/AuthContext.tsx`, `frontend/src/auth/RoleGuard.tsx`.
**Problem:** `apiClient` throws an `ApiError` on 401 and nothing handles it globally. `AuthContext` calls `/me` once at mount and, on failure, just stores the error. If a session ends while a tab is open (idle teacher, logout in another tab, server restart clearing sessions), each screen shows its own error. A freshly loaded unauthenticated state renders "Access Restricted — Your current role (anonymous)…" with a "Go to My Portal" button that links to `/admin/dashboard`, which fails the same way. Nothing tells the user to sign in again.
**Fix:** one global 401 handler that stores the current path and sends the user to the login page with `next`; `RoleGuard` treats "no user" as unauthenticated, not as a wrong role. Pair this with the student-side handling in P1-13.

**Prompt:**
```text
[preamble]
Read frontend/src/api/client.ts, frontend/src/auth/AuthContext.tsx, frontend/src/auth/RoleGuard.tsx and
the login URL in quiz_app/urls.py / quiz_system/urls.py.
Problem: 401 responses are not handled globally; an expired session leaves the SPA showing scattered errors
or "Access Restricted (anonymous)" with a link to a page that also fails.
Task: (1) add an optional onUnauthorized hook in client.ts (set once by AuthProvider) called for 401 on any
apiClient or downloadAuthenticatedFile request except the /me bootstrap call; (2) AuthProvider's handler marks
the session as expired and navigates to the Django login URL with ?next=<current path>; (3) RoleGuard: when
there is no user, redirect to login with next instead of showing the role message; (4) the student exam page
(StudentQuizTake.tsx) must NOT hard-redirect on 401 mid-exam; it keeps the banner from P1-13 so answers in the
local draft are not lost — expose a way for a page to opt out of the global redirect.
Tests (vitest): a 401 from a normal page triggers the redirect once; the exam page opts out; RoleGuard with no
user redirects; a valid user with the wrong role still sees the restricted message.
```

## Rank 20 · P1-9 — No regrade, and auto-graded answers can't be reviewed [Confirmed]

**Implementation status: Implemented.** Teachers can review auto-graded responses and regrade a question across attempts with explicit confirmation and grading-history entries.

**Where:** `get_manual_grading_responses` (only manual-type questions), grading UI, snapshots.
**Problem:** if a teacher discovers a wrong answer key mid-exam, nothing re-runs existing attempts (snapshots protect them); short answers match only after trim and case-fold, so "wrong" short answers can't be reviewed in the queue. `grade_response` itself already allows overriding any response.
**Fix:** (1) "Review all responses" mode in the grading screen (incl. auto-graded) using the existing override endpoint; (2) a regrade action per question: update the key in the **snapshot** of unsubmitted or all attempts (explicit confirmation), recompute scores, and write an audit entry in `grading_history`.

**Prompt:**
```text
[preamble]
Read get_manual_grading_responses, grade_response/_apply_grade/_refresh_attempt_grading in
quiz_app/services/assessment_management.py, QuizAttempt.calculate_score and the question_types grade() methods.
Task: (1) add GET param include_auto=1 to teacher_grading_detail_api_view to return all responses (not just manual),
with the auto score and an "overridden" flag, and let the existing grade endpoints override them; update
GradingAttempt.tsx with a toggle "Show auto-graded answers".
(2) Add a service regrade_question(quiz, question_id, user, new_key_payload) that, after explicit confirmation,
updates that question's snapshot in every attempt of the quiz (and the live question), recomputes each response
and attempt score, and appends an audit record to each response's grading_history. Expose it as POST
/api/v1/teacher/quizzes/<id>/questions/<qid>/regrade/ and a confirm dialog in the question editor.
Tests: changing the correct choice then regrading flips scores for affected attempts and leaves manually graded
responses untouched.
```

## Rank 21 · P1-11 — Publish checks bypassable via `PATCH`; question validity unchecked [Confirmed]

**Implementation status: Partially implemented.** Question configuration is validated on save, but direct quiz updates can set published status without the full publish validation path.

**Where:** `save_quiz` accepts `status` directly (the UI uses the status endpoint, so only direct API calls bypass the checks). `update_quiz_status` checks sections, questions and classes but not that each question is valid (e.g. a multiple-choice with no correct choice becomes manual-grading and leaves attempts "Pending grading"). The editor and import already block this, so it's an API-only gap.

**Prompt:**
```text
[preamble]
Read save_quiz and update_quiz_status in quiz_app/services/assessment_management.py and Question validity helpers
in quiz_app/models.py/question_types.
Task: (1) remove "status" handling from save_quiz (updates must go through update_quiz_status; creation stays
draft); (2) in update_quiz_status when publishing, validate every question (MC/true-false need a correct choice and
>= 2 choices; short_answer/fill_blank/matching/ordering need a non-empty key) and raise AssessmentConflict
QUESTION_INVALID listing the offending question numbers.
Tests: PATCH with status="published" does not publish; publishing with an invalid MC returns 409 with the question
number; valid quiz still publishes.
```

## Rank 22 · P1-12 — Raw exception text returned to students [Confirmed]

**Implementation status: Implemented.** Student start, save, section-submit, and submit API handlers log unexpected exceptions and return a generic `SERVER_ERROR` response. Save failures remain HTTP 500 responses, which the client retries.

**Where:** `student_quiz_start_api_view`, `student_quiz_save_api_view`, `student_quiz_section_submit_api_view`, and `student_quiz_submit_api_view` in `quiz_app/api_views.py`; mocked exception coverage in `quiz_app/test_phase5_api.py`.

**Prompt:**
```text
[preamble]
grep -n 'str(e)' quiz_app/api_views.py. In the student start/save/section-submit/submit API views, replace
returning str(e) with logger.exception(...) and a generic JSON
{"code": "SERVER_ERROR", "message": "Something went wrong. Your answers are safe; please retry."} (status 500).
Keep the save endpoint retryable on the client (frontend/src/features/student/StudentSaveQueue.ts treats it as
retryable). Test: force an exception (mock) and assert the response body contains no exception text.
```

## Rank 23 · P1-17 — CI does not mirror production [Confirmed]

**Implementation status: Implemented.** The main CI workflow runs Django checks, migration checks, and tests with PostgreSQL 16, Redis 7, and `DEBUG=False`; frontend lint, type-check, tests, and build run with cached npm dependencies. A cached Docker build job verifies the image without pushing it.

**Where:** `.github/workflows/django-tests.yml`; the separate browser-test workflow remains in `.github/workflows/playwright-tests.yml`.

**Prompt:**
```text
[preamble]
Read .github/workflows/*.yml, docker-compose.yml and quiz_system/settings.py.
Task: update the Django workflow to run against a Postgres 16 service and a Redis service with DEBUG=False and the
same env vars as docker-compose (SECRET_KEY, ALLOWED_HOSTS, REDIS_URL, DB_*), run `python manage.py check --deploy`,
`python manage.py makemigrations --check --dry-run`, and the test suite. Add a frontend job: npm ci, npm run lint,
npm run typecheck, npm test, npm run build. Add a docker job that builds the image. Keep run time reasonable
(cache pip/npm). Do not weaken any existing check.
```

## Rank 24 · P1-14 — Hardening: NaN marks, quiz-password guessing [Confirmed]

**Implementation status: Not implemented.** Assessment float parsing still accepts NaN/Infinity, and quiz-password attempts have no dedicated throttle.

**Where:** `_float` in `assessment_management.py` accepts `nan`/`inf` (a teacher could break an attempt's scoring); `student_quiz_start_api_view` has no throttle on quiz-password attempts; quiz passwords are plaintext (R16).

**Prompt:**
```text
[preamble]
Read _float/_apply_grade/save_question in quiz_app/services/assessment_management.py and
student_quiz_start_api_view in quiz_app/api_views.py; Quiz.verify_password in quiz_app/models.py.
Task: (1) reject non-finite numbers (math.isfinite) in _float for marks_awarded and negative_marks with a
ValidationError; (2) rate-limit wrong quiz-password attempts per (student, quiz) using quiz_app/rate_limiting.py
(e.g. 5 wrong per 10 minutes -> 429); (3) store quiz passwords hashed (make_password) while still letting the
teacher view/reset them: show only "set/change" in the API, never return the stored hash or plaintext, and verify
with check_password. Add a migration that hashes existing plaintext values on first save only if you can do so
safely; otherwise keep verify_password backward compatible with plaintext until re-saved.
Tests for each.
```

## Rank 25 · P1-18 — Deployment hardening [Confirmed]

**Implementation status: Partially implemented.** HTTPS proxy settings, a non-root container, school-scoped current-term lookup, and duplicate-student-email placeholders are implemented. Production media serving and delivery of setup links to siblings sharing an email still need decisions.

| Item | Where | Fix |
|---|---|---|
| Behind HTTPS proxies, `request.is_secure()` is false | `settings.py`, `.env.example` | Configure trusted proxy header, HTTPS redirect, and HSTS duration |
| Container runs as root | `Dockerfile` | Add a non-root user and set ownership for runtime-writable paths |
| `get_current_term()` falls back to any school's current term | `SchoolInformation.get_current_term` in `models.py` | Scope fallback to the requested school; no external callers were found |
| `User.email` is unique, so siblings can't share a parent email | `User` model, student signal | Use the admission-number placeholder when the supplied email is already in use |
| Django admin exposed at `/admin/` | `quiz_system/urls.py`, `quiz_app/middleware.py` | Existing middleware restricts access; leave the route unchanged |

**Prompt:**
```text
[preamble]
Read quiz_system/settings.py, quiz_system/urls.py, Dockerfile, SchoolInformation.get_current_term and the
create_student_user signal in quiz_app/models.py.
Task: (1) add env-driven SECURE_PROXY_SSL_HEADER, SECURE_SSL_REDIRECT, SECURE_HSTS_SECONDS (default 0) and
document them in .env.example; (2) run the container as a non-root user; (3) make get_current_term(school)
return None instead of another school's term and update callers; (4) stop copying Student.email into
User.email when that email is already used by another user (use the placeholder pattern) and add a test for
two siblings with the same parent email. Report any caller you could not safely update.
```

## Rank 26 · P1-15 — Settings page semantics and edit warnings [Confirmed]

**Implementation status: Partially implemented.** Quiz/question editors warn about unsaved changes, but the results-option semantics and warning coverage for edits to live quizzes remain incomplete.

**Where:** `frontend/src/features/teacher/QuizSettings.tsx`, `QuestionEditor.tsx`, `QuizDetail.tsx`.
**Problems:**
- "Hide until I release them" saves `allow_review=true` and `show_correct_answers=false`; after release students see their answers but never the keys, which the copy doesn't say.
- No warning when settings or questions of a published quiz with attempts are edited (time-limit changes affect only new attempts).
- "Available until" on the student detail page shows only the date.

**Prompt:**
```text
[preamble]
Read frontend/src/features/teacher/QuizSettings.tsx (results options and payload), QuizDetail.tsx, and
frontend/src/features/student/StudentQuizDetail.tsx.
Task: (1) Clarify results options: "Hide until I release them" gets a second control "When released, show:
score only / score and answers / score, answers and correct answers" and maps it to show_correct_answers and
allow_review; update copy accordingly. (2) When quiz.status is published and total attempts > 0 (use the existing
detail API fields; add attempts_count if missing), show a non-blocking banner in settings and the question editor:
"N students have attempted this quiz. Changes affect new attempts only." (3) In StudentQuizDetail show date and
time for available_from/available_until using toLocaleString.
Tests: payload mapping for each results choice; banner visibility.
```

## Rank 27 · P1-22 — Two code paths set the current year/term differently [Likely]

**Implementation status: Not implemented.** School-admin and superadmin paths still update current academic year/term separately; no shared service was found.

**Where:** `school_settings_api_view` (school admin) updates `school.current_academic_year`/`current_term` **and** the `is_current` flags on every `AcademicYear` and `Term`. `_apply_school_form_data` (superadmin create/update in `superadmin_school_detail_api_view`) updates only the school's two foreign keys.
**Problem:** after a superadmin edit, `school.current_*` and the `is_current` flags can disagree. Code that reads the school's FKs (quiz creation context, dashboards) and code that filters on `is_current` (the `get_current_term` / `get_current_academic_year` class methods) then see different "current" values. The superadmin form also uses full-replace semantics, so omitted fields are cleared.
**Fix:** one service function that sets the school's current year/term and the flags together, used by both views; the superadmin update should only touch year/term when they're in the payload.

**Prompt:**
```text
[preamble]
Read school_settings_api_view and _apply_school_form_data / superadmin_school_detail_api_view in
quiz_app/api_views.py, and SchoolInformation.get_current_academic_year / get_current_term in quiz_app/models.py.
Problem: the two views set the school's current year/term differently (only one also updates is_current flags),
so the school FKs and the flags can disagree.
Task: create set_school_current_period(school, year, term) in quiz_app/services/ that validates the term belongs
to the year and the school, updates school.current_academic_year/current_term and the is_current flags in one
transaction.atomic block; use it from both views; in the superadmin update only call it when the payload
includes the year or term keys. Add a management command check_current_period that reports schools where the
flags and FKs disagree (and --fix to repair).
Tests: superadmin change updates flags; mismatched legacy data is reported and repaired by the command.
```

## Rank 28 · P1-20 — School-settings API footguns [Confirmed in the API; the UI sends safe values]

**Implementation status: Not implemented.** The settings API still accepts the unsafe value handling described in this item; UI constraints alone do not address it.

**Where:** `school_settings_api_view` in `quiz_app/api_views.py`, `frontend/src/features/admin/SchoolSettingsView.tsx`.
**Problems:**
- A POST that omits `current_academic_year_id` / `current_term_id` sets **both to None** and clears `is_current` on every year and term of the school. The React form always sends the loaded values, so only other clients or a future form change trigger it. Quiz creation and dashboards depend on these values.
- `is_active` is accepted with no role check, so a school admin can deactivate **their own school** (including themselves) and only a superadmin can undo it. Check whether the settings form exposes that toggle to school admins.
- `logo` and `school_stamp` uploads have no explicit size limit.

**Prompt:**
```text
[preamble]
Read school_settings_api_view in quiz_app/api_views.py and frontend/src/features/admin/SchoolSettingsView.tsx.
Problems: (1) when current_academic_year_id/current_term_id are absent from the POST body they are treated as
"clear" and AcademicYear/Term is_current flags are reset; (2) any admin can set is_active=false on their own
school; (3) uploaded logo/stamp have no size cap.
Task: (1) only touch current year/term when the key is present in the payload (present with null/"" = clear
explicitly); (2) allow changing is_active only for superadmins (ignore or reject for admins) and hide that
toggle in the UI for non-superadmins; (3) reject logo/stamp files over 2 MB with a field error and restrict to
png/jpg/webp.
Tests: a payload with only {"name": "X"} leaves year/term untouched; admin cannot deactivate; oversize logo
returns a 400 field error.
```

## Rank 29 · P1-19 — No year-rollover / promotion workflow [Confirmed]

**Implementation status: Not implemented.** Cross-year enrollment is still rejected; no preview/confirm promotion workflow was found.

**Where:** `enrollments_api_view`, `enrollments_bulk_api_view`, `enrollment_detail_api_view` and `_student_crosses_academic_year` in `quiz_app/api_views.py`.
**Problem:** every enrollment path rejects a move into a class of a different academic year with "Cross-year promotion is not available until the school defines promotion eligibility and approval rules." Students only see quizzes through their **active enrollment**, so at the start of the next academic year an admin cannot move existing students into the new year's classes. The only workaround is creating new student records. This doesn't affect a single-year pilot, but it blocks the school's second year.
**Fix:** an explicit, previewable promotion action: pick source class(es) and a target class in the next year, exclude repeaters, preview, confirm; old enrollments are deactivated and history is kept. Reuse the existing locking and tenant scoping.

**Prompt:**
```text
[preamble]
Read the enrollment helpers and views in quiz_app/api_views.py (_create_student_enrollment,
_student_crosses_academic_year, enrollments_api_view, enrollments_bulk_api_view, enrollment_detail_api_view),
StudentClass and Class in quiz_app/models.py, and frontend/src/features/admin/StudentEnrollmentsManager.tsx.
Problem: cross-academic-year enrollment is always rejected, so students cannot be promoted to next year's classes.
Task: add POST /api/v1/admin/enrollments/promote/ (follow the URL conventions in quiz_app/urls.py) with body
{source_class_id, target_class_id, exclude_student_ids: [], dry_run: bool}. Rules: admin/superadmin only,
both classes in the same school, target class's academic year must be later than the source's, only active
students with an active enrollment in the source class are moved, target capacity respected (report overflow
instead of failing the whole batch), everything inside transaction.atomic with select_for_update, old
enrollments deactivated and kept as history, new ones created with assigned_by=request.user.
dry_run returns {will_move, skipped: [{student, reason}], capacity_overflow} and writes nothing.
Keep the existing cross-year rejection for the normal enrollment endpoints.
UI: add a "Promote class" dialog in StudentEnrollmentsManager.tsx with a preview step and a confirm step.
Tests: promote moves students and keeps history; repeaters excluded; dry run writes nothing; cross-school
and same-year targets rejected; capacity overflow reported.
```

## Rank 30 · P1-16 — Export lacks per-section columns [Confirmed]

**Implementation status: Not implemented.** Exports include total score/marks but no per-section score columns.

**Where:** `quiz_app/results_export_api.py`. The plan called for per-section scores; the export has only the total. It also takes `total_marks` from the live quiz (see P1-8) and decides "pending" only for `question_type == "essay"` rather than via `get_manual_grading_responses`.

**Prompt:**
```text
[preamble]
Read quiz_app/results_export_api.py and _attempt_section_scores in quiz_app/api_views.py.
Task: add one score column per section (title + max) when the quiz has sections, using the attempt snapshot;
use snapshot totals (see P1-8); determine "Pending grading" via get_manual_grading_responses instead of
question_type == "essay"; keep formula-injection neutralisation. Tests: sectioned quiz export has the extra
columns and correct values; a pending short-answer-without-key shows "Pending grading".
```

---

# Band 4 — Low: cleanups and polish

## Rank 31 · P2-1 — Admin setup checklist (onboarding order) [Verify]

**Implementation status: Not implemented.** No admin onboarding checklist or setup-readiness view was found.
**Problem:** a school needs academic year, terms, current period, structure, classes, subjects, allocations, teacher assignments, students and enrollments before a teacher can publish a quiz. Nothing tells the admin what is missing.

**Prompt:**
```text
[preamble]
Read frontend/src/features/admin/AdminDashboard.tsx and the admin APIs for academic years, terms, structure
(forms/learning areas), classes, subjects, class-subject allocations, teacher assignments and enrollments in
quiz_app/ (grep allocations and enrollments_api_view).
Task: add GET /api/v1/admin/setup-status/ (admin/superadmin, school-scoped) returning ordered steps
{key, title, done, count, link}: academic year, term, current period set, structure, classes, subjects,
class-subject allocations, teachers, teacher assignments, students, students with an active class, published quiz.
Add a "Getting started" card on AdminDashboard.tsx showing progress with deep links to each manager screen;
hide it when every step is done.
Tests: a new school returns all steps not done in the right order; counts are school-scoped; completing a step flips it.
```

## Rank 32 · P2-2 — Student UX bundle (S-2 to S-6 leftovers) [Mixed]

**Implementation status: Partially implemented.** Several student usability/accessibility improvements exist, but the full S-2 to S-6 bundle has not been completed.
- Flag for review and a review summary before submit; Submit in the header; six crowded mobile tabs and duplicate icons; "available" count includes quizzes with no attempts left; dashboard in-progress time uses the live limit, not the snapshot; unchanged ordering list counts as unanswered; student list runs about 6 queries per quiz.

**Prompt:**
```text
[preamble]
Read frontend/src/features/student/StudentQuizTake.tsx, frontend/src/question-types/index.tsx (OrderingPlayer),
frontend/src/components/layout/StudentAppLayout.tsx and the student dashboard/list API code.
Task: (1) add "Flag for review" per question with palette markers and a review summary in the submit modal;
(2) in OrderingPlayer persist the initial order when the student presses "Confirm this order";
(3) reduce the mobile bottom nav to 4-5 items and give Results and Progress distinct icons;
(4) annotate question counts in student_quizzes_api_view and student_dashboard_api_view to remove per-quiz
count queries; (5) compute dashboard time_remaining from the attempt snapshot's time limit.
Keep existing tests green and add tests for the new behaviour.
```

## Rank 33 · P2-3 — Teacher assignments: silent reassignment and cross-school checks [Confirmed]

**Implementation status: Partially implemented.** Assignment endpoints include school scoping and integrity handling, but silent reassignment behavior still needs explicit review and verification.
Assigning a different teacher to an existing subject/class/year silently reassigns it, and the message doesn't say so. Superadmin calls with no school filter don't verify that teacher, subject and year belong to the same school as the class.

**Prompt:**
```text
[preamble]
Read teacher_assignments_api_view, teacher_assignments_bulk_api_view and teacher_assignment_detail_api_view in
quiz_app/api_views.py and frontend/src/features/admin/TeacherAssignmentsManager.tsx.
Task: (1) when an existing active assignment is reassigned, return reassigned_from {id, name} and a message that
says so; require confirm=true in the payload to reassign, otherwise return 409 CONFIRM_REASSIGN with the current
teacher; (2) in all three views verify teacher.school == subject.school == academic_year.school ==
class.school even when school is None (superadmin) and return 400 on mismatch; (3) show a confirmation dialog in
the UI before reassigning.
Tests: reassign without confirm returns 409 and changes nothing; with confirm it reassigns; cross-school
combinations are rejected.
```

## Rank 34 · P2-4 — Superadmin admin/school updates: absent keys and cascades [Verify]

**Implementation status: Partially implemented.** Superadmin update paths exist, but absent-key update semantics and related cascades are not fully addressed.
`superadmin_admin_detail_api_view` sets `is_active` to False when the key is absent and uses `set_password` without validators. Hard-deleting an admin or school may cascade; verify `created_by` / `assigned_by` foreign keys are `SET_NULL`.

**Prompt:**
```text
[preamble]
Read superadmin_admin_detail_api_view, superadmin_school_detail_api_view and _apply_school_form_data in
quiz_app/api_views.py and every ForeignKey to User or SchoolInformation in quiz_app/models.py (list their
on_delete values in your summary).
Task: (1) treat absent keys as "unchanged" (is_active, optional school fields) while still allowing explicit
false/empty; (2) validate admin passwords with validate_password; (3) if any created_by/assigned_by/updated_by
FK is CASCADE, change it to SET_NULL with a migration (check that nullability allows it) and say which; (4) block
school deletion when it has classes, quizzes, enrollments or attempts, not only users/students/teachers.
Tests: updating an admin without is_active leaves it active; weak password rejected; deleting an admin keeps
the records it created; school with a quiz cannot be deleted.
```

## Rank 35 · P2-5 — Pagination for enrollments and assignments; student-list cleanup [Confirmed]

**Implementation status: Partially implemented.** Admin tables paginate locally and student/teacher directories paginate on the API; enrollment/assignment APIs and student-list cleanup remain.
Enrollments and teacher assignments return everything with `count=len(data)`. `students_api_view` repeats the `status` filter block.

**Prompt:**
```text
[preamble]
Read enrollments_api_view and teacher_assignments_api_view in quiz_app/api_views.py, students_api_view (duplicate
status filter), and the consumers StudentEnrollmentsManager.tsx and TeacherAssignmentsManager.tsx.
Task: add page/page_size (default 50, max 200) and return {count: total, page, page_size, results} keeping the
existing keys for backward compatibility; remove the duplicate status filter block; add pagination controls and a
"Showing X-Y of Z" label in both managers.
Tests: 120 rows paginate correctly; filters combine with pagination; existing field names unchanged.
```

## Rank 36 · P2-6 — Regression test pack for every confirmed bug [Mixed]

**Implementation status: Partially implemented.** Regression tests exist for several reported issues, including finalisation, ID collisions, and snapshot exports; there is not a regression test for every confirmed item.
The 17 existing backend test modules don't cover most of the bugs in this plan.

**Prompt:**
```text
[preamble]
Read QuizApp_Fix_Plan.md and the existing tests (quiz_app/tests.py, quiz_app/test_*.py, frontend/src/**/*.test.tsx).
Task: for every item in this plan marked Confirmed, check whether a test exists that would fail before the fix and
pass after. Create docs/REGRESSION_MATRIX.md (columns: item ID, test file::name, status) and write any missing
tests in quiz_app/test_regressions.py and frontend/src/regressions.test.tsx. Tests for bugs that are not fixed
yet must use expectedFailure (backend) or it.fails (vitest) so the suite stays green and flips when the bug is fixed.
Do not modify application code in this task.
```

## Rank 37 · P2-7 — Repository hygiene [Confirmed]

**Implementation status: Not implemented.** Tracked compiled React assets and stale deployment configuration remain in the repository.
Add a root `README.md`; refresh or delete the stale plan `.md` in the repo root; remove `.vite` and `.vscode` folders if committed; delete dead legacy code after the 410s land; remove the committed compiled bundle (see P0-7).

**Prompt:**
```text
[preamble]
Inspect the repository root and docs/.
Task: (1) write README.md (what the app is, architecture in 5 lines, local run with and without Docker, env
variables table from .env.example, how to run backend/frontend tests, how to build, deployment pointer to
docs/DEPLOYMENT_VPS.md if it exists); (2) move the stale "QuizApp UI Review, Migration Gaps and Implementation
Plan" file into docs/archive/ with a one-line banner saying it is historical; (3) remove committed .vite/.vscode
folders and add them to .gitignore; (4) list (do not delete) dead code candidates: functions in
quiz_app/views/student_quiz_management.py and quiz_app/views/ that are unreachable after the legacy 410 changes,
and unused imports reported by ruff/flake8 if available. Do not change behaviour.
```

---

# Not issues (so you don't spend time on them)

- **Legacy detail routes returning 404 (R1):** they now redirect to the list pages.
- **Matching answer leak:** matching and ordering are always shuffled when an attempt is created.
- **Typed text lost at time-up:** debounced answers are flushed before every submit.
- **Multiple-choice with no correct answer in the UI/import:** both block it (only direct API calls bypass; see P1-11).
- **Publishing via the UI bypassing checks:** the UI uses the status endpoint (only direct `PATCH` bypasses; see P1-11).
- **Quiz timezone handling:** the settings page converts to UTC ISO correctly even though `TIME_ZONE="UTC"`.
- **Change-password endpoint:** validators, throttle and session-hash update are all correct.
- **Enrollment APIs:** tenant-scoped, row-locked, history-preserving, and capacity-aware. The only gap is promotion (P1-19).
- **Student directory list:** scoped by role and school, paginated at 50, and prefetches enrollments.

---

# Pilot runbook (credentials, bootstrap, dress rehearsal)

**Setup order before the first quiz can exist** (verify against your screens): academic year and terms → set the current year/term in School settings → forms/learning areas → classes → subjects → subject-to-class allocations → teacher subject assignments → student import and class enrollments → teacher creates the quiz. Teachers can't publish to a class until the allocations and assignments exist. Consider an in-app setup checklist for admins (P2-1).

**Bootstrap (until P0-6 lands):**
1. `docker compose up -d`, then `docker compose exec <app-service> python manage.py createsuperuser`.
2. Without SMTP, set each school admin's password with `manage.py changepassword <username>` (or Users & Passwords → Edit → Set password).
3. Students/teachers without real emails need a password set per account in Users & Passwords until the bulk action exists.
4. Set real `EMAIL_*` values in `.env` if you want setup links to work.

**Dress rehearsal (10 students, one real device each):**
1. Quiz with every question type, one timed section, one choose-N section, one essay.
2. Mid-exam: toggle airplane mode for 60 s, then reconnect; confirm "N answers waiting" clears.
3. Close a tab mid-exam and reopen it; confirm resume.
4. Let one student's time expire without touching anything; confirm the finaliser submits and scores them (P0-2).
5. Let one session expire (or sign out in another tab); confirm the banner (P1-13).
6. Submit everyone within a 15-second window and watch response times (P1-2).
7. Grade the essay, release results, check the student result page shows marks per question (P0-1).
8. Export results to Excel and compare totals with the teacher list and student views (P1-8).

# Suggested order of work

**Work strictly in rank order.** Group it into sprints if that helps:

| Sprint | Ranks | Outcome |
|--------|-------|---------|
| 1 | 1–8 (Band 1) | Pilot-ready: logins work, nothing is silently lost, result screen is right |
| 2 | 9–17 (Band 2) | Exam-ready: correct pass marks, fast submits, no data-entry traps |
| 3 | 18–30 (Band 3) | Rollout-ready: robust admin tools, CI, hardening, year rollover (do rank 29, P1-19, before the next academic year starts) |
| 4 | 31–37 (Band 4) | Polish |

Run the dress rehearsal (see the runbook) after Sprint 1 and again after Sprint 2. For load and scaling work, use `QuizApp_Concurrency_Scaling_Plan.md` alongside Sprint 2.

# Master prompt (run the whole plan in order)

```text
Repo: zamaani2/QuizApp_React. Read QuizApp_Fix_Plan.md in the repo root.
Work through the Priority overview table in rank order (Rank 1 first), one branch and commit per item
(name: fix/<ID>-short-title). For each item: re-read the files named, confirm the problem still exists (skip and
report if not), implement the smallest fix, add tests, run the backend and frontend test commands, and summarise
what changed. Stop after each band and wait for my go-ahead.
Stop and ask me before any data migration that rewrites existing rows (P1-1 recompute, P1-14 password hashing)
and before changing foreign-key on_delete behaviour (P2-4).
```
