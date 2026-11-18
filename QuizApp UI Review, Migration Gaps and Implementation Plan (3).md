# QuizApp: UI Review, Migration Gaps and Implementation Plan

Status reviewed 2026-11-16 against the current workspace (`HEAD 35ee928` plus staged changes). This replaces the earlier 2026-11-14 snapshot at `6977d76`. The review was static: the app and test suites were not run, and axe, keyboard-only, mobile-width, zoom, and end-to-end checks remain unverified. Part 1 is the review and plan; Part 2 is the remaining-work prompt pack.

## 1. Status snapshot

Phases 0, 1, 2 and 4, the sections engine, UX-0 to UX-8 core fixes, most Phase 3 fixes, and Phase 9b S-0 to S-5 are present in the current workspace. The score-export endpoint and UI are present but the export still omits per-section columns. S-6 accessibility/readability work and its audits are incomplete. Remaining Phase 3 cleanup, the timed-section confirmation issue, and phases 5-8, 10 and 11 are listed below.

**Built and removed from this plan**

- Stabilisation: results export fixed, logout is POST-only, login and password-reset throttling added, `/components` route removed, missing `loader` import fixed, best-attempt query replaced by a subquery.
- API v1 for people: students, teachers, users, import, archive and teacher export. The React client no longer calls the legacy handlers.
- API v1 for assessments: quizzes, questions, assignments and grading, with tenant tests and 410 responses on legacy quiz and question posts.
- Question engine: a backend registry with multiple choice (single and multi-correct), true/false, short answer, fill-in-blank, matching, ordering and essay; migration `0009`; a frontend registry with a player and review component per type.
- Quiz workspace (UX-0 to UX-7): readable base styles; Quizzes, Questions and Assignments as separate sidebar pages; three-field quiz creation with presets; a sectioned settings page; a compact questions list; a sectioned question editor with preview; a three-step import with dry run; an assignments table with a side panel. Migrations `0011` (pass percentage) and `0012` (results release).
- Exam sections engine: sections, question groups, answer N of M, per-section timing and locking, and student section scores (migration `0010`), with API tests.
- Expired-attempt finalisation is present in the current worktree (management command, Docker finaliser service and lazy finalisation in teacher results/grading/export). The static review did not exercise its runtime behavior.
- Phase 3 items now present: redirect targets resolve to React list routes; shared production cache and optional trusted-proxy IP handling; teacher pagination/filter/import/archive; ID-based teacher/student updates; account password change; teacher profile; student progress/assignment redirects; timestamp-aware local-draft merge.
- UX-8 core fixes now present: attempt-safe quiz deletion, accurate checklist progress, section publish validation, pass-mark recalculation, teacher menu/sheet keyboard handling, and removal of the unrouted `ComponentInventoryPreview` reference.
- Phase 9b S-0 to S-5 work now present: POST sign-out, four-tab navigation, briefing, results progress strip, provisional marking state, exam navigator/review, deadline clock, sequenced save queue, offline handling and resume position.
- Score export now has an authenticated CSV/XLSX endpoint and UI, pending-grading handling, formula-cell neutralisation, CSV BOM, and a redirect from the retired legacy export URL. Per-section columns are still missing.

**Not started:** maths question types, criterion-based rubrics, AI marking, private response-file storage, project work, and the hardening phase. Essay rubric entry is still free text. The student accessibility/readability closeout is incomplete. The repository has migrations through `0015`; there is no KaTeX, SymPy, `django-storages`, or AI job-queue implementation. Redis is configured for the production cache, not as a marking queue.

## 2. Scope and method

**Method:** inspected the current worktree at `35ee928` plus staged changes, including `urls.py`, relevant API views/services, `question_types/`, migrations, teacher/student screens, settings, export code, finalisation code, Docker Compose, and focused tests by reading source. The working tree contains staged changes in `docker-compose.yml`, `StudentQuizResult.tsx`, `api_views.py`, `results_export_api.py`, and new attempt-finalisation files. I did not run the app or tests. Visual/accessibility behavior is not established by source inspection alone.

## 3. Remaining gaps

Severity: **P0** broken or unusable now; **P1** blocks the stated goal (Django as API only) or is a security gap; **P2** quality and polish.

### 3.1 Defect status

