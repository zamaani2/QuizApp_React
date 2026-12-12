# Portable Deployment Implementation Plan — Deep Audit Reconciliation

## QuizApp_React — Local Docker hosting at https://quizapp.bid

**Repository:** `zamaani2/QuizApp_React`  
**Branch:** `main`  
**Audited HEAD:** `98e0c73f08f9ec724a76d073988917672bfd8f8a`  
**Audit date:** 2026-12-09  
**Primary target:** Local Docker host  
**Public address:** `https://quizapp.bid`  
**Scope:** Deployment, hosting, security configuration and operations. Do not redesign application business logic, grading, authentication/RBAC or student workflows unless a specific deployment security issue requires a narrowly scoped fix.

> This is the authoritative deployment plan. It supersedes older deployment-plan statuses and prompts that ask Copilot to recreate already implemented Docker/Compose infrastructure. The detailed evidence and findings are in `docs/DEPLOYMENT_AUDIT_2026-12-09.md`.

---

## 1. Executive status

The repository was reviewed at the current main-branch HEAD. The user confirms that QuizApp is now reachable using `quizapp.bid`. Therefore, the old status “hostname not configured” and the earlier failed HTTPS handshake observation are stale; do not repeat them as current failures.

| Workstream | Current status | Evidence / remaining gate |
|---|---|---|
| React + Django single image | Implemented | Multi-stage Dockerfile builds frontend and copies assets into Django image |
| PostgreSQL, Redis, finaliser | Implemented | Compose services and private network |
| Separate DB roles and one-shot migration | Implemented | `db-roles` and `migrate` services |
| Environment contract | Implemented | `.env.example`, Compose and Django settings |
| Local-only origin binding | Implemented by default | `APP_BIND_ADDRESS=127.0.0.1`; public access should be through Tunnel |
| Cloudflare Tunnel Compose profile | Implemented | Optional `cloudflared` profile routes to `http://web:8000` |
| Domain ownership / hostname | User-confirmed complete | User reports purchased Cloudflare domain and working access at `quizapp.bid` |
| Live HTTPS and app access | User-confirmed working | Still run repeatable external acceptance tests and record evidence |
| Exact production env values | Must verify on running host | Do not infer private `.env` contents from repository |
| Cloudflare visitor IP / rate limiter | **Code change required — high priority** | Settings allow only X-Forwarded-For; no CF-Connecting-IP support |
| Tunnel token fail-fast validation | Outstanding hardening | Compose defaults missing token to empty string |
| End-to-end student workflow tests through domain | Not evidenced by static audit | Verify login, CSRF, quiz save/resume/submit, results and media |
| DB + media backup restore rehearsal | Not evidenced | Separate restore drill required |
| Host monitoring / recovery | Partially documented | Rehearse restart, power/network recovery and backups |
| Load and resilience test | Not evidenced | Test on actual local host before relying on exam capacity |
| VPS / Railway / Render | Future portability | Not a prerequisite for the current local-host milestone |

**Readiness estimate:** do not carry forward the previous 55% as a measured code-completion score. The hostname milestone is now user-confirmed, but operational readiness still depends on the unverified runtime, rate-limit fix, backup/restore, external workflow and resilience tests. A single percentage would be misleading until those checks are evidenced.

## 2. Current architecture — preserve it

Verified in current repository files:

- `Dockerfile`: Node 20 build stage plus Python 3.12 Django runtime. React is bundled into the Django image; do not add a separate React container.
- `docker-compose.yml`: `web`, `db`, `redis`, `finaliser`, one-shot `db-roles` and `migrate`, plus optional `cloudflared`.
- PostgreSQL 16 persists in `postgres_data`.
- Filesystem uploads persist in `media_data:/app/media`.
- Redis 7 is private, used as cache, and has no persistence volume.
- `web` host port defaults to `127.0.0.1`; PostgreSQL and Redis have no published host ports.
- Cloudflare profile routes the Tunnel connector to `http://web:8000` over the Compose network.
- `entrypoint.sh` runs `collectstatic` and Gunicorn. It does **not** run migrations. The one-shot `migrate` service applies migrations after role bootstrap.
- Production Django validation checks DEBUG, secret-key length, allowed hosts, HTTPS canonical URL/CSRF origins, secure cookies and proxy SSL configuration.
- Filesystem media authorization route and S3-compatible storage configuration are present. A live S3 provider and media recovery path have not been verified.
- VPS Compose override and Caddy configuration exist. Railway and Render deployment guides exist; keep them as portability documentation, not as work required for local hosting.

Do not repeat implementation of these existing components. Modify only verified gaps.

## 3. Phase A — Baseline and local runtime verification

**Repository implementation: COMPLETE. Runtime verification: PARTIAL.**

- [x] Multi-stage React/Django image.
- [x] PostgreSQL, Redis and finaliser services.
- [x] Separate administrator, migration and runtime DB roles.
- [x] One-shot role bootstrap and migration service.
- [x] Environment contract and ignored `.env`.
- [x] Production configuration validation.
- [x] Loopback-only default host port.
- [x] Optional Cloudflare Tunnel profile.
- [x] Persistent PostgreSQL and media volumes.
- [x] Docker log rotation and service health checks.
- [x] On the actual host, run Compose config validation and inspect service health.
- [ ] Confirm existing database volume is retained and a verified backup exists before any rebuild/upgrade.

**Commands (PowerShell, repository root):**

```powershell
docker compose config --quiet
docker compose --profile cloudflare config --quiet
docker compose ps
```

Do not paste full `docker compose config` output into chat; interpolated secrets may appear. Never use `docker compose down -v` as routine maintenance because it deletes named volumes.

> **Host verification (2026-12-10):** `docker compose config --quiet` and `docker compose --profile cloudflare config --quiet` exited `0`; `db`, `redis`, `web`, and `finaliser` are `Up (healthy)`, `cloudflared` is `Up`, `db-roles` and `migrate` exited `0`, `manage.py check` reported no issues, `pg_isready` and `redis-cli ping` succeeded, and `quiz_app_react_postgres_data` / `quiz_app_react_media_data` volumes are present. Confirmed backup creation/verification remains pending before any rebuild/upgrade.

## 4. Phase B — Domain and Cloudflare Tunnel

**Status: USER-CONFIRMED WORKING; formal acceptance evidence still to record.**

The user reports that the Cloudflare-purchased domain `quizapp.bid` connects to QuizApp. Treat this as the active public hostname.

Expected production values (set privately in the local ignored `.env`, not committed):

```dotenv
DEPLOYMENT_ENV=production
DEBUG_DOCKER=False
ALLOWED_HOSTS=quizapp.bid
CSRF_TRUSTED_ORIGINS=https://quizapp.bid
SITE_URL=https://quizapp.bid
SESSION_COOKIE_SECURE=True
CSRF_COOKIE_SECURE=True
SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https
APP_BIND_ADDRESS=127.0.0.1
PORT=8000
```

Add `TRUSTED_PROXY_HEADER` only after Phase C is implemented and the real Tunnel header has been verified.

**Acceptance checks:**
- [ ] From a device outside the local Wi-Fi/LAN, `https://quizapp.bid` loads successfully.
- [x] Certificate is valid and browser reports HTTPS without warnings.
- [x] HTTP redirects to HTTPS without redirect loops.
- [x] The exact hostname is present in `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` and `SITE_URL`.
- [x] Cloudflare Tunnel connector is connected and its published hostname route points to `http://web:8000`.
- [x] Origin is not publicly reachable by bypassing Cloudflare. Keep the host binding loopback-only; do not expose port 8000 to the internet.
- [x] PostgreSQL and Redis remain private.
- [x] If Cloudflare Access/WAF rules are enabled, they do not block student traffic, API requests or required assets.

