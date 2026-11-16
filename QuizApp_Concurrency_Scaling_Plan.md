# QuizApp_React — Concurrency & Scaling Plan

**Companion to:** `QuizApp_Fix_Plan.md` (item IDs such as P1-2 refer to that file)
**Repo:** `zamaani2/QuizApp_React` at commit `4cd2845` (Django 5.0 + Postgres + Redis, gunicorn, React/Vite)
**Basis:** code reading only. Every capacity number below is an **estimate** until you run the load test in Phase C0.

## 0. How to use this file

- **Work in rank order** (Rank 1 first). The table in section 4 and the sections below are sorted from highest to lowest priority. IDs (C0-1 … C4-4) are stable, so they stay valid in commits and issues.
- Every item has a **Prompt** you can paste into Claude Code / Codex / Cursor.
- Do the prerequisites from `QuizApp_Fix_Plan.md` first: Rank 1 (P0-6 credentials), Rank 3 (P0-2 expired-attempt finaliser) and Rank 6 (P0-5 login throttle).

## 1. Goal

Let many students use the system **at the same time** during an exam, without lost answers, frozen screens, or failed submissions.

| Tier | Hardware | Concurrent exam-takers today (estimate) | After this plan (estimate) |
|------|----------|------------------------------------------|----------------------------|
| A | 1 vCPU / 1 GB (single VPS, everything in Docker) | 30–50 | 80–100 |
| B | 2 vCPU / 2–4 GB | 70–100 | 150–250 |
| C | 4 vCPU / 8 GB, app and DB on one host, 2 app containers | 150–250 | 500+ |
| D | Multiple app nodes, managed Postgres, PgBouncer, worker | n/a | 1,000+ |

Registered accounts don't matter much (tens of thousands of rows are fine). What matters is **simultaneous** activity and **bursts**.

## 2. How load actually arrives

A 40-question exam with 100 students produces very uneven traffic:

| Moment | What happens | Why it hurts |
|--------|--------------|--------------|
| **Login burst** (first minutes) | Every student logs in. Django's PBKDF2 hashing costs ~0.2–0.4 s of CPU per login. | CPU-bound. 100 logins ≈ 20–40 CPU-seconds, so one core queues for up to ~40 s. |
| **Exam start** | Everyone loads the app bundle, the quiz list, the quiz detail, `start`, then `take` (full question payload). | The quiz list has ~6 queries per quiz; the bundle download spikes bandwidth. |
| **Steady state** | Each student saves an answer every ~30–60 s (text answers are debounced 1.5 s). | 100 students ≈ 2–4 requests/s. Cheap **if** each save is cheap. |
| **Submit burst** | Students finish together, or time-up fires for everyone. The client already jitters auto-submit by 0–15 s. | Each submit grades the attempt and recomputes quiz analytics (P1-2). Submits for the same quiz serialise on one analytics row. |
| **After the exam** | Teachers open results, grading and exports. | Results and export queries run against a database that is still busy. |

**Rule of thumb:** size for the login burst and the submit burst, not for the steady state.

## 3. Bottlenecks found in the code

| # | Bottleneck | Where | Effect | Fix (phase) |
|---|-----------|-------|--------|-------------|
| B1 | Analytics recomputed on every save of a completed attempt, twice per submit, plus on every teacher grade; one `QuizAnalytics` row per quiz is updated inside the submit transaction | `update_quiz_analytics` signal in `quiz_app/models.py` | Submits serialise; tail latency grows with class size; can hit the 120 s gunicorn timeout | C1-1 |
| B2 | Sessions: `SESSION_SAVE_EVERY_REQUEST = True` (verify `SESSION_ENGINE` in `settings.py`; default is DB) | `quiz_system/settings.py` | Each autosave also writes the session row | C1-2 |
| B3 | Autosave does extra work: row lock on the attempt, section progress, question lookup, `get_or_create` of the response, choice query, and correctness grading on `QuizResponse.save()` (verify) | `student_quiz_save_api_view` in `quiz_app/api_views.py`; `QuizResponse.save` | ~8–12 queries and some CPU per save | C1-3 |
| B4 | Login hashing cost vs. one core | `quiz_app/views/auth.py`, Django hashers | Login burst queues | C1-5, C4-2 |
| B5 | Quiz list and dashboard N+1 queries (~6 per quiz, plus `questions.count()`) | `student_quizzes_api_view`, `student_dashboard_api_view` | Exam-start spike | C1-4 |
| B6 | Sync gunicorn workers: `--workers ${WEB_CONCURRENCY:-3} --timeout 120`; no reverse proxy in `docker-compose.yml` (verify) | `entrypoint.sh`, `docker-compose.yml` | A slow client or slow query holds a whole worker; slow Wi-Fi ties up workers | C2-1, C2-2 |
| B7 | Database and Redis settings are the defaults, and memory is tight on 1 GB | `docker-compose.yml` | Postgres and Redis compete with the app for RAM | C2-3 |
| B8 | Grading happens inside the submit request | `QuizAttempt.submit`, `_submit_attempt_safely` | Submit latency = grading time; no smoothing of bursts | C3-1 |
| B9 | Retry storms: if the server stalls, every client retries on a fixed timer (verify jitter in `StudentSaveQueue.ts`); no request timeout (P1-13) | `frontend/src/features/student/StudentSaveQueue.ts`, `frontend/src/api/client.ts` | A short outage turns into synchronised retries | C1-6 |
| B10 | Heavy teacher endpoints (results 250 rows, N+1; exports; imports) share workers with exam traffic | `teacher_results_api_view`, export, import | Teachers can slow students down | C2-4, C3-3 |
| B11 | One connection per worker thread; no pooling | Django DB settings | Postgres `max_connections` becomes the limit when scaling out | C3-2 |