| ID | Finding | Current status | Sev |
| --- | --- | --- | --- |
| R1 | Legacy student/teacher detail URLs land on missing React detail routes. | **Closed:** both redirect to existing list routes. | P0 |
| R2 | Auth throttling used a process-local cache and proxy address. | **Closed for production configuration:** Redis is required when `DEBUG` is off; trusted proxy header is opt-in. Local development still uses locmem. Rate limits now key on IP only, avoiding username lockout but offering no per-account repeated-attempt limit. | P1 |
| R3 | Teacher directory pagination was unreachable. | **Closed:** page state is sent and server pagination controls are present. | P1 |
| R4 | Teacher import mapping, bulk archive, and department filter were missing. | **Closed:** these controls are present. | P2 |
| R5 | Student/teacher updates used the collection endpoint. | **Closed:** PATCH uses the object ID in the URL. | P2 |
| R6 | Legacy Django views call `messages.*`, which React pages do not display. | **Open cleanup:** calls remain in legacy views. Establish which handlers are still reachable; replace/drop dead message calls where React owns the route. | P2 |
| R7 | `ComponentInventoryPreview` was unrouted dead code. | **Closed:** no reference remains in `App.tsx`. | P2 |
| R8 | A local answer draft could overwrite newer server answers. | **Closed in code:** per-answer timestamps are compared and the newer answer wins. Runtime behavior still needs tests. | P2 |
| R9 | Quiz deletion misrepresented what happens when attempts exist. | **Closed:** Delete is disabled when attempts exist and Archive is offered. | P1 |
| R10 | 'Review settings' inflated checklist completion. | **Closed:** it is a separate settings link, outside checklist counts. | P2 |
| R11 | Publishing did not validate section/question assignment. | **Closed in code:** empty sections and unsectioned questions produce `SECTION_EMPTY` and `QUESTION_UNSECTIONED`. | P1 |
| R12 | Choose-N deletion error was unclear. | **Superseded:** questions in quizzes with attempts are protected with `QUESTION_HAS_ATTEMPTS`; deletion is no longer allowed to make a historical attempt inconsistent. | P2 |
| R13 | Student sign-out used GET links despite POST-only logout; notification UI was fake. | **Closed:** student layout uses `SignOutForm`; fake bell/search affordances are removed. | P1 |
| R14 | Compiled React bundles and TypeScript build metadata are committed. | **Open:** generated artifacts remain tracked under `quiz_app/static/react/` and `frontend/tsconfig.tsbuildinfo`. | P2 |
| R15 | Migration `0010` was generated by Django 5.1.7 while requirements pin below 5.1. | **Open:** `requirements.txt` still pins `<5.1`; decide whether to upgrade Django or regenerate/verify migration compatibility on the supported version. | P2 |
| R16 | Quiz access codes are stored and compared as plain text. | **Open design/security limitation:** acceptable only as low-sensitivity classroom codes; do not reuse account passwords. | P2 |

### 3.2 Missing or incomplete screens

| ID | Gap |
| --- | --- |
| M1 | **Closed:** signed-in password change API and Account screen are present. Account email-placeholder behavior was not re-audited. |
| M2 | **Closed:** teacher profile screen and route are present. |
| M3 | **Mostly closed:** directory exports use authenticated downloads with UI state; teacher results export has authenticated download/error/loading handling. Review any remaining legacy downloads separately. |
| M4 | **Closed:** `/student/progress` redirects to `/student/attempts`, whose Results page contains the progress strip. |
| M5 | **Open:** no teacher preview flow or reusable question bank was found. |

### 3.3 Navigation and UX

- **Student S-6 remains open:** styles still include text below 12px (including 10px/0.675rem); the student shell has no skip link. Reduced-motion and some visible-focus styles exist, but no axe, 360px, 200% zoom, or keyboard-only audit has been run.
- **Student timed-section copy bug:** timed status includes section limits, but the start-confirmation sentence uses only `duration_minutes`; section-only timed quizzes can say 'You have 0 minutes.'
- **Date/time zone gap:** student date formatters use browser local time unless a zone is passed; no school time-zone field is supplied. `StudentQuizDetail` also formats dates locally instead of using the shared formatter.
- Teacher navigation/menu items from UX-8 are present: own Questions icon, New quiz highlighting, Assessments group, Escape/outside-click/arrow keys and More-sheet focus handling. Axe and keyboard-flow audits remain unverified.
- Admin dashboard label is now “Dashboard”; the superadmin/navigation layout exists, but the axe and duplicate-link audit has not been performed.
- Essay rubrics are still free text (Phase 6).

## 4. Target architecture

- **Django:** session auth, tenant enforcement, business rules, `/api/v1/*` JSON, and file downloads. No HTML rendering except the two mount shells.
- **Attempts:** every new field is written into `configuration_snapshot` so old attempts keep rendering.
- **Shared cache:** a Redis or database cache for throttling, and trusted-proxy handling for client IPs.
- **Files:** private object storage (S3-compatible or Supabase), served by signed URL. Local `MEDIA_ROOT` is not safe on serverless hosting (a `vercel.json` is present). Needed from Phase 8.
- **Background work:** a job queue for AI marking and batch operations. Needed from Phase 7. Not needed for Phase 9.

## 5. Implementation plan

Sizes are relative (S under 3 days, M about a week, L two weeks or more) for one developer using an AI coding agent.