The previous audit document recorded a failed TLS handshake during an earlier check. That observation is superseded by the user's newer report that the domain now connects. Re-test and record the current result rather than treating the old failure as current.

> **Verification (2026-12-10):** `quizapp.bid` resolved to Cloudflare (`172.67.221.219`) with a valid `TLSv1.3` Let's Encrypt certificate (`notAfter: Mar 9 10:23:19 2027 GMT`). `http://quizapp.bid/` redirected `301` → `https://quizapp.bid/`; with a browser `User-Agent`, `https://quizapp.bid/` returned `200`, `/static/react/assets/auth-core.css` returned `200`, `/login/` returned `302`, and `/api/v1/student/quizzes/` returned Django's `401` JSON (`UNAUTHORIZED`) without Cloudflare Access/WAF interception (note: bare `Python-urllib/3.12` UA received Cloudflare `403 error code: 1010` Browser Integrity Check). Inside `web`, `DEPLOYMENT_ENV=production`, `DEBUG=False`, `ALLOWED_HOSTS=['quizapp.bid']`, `CSRF_TRUSTED_ORIGINS=['https://quizapp.bid']`, `SITE_URL='https://quizapp.bid'`, `SESSION_COOKIE_SECURE=True`, `CSRF_COOKIE_SECURE=True`, `SECURE_PROXY_SSL_HEADER=('HTTP_X_FORWARDED_PROTO', 'https')`, and `TRUSTED_PROXY_HEADER=''`. `cloudflared` registered 4 QUIC connections with ingress `quizapp.bid` → `http://web:8000`, and host port `8000` is bound solely to `127.0.0.1` (`5432`/`6379` unpublished). Off-LAN external-device verification remains unchecked until tested from outside the local network.

## 5. Phase C — Cloudflare visitor IP and authentication rate limiting

**Status: CODE IMPLEMENTED & UNIT-TESTED; LIVE TUNNEL HEADER VERIFICATION PENDING.**

### Verified code gap

- `quiz_system/settings.py` validates production `TRUSTED_PROXY_HEADER` and currently accepts only `HTTP_X_FORWARDED_FOR` when configured.
- `quiz_app/rate_limiting.py:get_client_ip()` reads the configured header's first comma-separated value, validates it with Python's `ipaddress`, then falls back to `REMOTE_ADDR`.
- Cloudflare Tunnel's origin connection is made by the `cloudflared` connector. If no supported visitor-IP header is configured, the rate limiter can see the connector/origin address instead of the actual visitor.
- Existing `quiz_app/test_deployment_settings.py` tests production settings validation but does not establish that Cloudflare's visitor IP is correctly attributed through the live Tunnel.

**Potential impact:** Multiple students can share one IP-based login throttle bucket, causing incorrect rate-limit behaviour. Do not assume this is fixed merely because the site loads.

### Required code change

Support Cloudflare's `HTTP_CF_CONNECTING_IP` as an explicit, narrowly allowlisted option while preserving `HTTP_X_FORWARDED_FOR` only for other trusted proxy deployments. For `CF-Connecting-IP`, parse one valid IPv4 or IPv6 address; do not accept a comma-separated chain. Keep safe fallback to `REMOTE_ADDR` for missing or malformed values. Do not change rate-limit thresholds or authentication/business logic.

**GitHub Copilot prompt:**