## 4. Priority overview (ranked, highest first)

| Rank | ID | Title | Band | Phase | Fixes | Why this rank |
|------|----|-------|------|-------|-------|---------------|
| 1 | C0-1 | Seed data and load-test script | High | C0 | Baseline | You cannot size what you have not measured |
| 2 | C0-2 | Observability for the test | High | C0 | Visibility | Shows the real bottleneck during tests and exams |
| 3 | C1-1 | Take analytics off the submit and grading path | High | C1 | B1 | Largest single win; removes row-lock queueing |
| 4 | C2-1 | Gunicorn: threads instead of three sync workers | High | C2 | B6 | Config-only change |
| 5 | C1-2 | Sessions: stop writing the session row on every request | High | C1 | B2 | Small change, every request benefits |
| 6 | C1-3 | Make autosave cheap | High | C1 | B3 | Autosave is the steady-state load |
| 7 | C1-6 | Stop retry storms on the client | High | C1 | B9 | Keeps a short stall from becoming an outage |
| 8 | C2-2 | Put a reverse proxy in front | Medium | C2 | B6 | Protects workers and fixes media/IP issues |
| 9 | C2-3 | Right-size Postgres and Redis on 1–2 GB | Medium | C2 | B7 | Stability on small VPS |
| 10 | C1-4 | Remove the exam-start spike | Medium | C1 | B5 | Everyone hits the list at the same time |
| 11 | C4-1 | Exam-day runbook | Medium | C4 | Ops | A checked runbook prevents avoidable failures |
| 12 | C4-4 | Backups and recovery for exam days | Medium | C4 | Ops | Protects every exam result |
| 13 | C4-2 | Teacher "extend time" and "pause" controls | Medium | C4 | Ops | Cheap and fair way to handle overload |
| 14 | C1-5 | Smooth the login burst | Medium | C1 | B4 | Helps only if logins are not staggered |
| 15 | C1-7 | Keep teacher traffic from hurting exams | Low | C1 | B10 | Needed once teachers use results during exams |
| 16 | C3-1 | Grade asynchronously | Low | C3 | B8 | Needed for 250+ students |
| 17 | C2-4 | Isolate heavy teacher work | Low | C2 | B10 | Stopgap before a worker exists |
| 18 | C4-3 | Backpressure and graceful degradation | Low | C4 | Ops | Protects saves when everything else is busy |
| 19 | C3-3 | Background jobs for imports, exports and reports | Low | C3 | B10 | Follows C3-1 |
| 20 | C3-2 | Connection pooling and a separate database host | Low | C3 | B11 | Only when scaling out |
| 21 | C3-4 | Horizontal scale: more app containers | Low | C3 | Scale | Only when one host is not enough |
| 22 | C3-5 | Serve the front-end bundle from a CDN or the proxy cache | Low | C3 | Net | Nice at 300+ students |

### Shared preamble for the prompts

```text
Repo: zamaani2/QuizApp_React — Django 5.0 (quiz_app/, quiz_system/), Postgres, Redis, gunicorn via entrypoint.sh,
React 18 + Vite frontend (frontend/). Goal: support many students taking exams at the same time.
Rules: read the files named first and confirm the problem exists as described (stop and report if not).
Make the smallest change that fixes it. Add tests (backend: Django TestCase; frontend: vitest). Do not change
unrelated behaviour. Measure before and after where a prompt asks for it, and include the numbers in your summary.
```

---

---

# Band 1 — Measure first, then the biggest wins

## Rank 1 · C0-1 Seed data and load-test script

**Targets (pass/fail):**

| Metric | Target at the tier's design load |
|--------|----------------------------------|
| Autosave p95 latency | < 500 ms |
| Autosave error rate | < 0.5 % (and zero lost answers after retries) |
| Login p95 during a burst | < 5 s |
| Submit p95 during a burst | < 3 s (< 8 s worst case) |
| Server memory | < 85 % of RAM, no OOM kills |
| CPU | < 90 % sustained outside the burst |

**Scenarios to run:** (1) staggered login over 5 min, (2) simultaneous login, (3) steady autosave for 20 min, (4) submit burst: everyone within 15 s, (5) mixed: 20 teachers loading results while students save.

**Prompt (seed command):**
```text
[preamble]
Create a management command quiz_app/management/commands/seed_load_test.py (add __init__.py files if the
management package does not exist) that creates, in one transaction and only when DEBUG is True or --i-know-this-is-a-test-db is passed:
a school, current academic year and term, N students (default 200) with usernames loadtest0001.. and one known
password, one class, one subject with class allocation, one teacher with assignment, and a published quiz with
40 questions (25 multiple choice, 5 multi-select, 5 true/false, 3 short answer, 1 matching, 1 essay, all
assigned to the class, 60-minute limit, max_attempts=1). Print a CSV of usernames and password to stdout.
Add --cleanup that deletes everything it created (tag with a "loadtest-" prefix in school_code).
Tests: seeding twice is idempotent or fails cleanly; cleanup removes all seeded rows.
```