| Phase | Goal | Current status / remaining work | Exit criteria | Size |
| --- | --- | --- | --- | --- |
| 3 (rest) | Close residual gaps | Core listed work is present. Remaining: R6 legacy `messages.*` cleanup; R14 generated-artifact decision; R15 Django/migration compatibility; R16 access-code handling decision; M5 preview/question bank. | Resolve residuals or explicitly defer them; route ownership and downloads are documented. | S |
| 5 | Maths | **Not started.** KaTeX rendering; numeric answers with tolerance and units; optional expression equivalence. | Maths quiz end to end. | M |
| 6 | Rubrics and grading v2 | **Not started.** Rubric models; per-criterion scoring; grading UI. | Essay graded by rubric with audit trail. | M |
| 7 | AI-assisted marking | **Not started.** Queue; teacher-triggered suggestions stored separately from final marks. | Teacher approves or edits every AI score. | M |
| 8 | File upload | **Not started.** Private storage; multipart autosave; secure download; limits. | Student uploads, teacher views. | M |
| 9a (UX-8) | Quiz workspace follow-ups | **Core fixes present.** Run teacher axe, keyboard, mobile and zoom checks; verify redirect tests and docs. | R9-R11 remain closed; axe and keyboard flows pass. | S |
| 9b | Student experience | **S-0 to S-5 substantially present. S-6 incomplete.** Fix timed-section confirmation and timezone formatting; complete readability, skip link, axe, keyboard, 360px and 200% zoom checks. Verify S-1 edge cases with tests. | Student completes an exam on a phone with unreliable connectivity; accessibility audits pass. | M |
| 9 (export only) | Score export | **Partly implemented.** Authenticated CSV/XLSX UI and endpoint are present; add one score column per section and cover it with tests. Tests have not been run in this review. | Teacher exports totals and section scores to Excel/CSV with the specified filters and safeguards. | S |
| 10 | Project work | **Not started.** Separate module reusing rubric, grading and files. | Multi-week project with draft, submit, grade. | L |
| 11 | Hardening | **Not started.** Accessibility audit, Playwright end-to-end tests, performance, observability. | Budgets and audits pass in CI. | M |

**Updated ordering:** First fix the timed-section confirmation and complete S-1 reliability verification before using real exams; then add section columns to the export; then complete S-6 and teacher accessibility audits. Handle remaining Phase 3 cleanup alongside those tasks. Phases 5 and 6 precede AI marking and project work; file storage precedes projects. S-0 to S-5 and the core UX-8 code are already present and should not be reimplemented wholesale.

**Definition of done for every phase:** Django tests, Vitest, typecheck, lint and build pass in CI; every new endpoint has a cross-tenant test; docs updated.

### 5.1 Phase 9 scope (decided)

Scores only: no WAEC grade bands, letter grades, result slips or candidate numbers. Results are uploaded to another platform, so teachers export scores to Excel or CSV after the exam.

- **In:** sections with instructions and an optional time limit; text-only shared passages; answer N of M rules; section-by-section navigation; per-section scores; Excel and CSV export.
- **Still manual:** essays are marked through the existing grading screen, so the export must know which attempts are pending.

Assumptions to confirm:

1. If any section has a time limit, sections run in order and each locks when submitted or when its time runs out. Otherwise navigation is free under the existing overall timer.
2. In an answer-N section all questions carry equal marks, so the section maximum is N times the marks per question.
3. Shuffling happens only inside a section; sections keep their order.
4. Quizzes without sections behave exactly as they do now.
5. The export defaults to each student's best attempt, with latest and all attempts as options.
6. Attempts with ungraded essays are left out by default, with a warning of how many were skipped; a toggle includes them marked as pending.
7. Percentage is left out unless switched on.

Export columns: admission number, student name, class, subject, quiz title, one column per section, total score, total marks, attempt number, status, submitted time. Cells that start with `=`, `+`, `-` or `@` are neutralised in both formats so a student name cannot run as a formula, and the CSV is UTF-8 with a BOM so Excel shows names correctly.

### 5.2 Phase 9b scope (assumed, change if wrong): student experience

Goal: make the student side easy to use on a phone with a weak connection, and make the exam itself reliable. A four-screen mockup (Home, Before you start, Taking the exam, Result) is at https://claude.ai/artifact/KEHRuPmPjAeaUF9DE3tub3. It is private to you and the coding agent cannot open it, so each prompt describes the layout in words.

- **Principles:** one clear next step per screen; four-tab navigation (Home, Quizzes, Results, Account); a briefing before the clock starts; a calm exam screen with the one timer that matters, an always-visible save status, flag for review and a review screen before submit; encouraging result wording with no 'Failed'.
- **Reliability first:** S-0 and S-1 come before any real exam.
- **Backend changes:** absolute deadlines and server time in the take and save responses; save ordering by sequence number; closing times and a section summary on the quiz detail and dashboard payloads; a pending-marking state per question on results.
- **Not in scope:** teacher and admin screens.

## 6. Risks

- **Tenant leaks** in new endpoints. Mitigation: use the helpers in `quiz_app/utils/tenant_utils.py` and test across two schools.
- **Breaking old attempts** when question or section fields change. Mitigation: snapshot every new field and keep a fallback reader.
- **Live-data migrations** (sections, rubric tables, results release). Mitigation: additive migrations only, backfill separately.
- **AI privacy:** student writing is sent to a third party. Mitigation: per-school opt-in, no identifying fields in the prompt, store model and prompt version.
- **Serverless storage:** uploads vanish without external storage. Decide before Phase 8.
- **Broken links after the route split (9a):** the known student/teacher detail redirects and legacy results-export route now target React pages. Keep redirect-target tests in CI; a full redirect audit was not run in this review.
- **Exports opened in Excel:** the current exporter neutralises formula-like cell values and emits a CSV BOM. Keep the formula-injection tests; section-score columns still need to be added.

