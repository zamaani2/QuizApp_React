# Phase 7 — Load and Resilience Test Plan (`QuizApp_React`)

**Target:** Validate `< 100` simultaneous students on the actual target host/staging environment.  
**Rule:** Never run this suite against production or real student data. Do not advertise 100-student capacity until every stage, integrity check, and resilience drill passes on the target hardware.

---

## 1. Endpoints and client timing contract (code-verified)

- **Login (`POST /login/`):** Fetch `GET /login/` first for `csrftoken`, then POST `application/x-www-form-urlencoded` (`username`, `password`) with `Accept: application/json`, `X-CSRFToken`, and `Referer`.
  - **Rate-limit caveat:** [settings.py](../quiz_system/settings.py#L319-L321) + [rate_limiting.py](../quiz_app/rate_limiting.py#L8-L52) enforce `AUTH_LOGIN_USER_LIMIT=8` and `AUTH_LOGIN_IP_LIMIT=300` per `AUTH_WINDOW_SECONDS=900` (15 minutes). When all virtual students originate from a single load-generator IP across multiple stages, stage cumulative logins can hit `429 RATE_LIMITED` after 300 logins in 15 minutes. Flush the test Redis cache between stages or raise `AUTH_LOGIN_IP_LIMIT` in the **non-production** test environment only if simulating distinct school networks (and test the real limit separately).
- **Exam list & detail:** `GET /api/v1/student/quizzes/`, `GET /api/v1/student/quizzes/<quiz_id>/`.
- **Quiz start (`POST /api/v1/student/quizzes/<quiz_id>/start/`):** Body `{"password": ""}`; returns `attempt_id`.
- **Question load (`GET /api/v1/student/attempts/<attempt_id>/take/`):** Returns `questions[]`, choices, and deadline metadata.
- **Autosave (`POST /api/v1/student/attempts/<attempt_id>/save/`):**
  - Body: `{"question_id": <int>, "client_sequence": <int >= 1>, "choice_id" | "choice_ids" | "text_answer"}`.
  - [StudentQuizTake.tsx](../frontend/src/features/student/StudentQuizTake.tsx#L792-L810) sends choice selections immediately and debounces text edits by **1,500 ms**.
  - [StudentSaveQueue.ts](../frontend/src/features/student/StudentSaveQueue.ts#L4) retries transient errors with `[1, 2, 4, 8, 15]`s backoff and 20 s request timeout ([client.ts](../frontend/src/api/client.ts#L17)).
- **Submit (`POST /api/v1/student/attempts/<attempt_id>/submit/`):** Body `{}`. Client time-up auto-submit jitters randomly across `0–15 s` ([StudentQuizTake.tsx](../frontend/src/features/student/StudentQuizTake.tsx#L695)).
- **Student & teacher results:** `GET /api/v1/student/attempts/<attempt_id>/result/` and `GET /api/v1/teacher/results/?quiz_id=<quiz_id>` (which also triggers `finalise_expired_for_quiz`).
- **Finaliser worker:** `python manage.py finalise_expired_attempts --heartbeat-file /tmp/finaliser-heartbeat` every 60 s (`--grace-seconds 30`).

---

## 2. Seed isolated test data (non-production only)

`seed_load_test` refuses to run when `DEBUG=False` unless `--i-know-this-is-a-test-db` is passed, and restricts mutations to `school_code` starting with `LOADTEST-`.

Inside a staging/non-production container:

```bash
docker compose exec -T web python manage.py seed_load_test \
  --i-know-this-is-a-test-db \
  --students 100 \
  --questions 40 \
  --time-limit 60 \
  --seed-expired 10 \
  --csv-out /tmp/loadtest-students.csv
docker cp quiz_app_react-web-1:/tmp/loadtest-students.csv loadtest/students.csv
```

*(Never commit `loadtest/students.csv`.)*

---

## 3. Staged test sequence (`10 → 25 → 50 → 75 → 100` virtual students)

Advance to the next VU stage **only** when the previous stage meets all latency, error, resource, and answer-integrity targets.

### Stage A — Login burst
```bash
python loadtest/run_loadtest.py \
  --base-url https://<staging-host> \
  --csv loadtest/students.csv \
  --scenario login_burst \
  --vus 25 \
  --report-json loadtest/report-login-25.json
```

### Stage B — Simultaneous start, paced autosave, teacher polling, & jittered submit
```bash
python loadtest/run_loadtest.py \
  --base-url https://<staging-host> \
  --csv loadtest/students.csv \
  --scenario exam_flow \
  --vus 50 \
  --sync-start \
  --save-interval-seconds 30 \
  --submit-jitter-seconds 15 \
  --teacher-username loadtest_01_teacher \
  --teacher-pollers 5 \
  --report-json loadtest/report-exam-50.json
```
*(Or with k6: `BASE_URL=https://<staging-host> SCENARIO=steady_exam VUS=50 DURATION=10m k6 run loadtest/k6-exam.js`.)*

### Stage C — Network loss & retry recovery + stale sequence check
```bash
python loadtest/run_loadtest.py \
  --base-url https://<staging-host> \
  --csv loadtest/students.csv \
  --scenario network_retry \
  --vus 25 \
  --max-questions 10 \
  --save-interval-seconds 2 \
  --report-json loadtest/report-retry-25.json
```

### Stage D — Simultaneous end-of-exam submit burst
```bash
python loadtest/run_loadtest.py \
  --base-url https://<staging-host> \
  --csv loadtest/students.csv \
  --scenario submit_burst \
  --vus 100 \
  --sync-start \
  --submit-jitter-seconds 15 \
  --report-json loadtest/report-submit-100.json
```

### Stage E — Non-production service interruption drills (during active `soak`)
Start a `soak` run (`--scenario soak --vus 50 --duration-seconds 1800 --save-interval-seconds 20`), then trigger one interruption at a time and record recovery time + error counts:
1. **Redis restart:** `docker compose restart redis` — verify rate-limiter/cache recovery without crashed workers.
2. **Web restart:** `docker compose restart web` — verify in-flight saves recover via client retry backoff (`[1, 2, 4, 8, 15]` s) without lost answers.
3. **Database restart/reconnect:** `docker compose restart db` — verify Gunicorn/Django reconnects cleanly and queued saves succeed once Postgres returns.
4. **Finaliser expired-attempt sweep:** Verify the `--seed-expired 10` attempts are finalised within one polling cycle + 30 s grace (`--verify-integrity` reports `overdue_unsubmitted_past_grace == 0`).

---

## 4. Telemetry and integrity verification

Collect host/container/DB/Redis metrics during each stage:

```bash
# Container CPU, RAM, and block I/O
docker stats --no-stream

# PostgreSQL connection states and longest-running queries
docker compose exec -T db sh -c 'psql -U "$POSTGRES_ADMIN_USER" -d "$POSTGRES_DB" -c "SELECT state, count(*) FROM pg_stat_activity GROUP BY state;"'
docker compose exec -T db sh -c 'psql -U "$POSTGRES_ADMIN_USER" -d "$POSTGRES_DB" -c "SELECT pid, now() - query_start AS duration, state, left(query, 120) FROM pg_stat_activity WHERE state <> '\''idle'\'' ORDER BY duration DESC LIMIT 10;"'

# Redis memory and keys
docker compose exec -T redis redis-cli INFO memory | grep -E "used_memory_human|maxmemory_human"

# Finaliser logs and heartbeat
docker compose logs --tail 20 finaliser
```

Verify zero lost answers, zero duplicate attempts, and zero overdue unsubmitted attempts after each run:

```bash
docker compose exec -T web python manage.py seed_load_test \
  --i-know-this-is-a-test-db \
  --verify-integrity
```

Clean up isolated load-test data when finished:

```bash
docker compose exec -T web python manage.py seed_load_test \
  --i-know-this-is-a-test-db \
  --cleanup
```

---

## 5. Pass / release gate targets

| Metric | Target |
|---|---|
| `login_post` p95 | `< 5,000 ms` |
| `quiz_save` p95 | `< 500 ms` |
| `quiz_submit` p95 | `< 3,000 ms` (`< 8,000 ms` worst case) |
| HTTP `5xx` / lost answers / duplicate attempts | `0` (`http_req_failed < 0.5%`, `0` lost answers after retries) |
| `verify-integrity` | `duplicate_student_quiz_attempts == 0`, `ungraded_submitted_attempts == 0`, `overdue_unsubmitted_past_grace == 0` |
| Host RAM / sustained CPU | `< 85%` RAM (no OOM kills), `< 90%` sustained CPU |
| Backup & rollback | Proven on target environment before exam day |

---

## 6. Run log template

| Date | Target / Specs | Stage (`VUs`) | Scenario | Login / Start / Save / Submit OK | Save p50/p95/p99 | Submit p50/p95/p99 | Errors / Timeouts | CPU / RAM / DB Conns / Finaliser Lag | Integrity Check |
|---|---|---|---|---|---|---|---|---|---|
| YYYY-MM-DD | e.g. 2 vCPU / 4 GB VPS | 10 / 25 / 50 / 75 / 100 | `exam_flow` | | | | | | |