**Prompt (k6 script):**
```text
[preamble]
Read quiz_app/urls.py and the student API views in quiz_app/api_views.py (student_quizzes_api_view,
student_quiz_start_api_view, student_quiz_take_api_view, student_quiz_save_api_view,
student_quiz_submit_api_view), the login view in quiz_app/views/auth.py, and frontend/src/api/student.ts and
frontend/src/features/student/StudentSaveQueue.ts so you copy the real URLs, payloads and client_sequence logic.
Write loadtest/k6-exam.js (k6) that, per virtual user: loads the login page to get the CSRF cookie, logs in with a
username/password from loadtest/students.csv (SharedArray), lists quizzes, starts the quiz, fetches the take
payload, then saves answers with increasing client_sequence every 30–60 s (random think time) for the configured
duration, and finally submits after a random 0–15 s jitter. Use scenarios for: login_burst, steady_exam,
submit_burst (select with an env var SCENARIO) and VUS/DURATION env vars. Use thresholds from the plan
(http_req_duration p95 for tagged requests, http_req_failed < 0.5%). Add loadtest/README.md with how to run it
against a staging URL and warn never to run it against production with real student data.
```

## Rank 2 · C0-2 Observability for the test

**Prompt:**
```text
[preamble]
Add lightweight observability without new services: (1) a /healthz endpoint (no auth, no DB for liveness; a
/readyz that checks DB and cache); (2) gunicorn access log in entrypoint.sh with request time (%(D)s) to stdout;
(3) a management command db_activity that prints pg_stat_activity counts by state and the longest-running queries;
(4) document enabling pg_stat_statements in docker-compose.yml (shared_preload_libraries) and a query to list the
top 10 statements by total time. Keep defaults safe; nothing should change behaviour when unused.
Tests: /healthz returns 200 without a database; /readyz returns 503 when the cache is unreachable (mock).
```

**Run it:** capture a baseline on your current VPS before any change, then repeat after each phase. Keep the numbers in `loadtest/RESULTS.md`.

## Rank 3 · C1-1 Take analytics off the submit and grading path (fixes B1) — P1-2

**Expected gain:** the largest single improvement for submit bursts; removes row-lock queueing.

**Prompt:**
```text
[preamble]
Read the post_save receiver update_quiz_analytics for QuizAttempt and QuizAnalytics.calculate_analytics in
quiz_app/models.py, QuizAttempt.submit/calculate_score, and every reader of QuizAnalytics (grep).
Problem: every save of a completed attempt recomputes analytics synchronously (queries per question plus a loop
over all attempts), twice per submission, inside the submit transaction, all updating one row per quiz.
Task: remove the signal-driven recompute. Add QuizAnalytics.refresh_if_stale(max_age_seconds=300) used by the code
that displays analytics; schedule at most one refresh per quiz per minute from the finalise/grading flows using
transaction.on_commit and a cache lock (cache.add with a 60 s timeout) so concurrent submits do not all refresh.
Keep displayed numbers identical. Measure: number of queries and wall time for one submit before and after
(use assertNumQueries or CaptureQueriesContext) and report it.
Tests: a submit issues no QuizAnalytics queries; 20 submits for one quiz cause at most one refresh; the analytics
page still shows correct numbers.
```

## Rank 4 · C2-1 Gunicorn: threads instead of three sync workers (fixes B6)

Threaded workers let one process serve several slow requests, so a slow phone doesn't hold a worker. Size by RAM and cores:

| Hardware | `--workers` | `--threads` | Notes |
|----------|-------------|-------------|-------|
| 1 vCPU / 1 GB | 2 | 4 | ~100 MB per worker; keep Postgres small |
| 2 vCPU / 2 GB | 3 | 4 | workers ≈ vCPU + 1 |
| 4 vCPU / 8 GB | 5 | 6 | add `--preload` to share memory |

**Prompt:**
```text
[preamble]
Read entrypoint.sh, Dockerfile and docker-compose.yml.
Task: change the gunicorn command to
  gunicorn quiz_system.wsgi:application --bind 0.0.0.0:${PORT:-8000} --worker-class gthread
  --workers ${WEB_CONCURRENCY:-2} --threads ${GUNICORN_THREADS:-4} --timeout ${GUNICORN_TIMEOUT:-60}
  --graceful-timeout 30 --keep-alive 5 --max-requests 2000 --max-requests-jitter 200
  --access-logfile - --access-logformat '%(h)s "%(r)s" %(s)s %(b)s %(D)sus'
Add the new variables to .env.example with the sizing table above as comments. Set DB CONN_MAX_AGE to 60 via an
env variable (default 60) and make sure threads do not share connections (Django handles this per thread).
Ensure total possible DB connections (workers x threads) stays below Postgres max_connections minus 10.
Do not change migrate/collectstatic behaviour. Tests: none needed beyond `docker compose config` validating.
```

## Rank 5 · C1-2 Sessions: stop writing the session row on every request (fixes B2)

**Approach:** keep sessions durable but read from cache. Use `cached_db` so a Redis restart just means cache misses, not logouts mid-exam. Replace per-request sliding with a periodic keep-alive from the exam page.