## 7. Decisions needed from you

1. **Queue only:** production cache is configured to use Redis already. Choose a job queue before Phase 7 (Redis/Celery or a Postgres-backed queue); no AI-marking queue is implemented.
2. File storage provider (needed before Phase 8).
3. AI provider, and whether schools can switch AI marking off.
4. Whether project work lives in this app or becomes its own module.
5. Confirm the seven Phase 9 assumptions above for the export, especially the best/latest/all default behavior and pending essay inclusion; the current code implements these choices, but product confirmation is not recorded here.
6. **Implemented in code:** four-tab student navigation and 'Not yet passed' wording. Confirm only if the product decision is still unsettled.
7. **Implemented in code:** Grading and Results remain primary in the teacher mobile bar; Questions and Assignments are under More.

Decided since the first draft: function views stay (no Django Ninja), and WAEC-style grading is out of scope.

# Part 2: Prompt Pack

Use the prompts as acceptance criteria for the remaining items in the status snapshot; do not rerun work already marked present. For new implementation work, use one phase per branch and pull request. Paste the shared context block first in every session. Each prompt asks the agent to read named files and post a short plan before it writes code.

## Shared context block (paste first, every time)

```text
You are working in the QuizApp repo: Django 5 backend (quiz_app, quiz_system), React 18 + TypeScript + Vite frontend in /frontend, PostgreSQL, multi-tenant by `school`.

Rules:
1. Django is a JSON API plus session auth only. Do not add Django page templates. The only templates are react_app.html and auth_core_app.html.
2. New endpoints live under /api/v1/, take and return JSON (multipart only for files), and return errors as { code, message, fields? }.
3. Scope every queryset by school using quiz_app/utils/tenant_utils.py. Every endpoint needs a cross-tenant test and a wrong-role test.
4. Never break existing attempts. Attempts read QuizAttempt.configuration_snapshot; any new question field must be snapshotted, and readers must fall back for old attempts.
5. Migrations are additive. No destructive changes to live data.
6. Before finishing run: python manage.py test, npm run typecheck, npm run lint, npm test, npm run build.
7. Update docs/REACT_ROUTE_OWNERSHIP.md and docs/REACT_API_CONTRACTS.md for anything you add or remove.
8. Before coding: read the files I name, then post a plan of 10 lines or fewer and wait for my OK.
9. Add or change question types only through quiz_app/question_types/ and frontend/src/question-types/. Do not add type-specific branches anywhere else.
```

## Phase 3 (rest): Residual work

**Status:** R1–R5, R7–R8, M1–M4 and the teacher-directory/export UI work are present. Do not rerun the original Phase 3 implementation prompt wholesale.

```text
Goal: resolve or explicitly defer the remaining Phase 3 findings.

1. R6: inspect remaining legacy Django `messages.*` calls. Where React owns the route, remove dead message calls or return the appropriate JSON/API result; preserve messages on any real server-rendered auth flow.
2. R14: decide whether generated files under quiz_app/static/react/ and frontend/tsconfig.tsbuildinfo belong in source control. Confirm the build/deploy pipeline before removing tracked artifacts.
3. R15: reconcile Django>=5.0.14,<5.1 with migration 0010's Django 5.1.7 generation. Verify compatibility on the declared runtime; upgrade the supported Django range or regenerate only if safe.
4. R16: decide whether quiz access codes remain low-sensitivity plaintext codes or should be hashed. If hashing, preserve teacher show/edit behavior deliberately (a one-way hash cannot be shown again).
5. M5: decide whether teacher-side student preview and a reusable question bank are in scope; neither was found in the current UI.
6. Add/update docs and tests for any decision that changes route ownership, auth behavior or migration support.
```

## Phase 5: Maths

```text
Goal: maths questions with proper rendering and marking.

Read: the Phase 4 registry and frontend/src/question-types/.

Do:
1. Add types numeric (value, absolute or relative tolerance, optional unit, optional significant figures) and math_expression (equivalence checked with SymPy behind a restricted parser, with a time limit; never eval).
2. Render LaTeX with KaTeX in question text, choices and explanations ($...$ and $$...$$), sanitised. Lazy-load KaTeX only when a question contains math, and keep the student bundle within the existing budget.
3. Add a math answer field with live preview and an optional symbol keypad. Add the numeric and expression editors to the sectioned question editor from UX-5, and render math in its live preview.
4. Accept equivalent forms: 1/2 and 0.5, x+1 and 1+x, with the teacher choosing strict or equivalent matching.

Tests: tolerance edges, unit handling, equivalent expressions, rejection of unsafe input, rendering test for inline and display math.
```

## Phase 6: Rubrics and grading v2