```text
Make a narrow deployment-security change only. Inspect quiz_system/settings.py, quiz_app/rate_limiting.py and the existing tests.

1. Add HTTP_CF_CONNECTING_IP as an explicit allowed TRUSTED_PROXY_HEADER option for Cloudflare Tunnel deployments, preserving HTTP_X_FORWARDED_FOR for other trusted proxy deployments.
2. Reject all other configured proxy header names in production.
3. For HTTP_CF_CONNECTING_IP, parse exactly one valid IPv4 or IPv6 address using ipaddress.ip_address. Do not accept comma-separated values, arbitrary forwarded chains, hostnames or malformed values.
4. For missing/invalid values, safely fall back to REMOTE_ADDR (or "unknown" if REMOTE_ADDR is absent).
5. Keep existing rate-limit thresholds, cache keys, authentication flows and business logic unchanged.
6. Add focused tests for IPv4, IPv6, missing header, malformed header, comma-separated header, REMOTE_ADDR fallback, and settings allowlist acceptance/rejection.
7. Add a test proving different trusted CF-Connecting-IP values produce different IP rate-limit identities.
8. Do not claim the real Tunnel header is verified by unit tests. Document a manual live-Tunnel verification step and ensure the origin cannot be reached directly by untrusted clients.
Run the focused tests and the full Django test suite; report exact commands and results.
```

**Acceptance:**
- [x] Production accepts `HTTP_CF_CONNECTING_IP` and rejects arbitrary header names.
- [x] IPv4 and IPv6 tests pass.
- [x] Missing, malformed and comma-separated CF header tests safely fall back.
- [x] Different client IPs map to distinct rate-limit identities.
- [x] Existing rate-limit limits and login behaviour remain unchanged.
- [ ] Live request through `quizapp.bid` confirms the expected CF header reaches Django.
- [x] Origin remains inaccessible directly from public internet.

Only after code and live-header verification, configure:

```dotenv
TRUSTED_PROXY_HEADER=HTTP_CF_CONNECTING_IP
```

Do not set this value before the code change.

## 6. Phase D — Cloudflare token fail-fast hardening

**Status: COMPLETE (2026-12-10).**

Current Compose uses:

```yaml
TUNNEL_TOKEN: ${CLOUDFLARE_TUNNEL_TOKEN:-}
```

This allows an empty token during Compose interpolation. Add a preflight that fails clearly before starting the Cloudflare profile when the token is missing/blank. Keep Cloudflare optional; normal local Compose must still work without the token. Never print the token in error messages or logs.

**Copilot prompt:**

```text
Inspect docker-compose.yml, .env.example and local setup documentation. Add a safe fail-fast preflight for the optional Cloudflare profile. If CLOUDFLARE_TUNNEL_TOKEN is missing or blank, stop with a clear message that names the variable but never prints its value. Normal local Compose without the Cloudflare profile must continue to work. Do not change app services, secrets, or business logic. Add reproducible checks for token-present and token-absent cases. Ensure .env remains ignored and never enters the image or repository.
```

**Acceptance:** local Compose works without Cloudflare; Cloudflare profile refuses a blank token before entering a restart loop; no secret appears in output, logs or Git.

> **Implementation & verification (2026-12-10):** Added one-shot `cloudflared-preflight` (`profiles: ["cloudflare"]`, `restart: "no"`, `redis:7-alpine`) in `docker-compose.yml` with `cloudflared` depending on `condition: service_completed_successfully`. Normal Compose (`docker compose config --quiet`, `config --services`) with blank `CLOUDFLARE_TUNNEL_TOKEN` passed without starting tunnel services; `--profile cloudflare` rejected both blank and whitespace-only tokens (`exit 1`, naming `CLOUDFLARE_TUNNEL_TOKEN` without printing any value), passed (`exit 0`, zero token output) when populated, and `python manage.py test --noinput quiz_app.test_deployment_settings` passed `12/12` tests. `.env` remains ignored (`git ls-files .env .env.*` → `.env.example` only).

## 7. Phase E — Public application acceptance testing

**Status: PARTIAL (read-only edge/log checks run from host; off-LAN & authenticated workflow checks pending).**

Run from a device outside the host LAN, using `https://quizapp.bid`. Use test accounts and non-production exam data.