**Prompt:**
```text
[preamble]
Read SESSION_* and CACHES in quiz_system/settings.py, extend_session_view and its use in the frontend
(grep extend-session in frontend/src), and the login/logout views.
Task: set SESSION_ENGINE = "django.contrib.sessions.backends.cached_db" using a dedicated Redis cache alias for
sessions (separate Redis DB number from the throttling cache), set SESSION_SAVE_EVERY_REQUEST = False, keep
SESSION_COOKIE_AGE at the current value, and make the student exam page and the app shell call the existing
extend-session endpoint every 5 minutes while the tab is visible so sessions still slide. Confirm that
SESSION_COOKIE_SECURE/CSRF settings are untouched.
Measure: queries per autosave request before/after (should drop by the session UPDATE).
Tests: an API request does not write the session row; the keep-alive endpoint extends expiry; logging in and out
still works; a cleared cache falls back to the database session.
```

## Rank 6 · C1-3 Make autosave cheap (fixes B3)

**Targets:** ≤ 5 queries and < 25 ms CPU per save. Grade at submit, not on every keystroke.

**Prompt:**
```text
[preamble]
Read student_quiz_save_api_view and its helpers in quiz_app/api_views.py, QuizResponse.save / check_correctness
and QuizAttempt.calculate_score in quiz_app/models.py, and the question type registry in quiz_app/question_types/.
Goal: reduce the cost of one autosave without changing behaviour or the API.
Steps: (1) Use CaptureQueriesContext to record the queries and timing of one save for each question type and
list them in your summary. (2) Remove redundant work: fetch the attempt with select_related("quiz", "student"),
load the snapshot once, avoid re-querying the question and choices if they are in the snapshot, use
update_or_create/bulk operations and update_fields. (3) Confirm calculate_score() grades every ungraded
response at submit time; if so, stop calling check_correctness() on each autosave (students never see
correctness during the exam) and grade at submit instead; if not, tell me and do not change grading.
(4) Keep select_for_update on the attempt row (it prevents double-save races per student).
Tests: assertNumQueries <= 5 for a typical save; saving then submitting yields the same score as before for
every question type; stale client_sequence handling unchanged.
```

## Rank 7 · C1-6 Stop retry storms on the client (fixes B9) — also P1-13

**Prompt:**
```text
[preamble]
Read frontend/src/features/student/StudentSaveQueue.ts, frontend/src/api/client.ts and
frontend/src/features/student/StudentQuizTake.tsx (autoSubmit and the submit retry logic).
Task: (1) add a request timeout (20 s) and treat it as retryable (see P1-13); (2) use exponential backoff with
full jitter for retries (base 2 s, cap 30 s, random 0–100 %) instead of fixed intervals; (3) honour a
Retry-After header on 429/503 responses; (4) limit concurrent in-flight saves per attempt to 2; (5) make the
time-up auto-submit jitter scale with a value returned by the take API (submit_jitter_seconds, default 15, server
sets min(60, active_attempts/10) for the quiz) so large classes spread their submits further.
Backend: add submit_jitter_seconds to student_quiz_take_api_view's response.
Tests (vitest, fake timers): backoff grows and is jittered; Retry-After is honoured; jitter value from the API is used.
```

---

# Band 2 — Stabilise and prepare for exam day

## Rank 8 · C2-2 Put a reverse proxy in front (fixes B6)

Caddy (automatic HTTPS) or nginx. It buffers slow clients so they don't occupy app threads, compresses responses, and serves the static bundle with long cache headers. It's also where you apply the `SECURE_PROXY_SSL_HEADER` change from P1-18.

**Prompt:**
```text
[preamble]
Read docker-compose.yml, Dockerfile, and quiz_system/settings.py (ALLOWED_HOSTS, CSRF_TRUSTED_ORIGINS, secure
cookie settings, TRUSTED_PROXY_HEADER usage in quiz_app/rate_limiting.py).
Task: add a Caddy service (image caddy:2) in docker-compose.yml with a Caddyfile that: terminates HTTPS for
${SITE_ADDRESS} (supports a plain-HTTP LAN mode via a variable), reverse-proxies to web:8000, enables
encode zstd gzip, sets Cache-Control: public, max-age=31536000, immutable on /static/* paths that carry a hash,
forwards X-Forwarded-For/Proto, sets request timeouts of 60 s, and serves /media/ from a read-only volume
(this also fixes P0-7 media). Stop publishing the web port to the host; only Caddy publishes 80/443.
Make settings trust X-Forwarded-Proto (SECURE_PROXY_SSL_HEADER) and set TRUSTED_PROXY_HEADER=X-Forwarded-For so
client IPs in the login throttle are real client IPs (important for P0-5). Document both modes in README/docs.
Verify: docker compose config; the login throttle sees different IPs for different clients (add a test using
the header with the setting on).
```

## Rank 9 · C2-3 Right-size Postgres and Redis on 1–2 GB (fixes B7)

Starting values for a 1 GB host (tune from the C0 measurements):

| Postgres setting | 1 GB | 2 GB |
|------------------|------|------|
| `shared_buffers` | 128MB | 256MB |
| `effective_cache_size` | 384MB | 1GB |
| `work_mem` | 4MB | 8MB |
| `maintenance_work_mem` | 32MB | 64MB |
| `max_connections` | 40 | 60 |
| `synchronous_commit` | **on** (keep; do not trade answers for speed) | on |

Redis: `maxmemory 64mb` (1 GB host) with `maxmemory-policy volatile-lru` (never evict keys without TTL), separate DB numbers for the throttle cache and sessions.
Add **1–2 GB swap** on the VPS and set container memory limits so one service can't starve the others.