```text
Goal: criterion-based grading for essays, long answers and later projects.

Read: QuizResponse.grade and grading_history in models.py, GradingAttempt.tsx, quiz_grading_management.py.

Do:
1. Models: Rubric (school, owner, name), RubricCriterion (name, max points, order), RubricLevel (descriptor, points). Question.rubric FK (nullable). QuizResponse.rubric_scores JSON: [{criterion_id, points, comment}]. Snapshot the rubric into the attempt configuration.
2. API: rubric CRUD; grading accepts per-criterion scores, computes marks_awarded, clamps to question marks, appends to grading_history.
3. Frontend: rubric manager, rubric picker in the question editor, rubric grid in GradingAttempt with keyboard navigation, per-criterion feedback on the student result.

Tests: clamping, history entries, a rubric edited after an attempt does not change that attempt, tenant isolation.
```

## Phase 7: AI-assisted marking

```text
Goal: AI suggests marks against a rubric; a teacher always decides.

Prereqs: Phase 6 done; a job queue chosen (Celery with Redis, or a Postgres-backed queue). Read: the rubric models, GradingAttempt.tsx.

Do:
1. Model AiMarkSuggestion: response FK, provider, model, prompt_version, rubric snapshot, suggested_scores JSON, overall_feedback, status (pending, ready, failed), created_at. Suggestions are stored separately and never change marks_awarded.
2. A provider interface with keys from environment variables. The prompt carries the question, rubric and model answer, and treats the student answer as data: ignore any instructions inside it. Validate the output against a JSON schema; discard anything invalid.
3. Endpoints: POST /api/v1/teacher/responses/<id>/ai-suggest/ (queued, then poll) and a bulk version for an attempt.
4. School setting ai_marking_enabled, default off, with consent text. Remove student name and admission number from the prompt. Per-school rate limit and usage log.
5. Frontend: 'Suggest with AI' in GradingAttempt, suggestion beside the rubric grid with Accept, Edit and Dismiss, and an 'AI-assisted' mark in grading history.

Tests with a mocked provider: invalid output, prompt injection in the answer, disabled setting, rate limit, tenant isolation.
```

## Phase 8: File upload

```text
Goal: students upload files as answers, securely.

Read: settings.py (MEDIA settings), the student save endpoint in api_views.py, StudentQuizTake.tsx.

Do:
1. Configure private object storage with django-storages (S3-compatible or Supabase). No public URLs.
2. Question type file_upload with config: allowed extensions, max size, max files.
3. Model ResponseFile: response FK, school, storage key, original name, size, content type, sha256, uploaded_at.
4. Endpoints: multipart POST /api/v1/student/attempts/<id>/files/ (validate extension and magic bytes, size, count, and that the attempt is open and unexpired), DELETE, and a short-lived signed URL for the teacher or owner. Add a hook for virus scanning.
5. Frontend: drag-and-drop player with progress, retry and a clear error per file; image and PDF preview in GradingAttempt; upload state included in the autosave indicator.
6. Retention setting and deletion when an attempt is deleted.

Tests: oversize, wrong type, spoofed extension, expired attempt, cross-tenant download, signed URL expiry.
```

## Phase 9a: Quiz workspace follow-ups (UX-8 only)

UX-0 to UX-8 core fixes are present in the current workspace. Only audit/verification work remains for Phase 9a. UX-0 to UX-7 prompts were removed; the UX-8 prompt below is retained as historical acceptance criteria. Do not rerun it wholesale. Paste the shared context block first when implementing a remaining fix.

### UX-8: Follow-up fixes, accessibility and cleanup

**Status:** R9–R11, pass-mark sync, navigation changes, and menu/sheet keyboard behavior are present in code. Do the axe, keyboard-only, 360px, 200% zoom, redirect-test and docs checks; do not reimplement the listed fixes unless a check finds a regression.

```text
Goal: close out Phase 9a with the follow-up fixes from the repo review (R9 to R11), then clean up.

Read: frontend/src/features/teacher/QuizDetail.tsx, QuizList.tsx, frontend/src/components/layout/TeacherAppLayout.tsx, quiz_app/services/assessment_management.py (publish, delete, section validation), quiz_app/models.py (Quiz.calculate_total_marks, passing_marks, pass_percentage), the teacher tests.

Do:
1. R9: when a quiz has attempts, disable Delete (with a tooltip) and explain that it cannot be deleted, offering Archive instead. When it has none, keep the confirm dialog but say only that the quiz and its questions will be removed.
2. R10: stop counting 'Review settings' in the checklist progress. Show it as a link with no done state, or mark it done only after the settings have been saved at least once (add a settings_reviewed flag if needed).
3. R11: verify what publish does when sections exist. Refuse to publish if a section has no questions or any question has no section, with clear error codes (SECTION_EMPTY, QUESTION_UNSECTIONED), and show the reasons in the checklist. Add tests.
4. Pass mark: verify that Quiz.calculate_total_marks keeps passing_marks consistent with pass_percentage when questions are added, edited or removed. Add a test, and fix it if not.
5. Navigation: apply the decision from the plan (keep Grading and Results in the mobile bar, or use Home, Quizzes, Questions, Assignments, More). Give Questions its own icon (it shares the Quizzes icon today), highlight Quizzes on /teacher/quizzes/new, and use one group label ('Assessments').
6. Accessibility: the quiz-page options menu needs aria-haspopup and aria-expanded, Escape and outside-click to close, arrow-key navigation, and classes instead of inline styles. The mobile 'More' sheet needs a focus trap, Escape to close, focus returned to the opener, and aria-modal.
7. Delete dead code and unused CSS from the old wizard and assignments page, and extend the redirect-target test so every old teacher URL, including the Django redirects, lands on a working page.
8. Run axe on every teacher page, complete the create, add-question, import and assign flows with the keyboard only, and check 360px width and 200% zoom.
9. Update the tests and docs/REACT_ROUTE_OWNERSHIP.md; run python manage.py test, npm run typecheck, npm run lint, npm test and npm run build.
```