- [ ] Landing/login page and static React assets load.
- [ ] Student, teacher, administrator and super-administrator login/logout work as expected.
- [ ] CSRF-protected POST/PUT actions succeed.
- [ ] Student can open a quiz, navigate questions, save answers, reload/resume and submit.
- [ ] Submission is not duplicated and responses/results remain correct.
- [ ] Finaliser processes expired attempts.
- [ ] Teacher/admin workflows required for an exam work.
- [ ] Authorized profile/school/question media works; unauthorized media remains denied (expected 404 behaviour).
- [ ] Password reset/email flows work if enabled.
- [ ] Browser console and server logs show no persistent application errors.
- [ ] Direct origin bypass fails while public domain works.

The Compose web health check is TCP liveness only. It does not prove HTTPS, CSRF, database/Redis operation, media authorization or a complete student workflow.

> **Host-side read-only observations (2026-12-10):** Via `https://quizapp.bid` (with browser `User-Agent`), `/` and `/app/` returned `200` and their referenced `auth-core.css` and `auth-core.js` assets returned `200`; unauthenticated `/media/nonexistent-phase-e-check.png` returned `404`; direct LAN connection to port `8000` (`10.110.132.53:8000`) was refused (`10035`) while public HTTPS worked. Recent `web` logs show `Password reset email delivery failed (error_type=ConnectionRefusedError)` (SMTP is not reachable/configured on the current host), and `finaliser` logs show normal periodic checks (`Checked 0 unsubmitted attempt(s)`). Note: the live `web` container is still running the pre-Phase-C/D image until rebuilt after a verified DB backup. Outside-LAN device testing, multi-role login/CSRF, full quiz workflow, authorized media, and browser-console checks remain pending non-production test accounts and external-device execution.

## 8. Phase F — Backup and restore

**Status: ISOLATED RESTORE DRILL VERIFIED; OFF-HOST RETENTION & SCHEDULED ALERTS PENDING.**

- [ ] Back up PostgreSQL with encryption and off-host retention.
- [x] Back up `media_data` separately, or verify private object storage backup/versioning.
- [x] Restore PostgreSQL and media into an isolated environment.
- [x] Verify schools, users, quizzes, attempts, responses, results and representative media.
- [x] Record recovery time and any missing data.
- [ ] Schedule backup-age and backup-failure alerts.

A PostgreSQL dump does not include the filesystem media volume. Never test a restore over the live school database or production media bucket.

> **Restore drill (2026-12-10):** Took a read-only `pg_dump -Fc` (`239,552` bytes) and `media_data` archive (`123,605` bytes) from the running stack, verified `age` encryption (`239,800` bytes) and decryption (`SHA256_MATCH=True`), and restored into an isolated Compose project (`quizapp_phasef_restore`, removed afterward). Total recovery time was `172.41s` (including image build). Live and restored aggregate counts matched identically with zero missing data (`schools=1`, `users=96`, `quizzes=0`, `attempts=0`, `submitted=0`, `scored=0`, `responses=0`, `media_files=1`, `media_bytes=123551`, `rep_media_ok=True`, `HTTP / -> 200`). Persistent off-host backup retention and automated backup-age/failure alerts remain pending operator setup.

## 9. Phase G — Local host reliability and exam-day operations

**Status: RUNBOOK CREATED & HOST AUDITED; HARDWARE/REHEARSAL ITEMS PENDING.**

- [ ] Reserve stable LAN address for the host.
- [ ] Prefer wired Ethernet.
- [ ] Provide UPS/reliable power and automatic recovery after power interruption.
- [ ] Configure Docker Engine/Desktop to start after reboot.
- [ ] Rehearse host restart and confirm Compose services recover.
- [ ] Rehearse router/ISP interruption and Tunnel reconnection.
- [ ] Monitor disk space, memory, database health, backup age and Tunnel connectivity.
- [x] Prepare an exam-day operator runbook with contact/escalation steps.
- [ ] Confirm the host can remain powered and online for the entire examination window.

A stable domain and Tunnel do not make a local computer, power supply, router or ISP highly available.