**Prompt:**
```text
[preamble]
Read docker-compose.yml.
Task: give the db service `command: postgres -c shared_buffers=${PG_SHARED_BUFFERS:-128MB} -c
effective_cache_size=${PG_EFFECTIVE_CACHE:-384MB} -c work_mem=${PG_WORK_MEM:-4MB} -c
maintenance_work_mem=${PG_MAINT_MEM:-32MB} -c max_connections=${PG_MAX_CONNECTIONS:-40}
-c shared_preload_libraries=pg_stat_statements`, give redis `--maxmemory ${REDIS_MAXMEMORY:-64mb}
--maxmemory-policy volatile-lru`, and add deploy.resources.limits memory for web, db and redis driven by env
variables with defaults suited to a 1 GB host. Document in .env.example the values for 1 GB, 2 GB and 8 GB hosts
(table in the plan). Add a docs/DEPLOYMENT_VPS.md section on creating a swap file (fallocate, mkswap, swapon,
vm.swappiness=10). Keep every setting overridable.
```

## Rank 10 · C1-4 Remove the exam-start spike (fixes B5)

**Prompt:**
```text
[preamble]
Read student_quizzes_api_view, student_dashboard_api_view and student_quiz_detail_api_view in quiz_app/api_views.py
and Quiz.can_student_attempt / is_available in quiz_app/models.py.
Problem: per-quiz queries (attempt counts, class membership, questions.count()) make the quiz list cost ~6
queries per quiz, and every student hits it at exam start.
Task: compute the student's class once, annotate Count("questions") and the student's submitted/in-progress
attempt counts in the queryset (Subquery/Count with filter), and pass precomputed values into the status logic
so the list uses a constant number of queries regardless of quiz count. Also fix the status order (in_progress
before completed, see P0-8 in QuizApp_Fix_Plan.md). Add a short-lived cache (10 s, per student) only if it is
still slow after the query fix; never cache the take payload.
Tests: assertNumQueries is constant for 1 vs 20 quizzes; statuses unchanged.
```

## Rank 11 · C4-1 Exam-day runbook