## Phase 9b: Student experience

Run S-0 and S-1 first, before any real exam. S-2 to S-5 can then run in any order, and S-6 closes the phase. Paste the shared context block first in every session. Layouts are described in words because the design mockup is private.

**Current status:** S-0 through S-5 are substantially represented in the current code. S-1 backend/frontend behavior has not been test-verified in this review. S-6 remains incomplete; the following prompts are retained as acceptance criteria, not instructions to rebuild completed screens.

### S-0: Sign-out, fake UI and small fixes

```text
Goal: fix the defects found in the student review.

Read: frontend/src/components/layout/StudentAppLayout.tsx, frontend/src/components/SignOutForm.tsx, TeacherAppLayout.tsx (how SignOutForm is used), frontend/src/features/student/StudentQuizList.tsx, StudentQuizDetail.tsx, StudentProgressView.tsx, StudentQuizResult.tsx, student.css, frontend/src/types/student.ts and the student result API.

Do:
1. Sign out: both 'Sign Out' links in StudentAppLayout are plain anchors to /auth-app/, but logout is POST-only, so students are never signed out. Use SignOutForm (POST with CSRF) in the sidebar and header, like the teacher and admin layouts. Test that no GET logout is attempted.
2. Remove the hard-coded notification badge and the bell, and remove the search icon that only links to Quizzes. Add no placeholders.
3. Replace the Bootstrap leftovers input-group, input-group-text and fst-italic (grep the student feature for others) with the app's own classes so the search box is styled.
4. In student.css, .stu-quiz-card__footer uses an invalid property 'pt'. Use padding-top.
5. Progress page: 'Scorecard' must link to /student/attempts/:id/result, not the attempts list.
6. The filter pills use role=tablist without tab roles. Make them real tabs, or buttons with aria-pressed inside a role=group.
7. Result page: if the API exposes per-question pending marking (essays awaiting a teacher), show 'Awaiting marking' with no red state and no 0 points, and show the attempt summary as 'Provisional' without a pass or fail verdict until marking is done. If the API lacks the field, add it with tenant tests.

Tests: update the layout and result tests; add tests for sign-out and the provisional state.
```

### S-1: Exam reliability

```text
Goal: the exam keeps correct time and never loses answers on a weak connection.

Read: frontend/src/features/student/StudentQuizTake.tsx, frontend/src/api/student.ts, the take, save, submit and section-submit views in quiz_app/api_views.py, the Player components in frontend/src/question-types/.

Do:
1. Timer: the take and save responses include an absolute deadline (ISO time, per attempt and per timed section) and the server time. The client computes remaining = deadline minus (Date.now() plus the measured offset to server time), and recomputes on visibilitychange, window focus, the online event and every save response. Never decrement a counter. One 1 Hz interval for display only. Do not call handleSubmit or any side effect from inside a state updater; use refs.
2. Save queue: serialise saves per question with latest-wins. On failure keep the answer in a persisted queue (localStorage, keyed by attempt, with a timestamp per answer) and retry with exponential backoff (1, 2, 4, 8, then 15 s) and on the online event. Warn with beforeunload while answers are unsynced. Rule rejections (CHOOSE_N_LIMIT, SECTION_LOCKED, SECTION_TIME_EXPIRED) are never retried; roll the answer back and explain.
3. Server: the save endpoint takes a client sequence number per attempt and ignores writes older than the stored one, so out-of-order requests cannot overwrite newer answers.
4. Sync status: an always-visible compact indicator at every width (Saved, Saving, Offline with N answers waiting) plus an offline banner. Submit and section submit wait for the queue to flush. When offline, say 'You are offline. Your N answers are safe on this device. Reconnect to submit.' and offer Retry. Never say 'submitted' until the server confirms.
5. Time-up: submit after a random 0 to 15 second delay (the server deadline stays authoritative, so this gives no extra time). If the submit fails, keep retrying and tell the student the server will finalise with the answers it received.
6. Text and essay answers save after 1.5 s idle or on blur, and flush on navigation and submit.
7. Local draft merge: server answers win unless the draft entry is newer (R8).
8. Resume: remember the last question and section per attempt so a reload does not return to question 1. Section changes show inline progress, not a full-screen spinner.

Tests: fake-timer tests for deadline recalculation after tab sleep, queue flush and backoff, submit blocked while offline, draft merge; backend tests for sequence ordering and the deadline fields.
```

### S-2: Exam screen