> **Host inspection (2026-12-10):** Created [docs/EXAM_DAY_RUNBOOK.md](docs/EXAM_DAY_RUNBOOK.md). Observed current host state: connected via `Wi-Fi` (`72.2 Mbps`, DHCP `10.110.132.53`) with `Ethernet` disconnected; AC sleep disabled (`STANDBYIDLE` AC = `0x0`, DC = `30m`); `Docker Desktop` present in user `HKCU\...\Run` (triggers after user sign-in, whereas `com.docker.service` is `Manual`); `C:` has `24.8 GB` free (`206.83 GB` used); host RAM is `11.79 GB` (`1.17 GB` free) and Docker/WSL2 container limit is `1.814 GiB` (~`360 MiB` used across the 5 containers at idle). Wired Ethernet, router IP reservation, UPS/AC-restore, unattended reboot auto-start, and restart/ISP-drop rehearsals remain pending operator action.

## 10. Phase H — Load and resilience tests

**Status: STAGED & RESTART TESTS EXECUTED ON HOST (ISOLATED STACK); 100-STUDENT GATE NOT PASSED ON 3 SYNC WORKERS.**

Use non-production data and realistic student workflow scripts, not only homepage GET requests. Test staged concurrency (10, 25, 50, 75, 100 students) and measure p50/p95/p99 latency, HTTP errors, autosave/submit integrity, CPU, RAM, disk I/O, DB connections, Redis, and finaliser lag. Test short network interruptions and host restart.

Do not claim capacity until the actual host has passed the test with correctness and resource headroom. Never run load tests against live exam data.

> **Measured host results (`quizapp_phaseh_load`, isolated Compose stack with `WEB_CONCURRENCY=3` sync workers, `1.814 GiB` WSL2 cap, `2026-12-10`–`2026-12-12`):**
> - **10 VUs (`exam_flow`, 8 q/student, 1.5s save interval, 2 teacher pollers):** `0` HTTP errors, `80/80` saved responses, `10/10` expired attempts finalised, `0` duplicates; `login_post` p50/p95 `1820/3148 ms`, `quiz_save` p50/p95/p99 `75.6/465.0/718.8 ms`, `quiz_submit` p50/p95 `84.1/217.9 ms`; `web` `177.7%` CPU / `295.8 MiB` RAM. Meets `< 500 ms` save p95 and `< 3 s` submit p95 targets.
> - **25 VUs (`exam_flow`, 6 q/student, 1.5s save interval, 2 teacher pollers):** `0` errors, `150/150` saves, `25/25` submits; `login_post` p95 `5274 ms`, `quiz_save` p50/p95 `870.2/2136.3 ms`, `quiz_submit` p95 `226.1 ms`, `teacher_results` p95 `4169 ms`; `web` `146.8%` CPU / `294.3 MiB` RAM.
> - **50 VUs (`exam_flow`, 10s login stagger, sync-start, 4 q/student, 15s save interval, 15s submit jitter):** `0` errors, `200/200` saves, `50/50` submits; `login_post` p95 `1728 ms`, `quiz_start` p95 `6616 ms`, `quiz_save` p50/p95 `76.1/2265.4 ms`, `quiz_submit` p95 `160.3 ms`; `web` `301.3 MiB`, `db` `36.3%` CPU / `32.1 MiB`.
> - **75 VUs (`exam_flow`, 15s login stagger, sync-start, 3 q/student, 12s save interval):** `0` errors, `225/225` saves, `75/75` submits; `quiz_start` p95 `6921 ms`, `quiz_save` p50/p95 `87.8/3799.2 ms`, `quiz_submit` p95 `277.4 ms`; `web` `302.4 MiB`, `db` `79.4%` CPU / `38.9 MiB`, `pg_stat_activity` active `2` / idle-in-tx `1`.
> - **100 VUs (`exam_flow`, 20s login stagger, sync-start, 3 q/student, 15s save interval):** `0` `4xx`/`5xx`, `300/300` saves (`p50/p95` `112.6/5992.9 ms`), `100/100` submits (`p50/p95` `4302/18690 ms`), `97/100` `quiz_result` OK (**3** `20s` client timeouts), `db` CPU **`119.1%`**, `0` duplicate/ungraded attempts. In a synchronized 100-VU `submit_burst` (`--sync-start`), `quiz_list` (`16` timeouts), `quiz_detail` (`100` timeouts), and `quiz_start` (`100` timeouts) saturated the 3 sync workers past the `20s` timeout.
> - **Resilience drills (`15` VUs active `exam_flow`):** `redis` restart (`0.54s`) → `15/15` submitted, `90/90` saves, `0` retries/lost answers; `db` restart (`0.89s`) → `7` transient `5xx` recovered via retry (`15/15` submitted, `90/90` saves); `web` restart (`3.81s` + ~15s `collectstatic` startup) → `27` save retries recovered all `54/54` responses on active takers, while `6/15` in-flight `GET /take/` requests timed out before Gunicorn bound port `8000`.
> - **Conclusion:** Do **not** claim 100-student capacity on the current 3-worker `sync` configuration; apply `QuizApp_Concurrency_Scaling_Plan.md` (`gthread` workers, decoupling `QuizAnalytics`, `cached_db` sessions, pre-built `collectstatic`, and client retry on `take`/`start`) and run a full-exam soak test + host reboot rehearsal before re-testing 100 VUs.