**A week before:** run the C0 scenarios at 1.5× expected load on a copy of the production setup.
**The day before:** resize the VPS up for the exam window (see the table below), confirm backups, pre-create accounts, hand out passwords (P0-6).
**30–10 minutes before:** students log in and open the quiz page (don't start the attempt yet). This spreads the login hashing.
**During:** watch gunicorn access-log latency, `docker stats` memory, `db_activity` output, and the failed-save counter. Keep teachers off exports and imports.
**After:** let the finaliser run, then do grading, release results and export.
**Afterwards:** resize down.

| Expected concurrent students | Provision |
|------------------------------|-----------|
| ≤ 50 | 1 vCPU / 1 GB (with C1 and C2 done) |
| ≤ 100 | 2 vCPU / 2 GB |
| ≤ 250 | 2–4 vCPU / 4 GB, 2 web replicas |
| ≤ 500 | 4 vCPU / 8 GB, PgBouncer, RQ worker |
| > 500 | separate DB host, 3+ web replicas, CDN |

**Prompt:**
```text
[preamble]
Read docker-compose.yml, entrypoint.sh, quiz_system/settings.py and QuizApp_Concurrency_Scaling_Plan.md (C4-1).
Task: create docs/EXAM_DAY_RUNBOOK.md with the checklist from the plan (week before, day before, 30-10 minutes
before, during, after, afterwards) and the provisioning table; create scripts/preflight.sh printing PASS/FAIL for:
web, db and redis reachable (/readyz), migrations applied (manage.py migrate --check), finaliser service running,
free disk > 2 GB, free memory + swap above a threshold, gunicorn workers x threads within the RAM budget, DB
connections below 80% of max_connections, number of in-progress attempts, and backup age (< 24 h). Exit non-zero
if any check fails. Add a management command exam_status <quiz_id> printing live counts: in-progress, submitted,
pending grading, and unsynced (attempts with no save in the last 5 minutes).
Tests: exam_status counts on seeded data; preflight.sh passes shellcheck.
```

## Rank 12 · C4-4 Backups and recovery for exam days

- `pg_dump` (or WAL archiving) before each exam, and a tested restore command in the runbook.
- Keep `quiz_draft_<attemptId>` local drafts (already implemented) and the P0-2 finaliser, so a restart mid-exam doesn't lose answers or leave attempts unmarked.

**Prompt:**
```text
[preamble]
Read docker-compose.yml and the db service configuration.
Task: add scripts/backup_db.sh (pg_dump -Fc through `docker compose exec -T db`, timestamped file in ./backups/,
keep the last 14, non-zero exit on failure); scripts/restore_db.sh <file> (restores into a scratch database named
restore_check and prints table row counts; never touches the live database unless --live is passed with an
interactive confirmation); a `backup` service (compose profile "backup") or documented cron entry that runs
backup_db.sh nightly and before each exam; and a management command backup_check that fails if the newest backup
is older than 24 h or smaller than 50% of the previous one. Add backups/ to .gitignore. Document an off-box copy
step (rclone or scp). Test the restore on a seeded database and report the row counts.
```

## Rank 13 · C4-2 Teacher "extend time" and "pause" controls

When the system is overloaded, the fairest fix is more time. Deadlines are server-authoritative, so this is simple:
- Per-quiz **"Add N minutes for everyone in progress"** and per-attempt **"Add N minutes"**, stored as `time_extension_seconds` on the attempt and included in the deadline calculation.
- An audit entry for each extension.

**Prompt:**
```text
[preamble]
Read _attempt_deadline_at and the section helpers in quiz_app/api_views.py, QuizAttempt in quiz_app/models.py,
and frontend/src/features/teacher/QuizDetail.tsx.
Task: add QuizAttempt.time_extension_seconds (migration, default 0), include it in every deadline calculation
(attempt deadline and the expiry checks in take/save/section-submit/finaliser); add POST
/api/v1/teacher/quizzes/<id>/extend-time/ {minutes, attempt_ids?: []} (owner/admin only; if attempt_ids is
omitted, applies to all in-progress attempts of the quiz; minutes 1–120) that records who extended and when;
return the new deadline in the take API so the client timer updates on its next take/save response; add a
"Extend time" action on the quiz detail page with a confirmation. Tests: deadline includes the extension;
only in-progress attempts change; other teachers cannot extend; the finaliser respects extensions.
```

## Rank 14 · C1-5 Smooth the login burst (fixes B4)

**Options, cheapest first:**
1. **Stagger logins** (operations, see C4-1): students log in 10–15 minutes before the start.
2. **Long-lived exam sessions**: with C1-2 in place, a student logs in once.
3. **More cores** for hashing (workers scale with vCPU).
4. **Don't weaken the hasher.** Reducing PBKDF2 iterations is not recommended.

**Prompt (waiting-room style, optional):**
```text
[preamble]
Read the login view in quiz_app/views/auth.py and frontend/src/features/ (login lives in frontend/src/auth-core
or Django templates; check which).
Task: add a lightweight "queue-aware" login response: if the number of login requests in flight (tracked with a
Redis counter, TTL-protected) exceeds LOGIN_MAX_INFLIGHT (default 2 per worker), return 503 with Retry-After
(randomised 3–10 s) and the login page retries automatically with a visible "Many students are signing in,
retrying…" message. Never count in-flight requests for already-authenticated users. Make the limit env-driven and
disabled when LOGIN_MAX_INFLIGHT=0.
Tests: above the limit a login gets 503 + Retry-After; below it logs in; counter decrements on errors.
```

---

# Band 3 — Scale further (only if measurements require it)

## Rank 15 · C1-7 Keep teacher traffic from hurting exams (fixes B10, part 1)

Covered by **P1-7** (paginate results, remove N+1) and **P1-1/P1-8**. Add: cache the results list for 15 s per (quiz, page) key, and make exports run only when requested, never on page load.

**Prompt:**
```text
[preamble]
Read teacher_results_api_view, teacher_grading_api_view and the export view (quiz_app/api_views.py,
quiz_app/results_export_api.py) and QuizApp_Fix_Plan.md item P1-7 (pagination).
Task: after pagination is in place, cache the JSON of the results list for 15 seconds keyed by
(school, user role/id, quiz id, filters, page) using the default cache; include a per-quiz cache version stored in
the cache that is incremented whenever an attempt for that quiz is submitted, graded or its results released
(call bump_quiz_cache_version(quiz_id) from those flows via transaction.on_commit) so teachers never see stale
rows after grading. Never cache exports, the grading detail view, or anything for students. Make the TTL
env-configurable (RESULTS_CACHE_SECONDS, 0 disables).
Tests: the second identical request is served from cache (no extra queries beyond auth); grading a response
invalidates; different teachers/schools never share keys; TTL 0 disables caching.
```

## Rank 16 · C3-1 Grade asynchronously (fixes B8)

**Idea:** the submit request records `is_submitted=True` and the answers, enqueues grading, and returns immediately. The student's result page shows "Marking…" until `graded_at` is set (usually 1–3 s). This turns a submit burst from a request spike into a queue the worker drains steadily.

**Use:** RQ on the existing Redis (`django-rq`), one worker container.

**Prompt:**
```text
[preamble]
Read QuizAttempt.submit/calculate_score in quiz_app/models.py, _submit_attempt_safely in
quiz_app/views/student_quiz_management.py, the submit and result API views in quiz_app/api_views.py,
frontend/src/features/student/StudentQuizResult.tsx and StudentQuizTake.tsx.
Task: (1) add django-rq (requirements.txt) with a "default" queue on the existing Redis URL and a worker service
in docker-compose.yml (same image, command: python manage.py rqworker default); (2) split submit into
mark_submitted() (sets is_submitted, submitted_at, completed flags; fast) and grade_attempt(attempt_id) (idempotent;
select_for_update; computes scores; sets graded_at) and enqueue grade_attempt via transaction.on_commit;
(3) if Redis/RQ is unavailable fall back to grading inline so submissions never fail; (4) the result API returns
{"grading": "pending"} until graded and the React result page polls every 2 s (max 60 s) showing "Marking your
answers…"; (5) the finaliser command from P0-2 enqueues grading the same way; (6) the QuizAnalytics refresh from
C1-1 is enqueued once per quiz per minute from the worker, not from the request.
Tests: submit returns quickly and leaves the attempt "pending"; running the job produces the same scores as
before for every question type; running it twice is a no-op; fallback grades inline when enqueue raises.
```

## Rank 17 · C2-4 Isolate heavy teacher work (fixes B10, part 2)

Until a worker exists (C3-3), run a **second gunicorn process on another port** for `/api/v1/teacher/**/export*` and `/api/v1/**/import*` routes, routed by Caddy, so a slow export can't occupy exam threads. This takes one extra container with `--workers 1 --threads 2 --timeout 300`.

**Prompt:**
```text
[preamble]
Read quiz_app/urls.py (find the export and import routes: grep "export" and "import"), docker-compose.yml,
entrypoint.sh and the Caddyfile created in C2-2.
Task: add a second app service `web-heavy` (same image, gunicorn --worker-class gthread --workers 1 --threads 2
--timeout 300) and route only the export/import/bulk URL prefixes to it in the Caddyfile (match by path), while
everything else goes to `web`. Same environment and database. Make the service optional via a compose profile
"heavy", list the routed paths in one commented place in the Caddyfile, and document how to enable it.
Verify: `docker compose --profile heavy config` validates; a script or test shows an export request is served by
web-heavy (set an X-Served-By header per service from an env var).
```

## Rank 18 · C4-3 Backpressure and graceful degradation

- Under overload, **protect exam writes**: return `503` + `Retry-After` for non-exam read endpoints (dashboards, lists) when in-flight requests exceed a threshold; never shed `save` or `submit`.
- Clients already queue answers locally; P1-13 and C1-6 make them retry politely.
- Keep a **status banner** for teachers/admins: "Server busy: X saves/min, p95 Y ms" from the access log or `/readyz`.

**Prompt:**
```text
[preamble]
Read quiz_system/settings.py MIDDLEWARE, quiz_app/middleware.py, quiz_app/rate_limiting.py and the student API URL
patterns in quiz_app/urls.py.
Task: add LoadSheddingMiddleware (disabled unless LOAD_SHED_MAX_INFLIGHT > 0): track in-flight requests per
process with a thread-safe counter; above the limit respond 503 with Retry-After (random 2-8 s) for non-exam
endpoints (dashboards, lists, results, admin screens), but never for student save, take, submit and
section-submit endpoints, nor /healthz. Add GET /api/v1/admin/system-status/ (admin/superadmin) returning the
in-flight count, requests shed in the last 5 minutes, and recent p95 from a small in-memory ring buffer, and show
a banner on the admin and teacher dashboards while shedding is active. Env-driven and off by default.
Tests: above the limit a dashboard call gets 503 while a save call still succeeds; below the limit nothing
changes; the counter is decremented when a view raises.
```

## Rank 19 · C3-3 Background jobs for imports, exports and reports (fixes B10)

Move student/teacher/question imports and the large Excel export onto the RQ worker from C3-1. The request returns a job id; the UI polls and shows a download link. This also removes the gunicorn-timeout risk on large imports (P1-10).

**Prompt:**
```text
[preamble]
Prerequisite: C3-1 (a django-rq worker exists). Read the import code (import_students, import_teachers,
import_questions in quiz_app/services/), the Excel export in quiz_app/results_export_api.py, and the matching
frontend dialogs (StudentImportDialog.tsx, TeacherImportDialog.tsx, the question import UI, the results export button).
Task: add a BackgroundJob model (uuid id, school, user, kind, status queued/running/done/failed, progress 0-100,
result file under MEDIA_ROOT/jobs/, error text, created_at, finished_at) and endpoints POST /api/v1/jobs/
(kind + params; tenant and role checks), GET /api/v1/jobs/<id>/ (owner only) and GET /api/v1/jobs/<id>/download/.
Run the existing import/export functions inside rq jobs (keep a synchronous fallback if Redis is down and the input
is small). Update the dialogs and the export button to create a job and poll every 2 s with a progress bar and a
download link. Add a management command that deletes job files older than 24 h.
Tests: job lifecycle; users cannot read other users' or schools' jobs; a large import runs without a request
timeout; failures surface the error message.
```

## Rank 20 · C3-2 Connection pooling and a separate database host (fixes B11)

When app containers × workers × threads exceed ~50 connections, add **PgBouncer** in **transaction** pooling mode, and set `CONN_MAX_AGE=0` and `DISABLE_SERVER_SIDE_CURSORS=True` in Django. `select_for_update` inside `transaction.atomic()` works under transaction pooling; Django's per-request session state must not be relied on across requests (it isn't, today). Move Postgres to its own host or a managed service when the single VPS CPU is saturated.