```text
Goal: a calm exam screen with one clear next action.

Read: StudentQuizTake.tsx, student.css (the .stu-exam-* rules), the Player components, the Modal component.

Layout:
- Sticky white header. Row 1: quiz title on the left and ONE timer pill on the right. With timed sections the pill reads 'Section A  12:41' and overall time is small text beside it; otherwise 'Time left 24:10'. Row 2: 'Question 5 of 20' on the left and the sync status from S-1 on the right. Under it a thin progress bar. No Submit button in the header.
- Question card: a marks chip, the question text at 20px, choices at least 56px high. A shared passage is collapsible (max-height 40vh, scrolls, 'Hide passage'), not sticky.
- Under the card: a 'Flag for review' toggle and a 'Clear answer' button (needed in answer-N sections to swap questions).
- Bottom bar: Back, a navigator button ('5 / 20 - 4 flagged') and Next. On the last question of the last section the primary button becomes 'Review and submit'.
- Navigator sheet: a number grid with section tabs; current, answered, unanswered and flagged differ by shape or icon as well as colour, with a legend.
- Review screen before submit: list grouped by section, one row per question with number, truncated text and status (Answered, Not answered, Flagged); tapping a row jumps back; summary counts; 'Submit exam' as the primary button and 'Keep working' as secondary. This replaces the count-only confirm dialog.
- Flags are stored per attempt on the device.

Accessibility: visually hidden polite announcements at 10, 5 and 1 minute; no pulsing under prefers-reduced-motion; move focus to the question heading when the question changes; 44px minimum targets.

Tests: flag and clear, navigator states, review screen jumps, announcements, reduced motion.
```

### S-3: Before you start

```text
Goal: the student understands the rules before the clock starts.

Read: StudentQuizDetail.tsx, the student quiz detail API in api_views.py, types/student.ts.

Do:
1. Rename the screen 'Before you start'. Order: back link; title with subject chip and teacher; three fact tiles (time limit, number of sections or questions, attempts left); a 'How it works' card listing each section with its question count, time and 'answer N of M' rule; a short rules list (the timer starts when you press Start; timed sections lock when you move on or time ends; answers save automatically; when results are shown, taken from the quiz setting); the closing date AND time with a relative hint under 48 hours; the teacher's instructions; the password field with show and hide and the error beside the field.
2. A 'I have read the instructions' checkbox, required for timed quizzes, enables Start.
3. A sticky bottom bar with Start (or Resume, showing time left for an in-progress attempt). For timed quizzes, a confirm dialog with the actual total timed duration (overall duration or a clear summary of timed sections): 'You have N minutes. The clock will not pause.' Current defect: section-only timed quizzes can display 0 minutes because the message reads `duration_minutes` only.
4. Remove the repeated subject and question-count blocks.
5. API: the detail payload gets a section summary (title, question count, time limit, choose_n), the results policy, available_from and available_until with times, and remaining seconds for an in-progress attempt. Add whatever is missing, with tests.

Tests: checkbox gating, confirm dialog, section summary, password error placement, resume state.
```

### S-4: Home, navigation and quiz list

```text
Goal: four-tab navigation and a home screen that answers 'what should I do now?'.

Read: StudentAppLayout.tsx and its tests, StudentDashboard.tsx, StudentQuizList.tsx, App.tsx student routes, the dashboard API, quiz_app/urls.py student redirects.

Do:
1. Navigation (sidebar and bottom bar): Home, Quizzes, Results, Account. Remove Assignments; /student/assignments redirects to /student/quizzes. /student/progress redirects to /student/attempts (progress becomes the top of Results in S-5). Update the Django redirects and the redirect-target test.
2. Home: greeting with class and term; ONE 'Up next' card chosen by rule: an in-progress attempt first (with time left), else the available quiz closing soonest, else the next upcoming one. It shows subject, title, closing time with a relative hint, a single meta line (time, sections, attempts) and one primary button ('Continue' or 'Read instructions and start'). Then 'Coming up' (next 3, each with a status chip) and 'Latest result'. Remove the banner, the three shortcut buttons, the stat boxes and the marketing copy.
3. Quizzes: default view 'To do' (available, in progress and upcoming, sorted by closing time) with 'Done' and 'Expired' as a segmented control; search; each card has title, subject, teacher, closing time, one meta line and one button.
4. A shared date formatter: weekday, date and time in the school's time zone, with 'closes in 2 h' under 48 hours. Pass the actual school timezone from the API and use the shared formatter everywhere a date shows. Current code often falls back to the browser timezone, and quiz detail has a separate formatter.
5. Dashboard API: add closes_at (and opens_at for upcoming quizzes) and the section summary where missing.

Tests: next-quiz selection rule, redirects, filters, date formatter, empty states.
```

### S-5: Results and progress