## 11. Phase I — Preserve future portability

**Status: DOCUMENTATION PRESENT; NOT CURRENT MILESTONE.**

The repository already contains a VPS Compose override/Caddy configuration and Railway/Render guides. Keep the local Compose stack as the current deployment path. Do not introduce provider-specific assumptions into core Django settings. When moving later, preserve the same image, environment contract, migrations, persistent media strategy, backups and HTTPS/proxy validation.

## 12. Documentation reconciliation

- This file is the authoritative task plan.
- `docs/DEPLOYMENT_AUDIT_2026-12-09.md` records the source evidence and findings from the current audit.
- `docs/LOCAL_DOCKER_SETUP.md` and `docs/DEPLOYMENT_CONFIGURATION.md` remain useful operator guides, but update their Cloudflare client-IP note after Phase C is implemented.
- `docs/HOSTNAME_CONFIGURATION.md` is a legacy LAN-hostname guide. It contains older `runserver 0.0.0.0` examples; do not use those as public-production instructions. For the current deployment, use the Cloudflare Tunnel and this plan.
- `docs/LOCAL_STABLE_HOSTNAME_AUDIT.md` contains the previous audit snapshot. Its older “hostname not configured” / TLS failure statements are historical and are superseded by the user's current confirmation that `quizapp.bid` connects. Refer to the new dated audit for current repo findings.

## 13. Definition of done — local stable-host deployment

The local deployment is ready for real exam use only when all of these are evidenced:

1. `https://quizapp.bid` works externally with valid HTTPS.
2. The origin cannot be accessed directly from the public internet; DB and Redis remain private.
3. Production environment values are correct and secrets are private.
4. Cloudflare visitor IP is correctly handled by tested code and verified through the live Tunnel.
5. Blank Tunnel tokens fail safely before connector startup.
6. Student and staff workflows pass through the public domain.
7. PostgreSQL and uploaded media have successful isolated restore drills.
8. Host restart, power/network recovery and monitoring have been rehearsed.
9. Realistic staged load/resilience tests pass on the actual host.
10. An exam-day runbook and responsible operator are in place.

**Next recommended implementation order:** Phase C client-IP support and tests → Phase D token preflight → Phase E public workflow/origin-isolation tests → Phase F restore drill → Phase G reliability rehearsal → Phase H load test. Domain purchase and initial connection are no longer blockers.