**Prompt:**
```text
[preamble]
Read quiz_system/settings.py DATABASES and docker-compose.yml.
Task: add an optional pgbouncer service (profile "scale") in transaction pooling mode (pool_size from env,
default 20; max_client_conn 400) in front of Postgres, and env switches DB_PGBOUNCER=true that set
CONN_MAX_AGE=0 and DISABLE_SERVER_SIDE_CURSORS=True. Default behaviour must not change when the switch is off.
Document how to run migrations directly against Postgres (not through PgBouncer). Add a test that the settings
switch produces the expected DATABASES values.
```

## Rank 21 · C3-4 Horizontal scale: more app containers

The app is **stateless** once sessions are in Redis (C1-2) and media is on a shared volume or object storage. Run `docker compose up --scale web=3` behind Caddy (round-robin). Requirements:
- Sessions and cache in Redis (C1-2). Rate limits already use Redis.
- Uploaded media on shared storage (S3-compatible bucket via `django-storages`, or a shared volume).
- One-off tasks (migrate, collectstatic) run once, not on every replica: move them from `entrypoint.sh` to a `migrate` one-shot service.

**Prompt:**
```text
[preamble]
Read entrypoint.sh, docker-compose.yml, Dockerfile and quiz_system/settings.py (STATIC*, MEDIA*, CACHES, SESSION*).
Task: make web safe to run with `--scale web=N`: move `migrate` and `collectstatic` out of entrypoint.sh into a
one-shot `migrate` service that the web service depends on (condition: service_completed_successfully); keep a
RUN_MIGRATIONS_ON_START=true escape hatch for single-container setups; make the Caddy upstream use the compose
service name so DNS round-robins replicas; add an optional django-storages S3 configuration for media driven by
env variables (off by default). Document the scale-out recipe in docs/DEPLOYMENT_VPS.md.
Verify: docker compose config with and without the scale profile; two replicas share sessions (log in through
one, call an API through the other in a test using the Django test client with the shared cache).
```