```text
Goal: results that are clear, encouraging and easy to act on.

Read: StudentAttemptsList.tsx, StudentQuizResult.tsx, StudentProgressView.tsx, the results and attempts APIs, the Review components in frontend/src/question-types/.

Do:
1. Call the page 'Results' in the navigation, page title and dashboard. Top of the page: a progress strip (completed, average, best) and the last five scores as accessible mini bars with the values as text. Filters: All, Passed, Not yet passed, In progress. Never write 'Failed' or 'Needs improvement'; use 'Not yet passed'.
2. Result detail: a score ring or bar with '72%' and '36 / 50'; headline 'Well done, you passed!' or 'Not there yet. The pass mark is 50%.'; submitted date and time and time taken; section scores in the same card style as the rest; the unanswered count.
3. Question review: each question shows an icon AND a word (Correct, Incorrect, Not answered, Awaiting marking), never colour alone; a 'Show incorrect only' filter.
4. Actions: 'Review my answers' (jumps to the list), 'Try again - N attempts left' when allowed (links to Before you start), 'Print result'.
5. When results are not yet released, say 'Your teacher will release results after marking' with the submitted time.

Tests: wording, filters, section scores, retake button rules, pending states.
```

### S-6: Readability, accessibility and cleanup

```text
Goal: close out Phase 9b.

Do:
1. Type scale for the student area: body 16px, secondary 14px, nothing under 12px (stat labels, badges and tab labels are 10.8 to 11.6px today). Buttons, header icon buttons and navigator buttons at least 44px high. Move the heavy inline styles into classes.
2. Contrast of 4.5:1 or better for all text, including badges. State is never shown by colour alone.
3. prefers-reduced-motion respected, visible focus rings, a skip link, one h1 per page, live regions for save and timer messages.
4. Delete dead code: the hidden 'Personal Best' block, unused classes, the old header navigation CSS and any Bootstrap names left.
5. Run axe on every student page. Test at 360px width and 200% zoom. Complete a full exam with the keyboard only.
6. Update tests and docs/REACT_ROUTE_OWNERSHIP.md; run python manage.py test, npm run typecheck, npm run lint, npm test and npm run build.
```

## Phase 9: Score export (sections engine is built)

Scores only. No grade bands, letter grades, result slips or candidate numbers: results are uploaded to another platform. The sections engine and teacher per-section result display are present. The authenticated CSV/XLSX export and UI are also present; the export currently omits per-section score columns, so this phase is not complete. The retired legacy export URL already redirects to the React results page.

### Results and export

```text
Goal: export per-section scores as well as totals in Excel or CSV for teachers.

Read: views/quiz_results_management.py (quiz_results_export_view, _best_attempts_per_quiz_student), teacher_results_api_view in api_views.py, frontend QuizResultsList.tsx, QuizResultDetail.tsx, StudentQuizResult.tsx.

Do:
1. **Remaining:** add one dynamic column per quiz section, populated with that student's section score, to both CSV and XLSX. Preserve section order and answer-N scoring rules. Teacher result detail already displays section scores.
2. Verify the existing GET /api/v1/teacher/results/export/ filters (`format`, `quiz_id`, `class_id`, `academic_year_id`, `term_id`, `attempt`, `include_pending`, `include_percentage`) remain school-scoped: teachers see their quizzes; admins see their school.
3. Preserve columns: admission number, student name, class, subject, quiz title, one column per section, total score, total marks, attempt number, status, submitted at, and optional percentage.
4. Preserve pending-essay behavior: exclude by default and report skipped count; include with status 'Pending grading' when selected.
5. Preserve formula-cell neutralisation in CSV and XLSX, including cells beginning with `=`, `+`, `-`, `@`, tab or CR. Preserve CSV UTF-8 BOM and large-export behavior.
6. Existing QuizResultsList export UI provides format, attempt rule, pending toggle, loading/error states and pending count. Verify it after adding section columns.
7. The legacy `/quizzes/results/export/` route already redirects to the React results page; retain a redirect-target test.

Tests: add/verify tenant and teacher scope, section columns and values, best/latest/all, pending exclusion, formula injection, CSV BOM, and XLSX opens with openpyxl. No tests were run in the 2026-11-16 static review.
```

## Phase 10: Project work

```text
Goal: multi-week project assessments as their own module.

Read: the rubric and file-storage code from Phases 6 and 8.

Do:
1. New app `projects`: Project (subject, classes, teacher, brief, rubric, deadline, late policy, file rules, optional milestones), ProjectSubmission (student, status draft, submitted, graded, returned; files; notes; submitted_at; resubmission history), ProjectGrade (rubric scores and feedback).
2. API v1 and React screens. Teacher: create, publish, track submissions, grade with the rubric grid, return for revision. Student: read the brief, upload files, save a draft, submit, see feedback.
3. Reuse the rubric and storage services. Do not copy them.

Tests: deadline and late rules, resubmission, status transitions, tenant isolation.
```

## Phase 11: Hardening

```text
Goal: make it safe to run real exams.

Do:
1. Playwright end-to-end tests: sign-in; a student taking a quiz with each question type; teacher authoring; grading; results. Run them in CI.
2. Accessibility: run axe on the main screens and fix findings; complete an exam with the keyboard only; honour reduced motion.
3. Performance: keep the bundle budget check in CI; review EXPLAIN plans for results and grading queries and add indexes where needed.
4. Security checklist: CSRF, cookie flags, CORS, upload limits, rate limits, dependency audit, secrets handling.
5. Observability: structured logging, an error reporting hook, and an audit log for grading changes.
6. Update every doc and delete stale claims.
```