## Rank 22 · C3-5 Serve the front-end bundle from a CDN or the proxy cache

The hashed Vite assets (`/static/react/assets/*`) are immutable. Cache them at Caddy (or a CDN) so 300 students don't each pull the bundle from Django at exam start. Check bundle size (`npm run build` output); split rarely used screens (admin, superadmin, charts) with `React.lazy` so the student exam route stays small.

**Prompt:**
```text
[preamble]
Read frontend/vite.config.ts, frontend/src/App.tsx (route definitions), frontend/package.json and the Dockerfile.
Task: (1) lazy-load route groups with React.lazy/Suspense so student, teacher, admin and superadmin code are
separate chunks (the student exam route must not pull admin code); (2) add rollupOptions.output.manualChunks for
react, react-router and lucide-react vendor chunks; (3) add `npm run size` that prints gzip size per chunk and fails
if the student entry chunk exceeds 250 kB gzip (budget configurable in package.json), and run it in CI;
(4) confirm hashed assets are served with Cache-Control immutable (see C2-2) and index.html with no-cache.
Tests: the vitest suite passes; a router test confirms lazy routes render a Suspense fallback.
Report before/after chunk sizes.
```

---

## 5. Expected gains per item (estimates, ranked)

| Rank | Item | Gain | Effort | Risk |
|------|------|------|--------|------|
| 1 | C0-1 | — | — | — |
| 2 | C0-2 | — | — | — |
| 3 | C1-1 | Submit bursts 3–10× faster at 100+ students | Medium | Low |
| 4 | C2-1 | Same RAM, 2–3× more concurrent slow clients | Tiny | Low |
| 5 | C1-2 | Removes one write per request | Small | Low (use cached_db) |
| 6 | C1-3 | 30–50 % less CPU per save | Medium | Medium (keep grading parity tests) |
| 7 | C1-6 | Prevents retry storms | Small | Low |
| 8 | C2-2 | Slow-client buffering, HTTPS, compression | Small | Low |
| 9 | C2-3 | Avoids swapping/OOM on 1–2 GB | Small | Low |
| 10 | C1-4 | Smaller exam-start spike | Small | Low |
| 11 | C4-1 | Predictable exam days | Small | Low |
| 12 | C4-4 | Recovery after a crash or bad deploy | Small | Low |
| 13 | C4-2 | Safety net when the system is slow | Small | Low |
| 14 | C1-5 | Smoother login burst | Small | Low |
| 15 | C1-7 | Teacher traffic cannot slow exams | Small | Low |
| 16 | C3-1 | Flattens submit bursts | Medium–Large | Medium |
| 17 | C2-4 | Heavy jobs isolated from exam threads | Small | Low |
| 18 | C4-3 | Degrades gracefully under overload | Medium | Medium |
| 19 | C3-3 | No request timeouts on imports/exports | Medium | Low |
| 20 | C3-2 | Required beyond ~50 DB connections | Small | Low–Medium |
| 21 | C3-4 | Near-linear app-tier scaling | Medium | Low once stateless |
| 22 | C3-5 | Smaller bundle, faster exam start | Small | Low |

## 6. Order of work and stop rule

1. Finish Rank 1, 3 and 6 of `QuizApp_Fix_Plan.md` (credentials, expired-attempt finaliser, login throttle).
2. Work through **Band 1** (Rank 1–7) here, re-measuring with the k6 test after each item.
3. Work through **Band 2** (Rank 8–14) before the first real exam.
4. **Stop** if the targets in C0-1 are met at your expected class size with 30 % headroom. Otherwise continue into **Band 3** in rank order.

## 7. Master prompt

```text
Repo: zamaani2/QuizApp_React. Read QuizApp_Concurrency_Scaling_Plan.md and QuizApp_Fix_Plan.md in the repo root.
Work through the ranked table in section 4 of the scaling plan in rank order, one item per branch/commit
(name: perf/<ID>-short-title). For each item: re-read the named files, confirm the bottleneck exists (skip and
report if not), implement the smallest change, add tests, run the backend and frontend suites, and record
before/after measurements (query counts, p95 latency from the k6 run) in loadtest/RESULTS.md.
Stop after each band and wait for my go-ahead. Stop and ask me before changing session handling (C1-2), async
grading (C3-1), database pooling (C3-2) or load shedding (C4-3). Never run load tests against production data.
```
