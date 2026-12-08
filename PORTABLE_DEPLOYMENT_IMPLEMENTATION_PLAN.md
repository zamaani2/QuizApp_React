# Portable Deployment Implementation Plan
## QuizApp_React — Local Docker, Cloudflare Tunnel, VPS, Railway and Render

**Repository:** `zamaani2/QuizApp_React`  
**Application:** Extensive School Assessment Platform  
**Architecture reviewed:** React/Vite assets built into the Django image; Django/Gunicorn; PostgreSQL 16; Redis 7; separate `finaliser` service.

> **Scope:** This document records implementation and verification progress. It does not authorize changes to production infrastructure, secrets, DNS, or hosting accounts.

---

## 1. Goals and design principles

The goal is to use one portable application image across:
- Local Docker hosting, exposed to students through Cloudflare Tunnel.
- A self-managed VPS.
- Railway.
- Render.

Non-negotiable principles:

1. Keep one application image. Preserve the current multi-stage Dockerfile that builds React and packages the result with Django. Do not add a separate React container without a deliberate architecture decision.
2. Keep hosting-specific configuration outside application/business logic.
3. Make environment variables the configuration contract. Each host supplies its own values.
4. Keep PostgreSQL and Redis private. Never expose them publicly.
5. Persist database data and uploaded media independently of disposable containers.
6. Keep Cloudflare Tunnel optional. The application must start and operate without `cloudflared`.
7. Preserve the existing `web`, `db`, `redis`, and `finaliser` responsibilities.
8. Do not claim support for 100 simultaneous students until realistic load testing passes on the actual target hardware.

## 2. Existing repository findings

The repository currently contains:
- A multi-stage Dockerfile that builds the React/Vite frontend and packages it with Django.
- A Compose stack with `web`, `db`, `redis`, and `finaliser`, plus one-shot
  database-role bootstrap and migration services.
- PostgreSQL 16 and Redis 7.
- Django settings for allowed hosts, CSRF trusted origins, production
  validation, secure cookies, proxy SSL header, static files, and media behavior.
- WhiteNoise for static assets.
- `QuizApp_Concurrency_Scaling_Plan.md`, which discusses autosave, session writes, quiz-start bursts, finalisation, database load, and reverse-proxy concerns.

Current implementation details and remaining verification:
- Compose publishes the web port on loopback by default. For tunnel-only local hosting, `cloudflared` reaches `web:8000` over the Compose network; PostgreSQL and Redis have no host port mappings.
- PostgreSQL and Redis should remain on private Compose networking and have no public port mappings.
- Local filesystem media delivery uses the authorization-checked Django route; private S3-compatible storage is also configurable. A real S3 provider and separate-environment restore remain unverified.
- `TRUSTED_PROXY_HEADER` must be checked together with the rate-limiting code. Trust forwarding headers only from a known proxy, and block direct access to the origin where appropriate.
- Secure cookie defaults are false for local HTTP. `DEPLOYMENT_ENV=production` now rejects insecure cookie and HTTPS/host/origin combinations.
- The concurrency plan complements this document; it does not replace deployment, persistence, or load testing.

## 3. Target architecture

```text
Browser
  |
  | HTTPS — public ingress differs by hosting target
  v
Cloudflare Tunnel / Caddy or Nginx / platform router
  |
  v
Django + Gunicorn (same image; serves built React app)
  |                         |
  v                         v
PostgreSQL                  Redis

Separate process: existing finaliser service
Persistent media: object storage or a properly configured persistent media service
```

| Target | Public entry point | Application origin |
|---|---|---|
| Local Docker + Cloudflare Tunnel | Cloudflare hostname | `http://web:8000` on Compose network |
| VPS | Caddy/Nginx or Cloudflare Tunnel | Private Docker network |
| Railway | Railway domain/custom domain | Railway web service |
| Render | Render domain/custom domain | Render web service |

Cloudflare can also sit in front of a VPS or hosted platform later, but it must not become an application dependency.

---

## 4. Phased implementation plan

### Phase 0 — Baseline audit

**Goal:** Record the actual runtime behavior before modifying deployment files.

- [x] Record the default branch and current commit.
- [x] Inspect the complete `Dockerfile`, `docker-compose.yml`, `entrypoint.sh`, Django settings, URL configuration, rate limiter, and concurrency plan.
- [x] Record the exact Gunicorn command, worker count/class, timeout, and health-check behavior.
- [x] Confirm whether migrations run in `entrypoint.sh` and identify which service runs them.
- [x] Confirm how `finaliser` starts and whether more than one instance could process the same work.
- [x] Identify all persistent paths: PostgreSQL data, uploads, exports, and any other user-generated files.
- [x] Inspect `.gitignore` and `.dockerignore` for secrets and runtime artifacts.
- [ ] Run the current local Docker workflow as a baseline.

**Acceptance:** A documented inventory of services, commands, ports, volumes, health checks, environment variables, migration behavior, and persistent data. No secrets are exposed.

#### Phase 0 audit record — 2026-12-07

This is a historical point-in-time baseline from before Phases 1–3 and the
production-readiness fixes below; it does not describe the current Compose
configuration. The source/configuration audit is complete. The checked-out
branch was `main`, the remote-tracking default branch was
`QuizApp_React/HEAD -> QuizApp_React/main`, and the audited commit was
`7bcaef225a07ee9e8e08afc1aa5ac67d1d3503bf`. The repository has an ignored
`.env` file; its contents were not read or recorded. There is unrelated
pre-existing worktree activity, which this audit did not modify.

| Service | Image / command | Ports | Volumes | Health check |
|---|---|---|---|---|
| `web` | Local image built from `Dockerfile`; `/app/entrypoint.sh` runs `python manage.py migrate --noinput`, `python manage.py collectstatic --noinput`, then `gunicorn quiz_system.wsgi:application --bind 0.0.0.0:${PORT:-8000} --workers ${WEB_CONCURRENCY:-3} --timeout 120`. Gunicorn's default worker class is sync; `PORT` defaults to 8000 in the image and worker count defaults to 3. | Host `${APP_PORT:-8000}` → container `8000`, bound on all host interfaces. | `media_data:/app/media` | None configured. |
| `db` | `postgres:16-alpine`; standard image command. | Container port 5432 only; not published. | `postgres_data:/var/lib/postgresql/data` | `pg_isready` every 5s, timeout 5s, 5 retries. |
| `redis` | `redis:7-alpine`; standard image command. | Container port 6379 only; not published. | None; Redis data is not persisted. | `redis-cli ping` every 5s, timeout 3s, 5 retries. |
| `finaliser` | Same local image; overrides the image entrypoint and loops `python manage.py finalise_expired_attempts --heartbeat-file /tmp/finaliser-heartbeat`, then sleeps 60s. | None published. | None; heartbeat is in container `/tmp`. | Checks heartbeat freshness (<180s) every 30s, timeout 5s, 3 retries, 15s start period. |

Compose places these services on its default private network and waits for healthy `db` and `redis` before starting `web` or `finaliser`. The database and Redis have no host port mappings. There is no dedicated health URL or `web` health check in the current configuration.

The application image is multi-stage: Node 20 Alpine builds the Vite frontend, then Python 3.12 slim Bookworm runs Django. The runtime declares port 8000 and runs as the non-root `quizapp` user (UID 10001).

**Configuration contract as currently wired:** Compose interpolates `APP_PORT`, `DEBUG_DOCKER`, `SECRET_KEY`, `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `DB_HOST_DOCKER`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_PORT`, `REDIS_URL`, `MEDIA_SERVE_FROM_DJANGO`, `TRUSTED_PROXY_HEADER`, `SITE_URL`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`, `EMAIL_USE_SSL`, `EMAIL_TIMEOUT`, and `DEFAULT_FROM_EMAIL`. The required Compose values are `SECRET_KEY` and `DB_PASSWORD`; the values themselves are deliberately not included here. The image sets `PORT=8000`; Compose does not currently pass `WEB_CONCURRENCY`, so Gunicorn uses 3 workers unless service configuration is changed. Django settings also read `DATABASE_URL`, `SECURE_PROXY_SSL_HEADER`, `SECURE_SSL_REDIRECT`, `SECURE_HSTS_SECONDS`, `AUTH_LOGIN_USER_LIMIT`, `AUTH_LOGIN_IP_LIMIT`, `AUTH_WINDOW_SECONDS`, and `TEMP_PASSWORD_MAX_BATCH`, but Compose does not currently forward these names. `DATABASE_URL`, if present in the process environment, takes precedence over the individual database settings.

**Migrations and static files:** Migrations and `collectstatic` run each time the `web` container starts, before Gunicorn. The `finaliser` command overrides `ENTRYPOINT`, so it does not run either operation. There is no separate one-shot migration/release service. Scaling `web` would therefore cause each replica startup to attempt migrations and collect static files; that behavior needs an explicit design before scale-out.

**Persistent and generated data:** PostgreSQL persists in the named `postgres_data` volume. User uploads (profile pictures, question images/audio, signatures and school images) use Django's `MEDIA_ROOT` at `/app/media` and the `media_data` named volume. Production media serving is disabled by default (`MEDIA_SERVE_FROM_DJANGO=False`); the URL handler returns 404 unless Django is in debug mode or that setting is enabled. Exports are returned in responses, not saved as durable export files; the teacher-results XLSX path uses a request-local `SpooledTemporaryFile` that may spill into ephemeral temporary storage. Collected static files live under `/app/staticfiles` without a volume and are regenerated at startup; `/tmp` heartbeat and temporary/spooled files are ephemeral.

**Finaliser concurrency:** The Compose service starts one loop by default, but there is no singleton guard preventing operators or a scaled deployment from starting multiple instances. Each candidate attempt is finalized in its own transaction using `select_for_update`, and finalization checks submission/expiry state again under the lock, so concurrent runs are idempotent for a given attempt. Multiple instances can nevertheless scan the same candidates and contend on row locks. The management command also runs lazy finalization paths outside this service.

**Ignore rules:** `.gitignore` excludes `.env`, `.env.*` (while allowing `.env.example`), `*.env`, local databases, `media/`, and `staticfiles/`. `.dockerignore` excludes `.env`, `.env.*`, `*.env`, media, and static output. No secret values were copied into this plan. The Compose file has no explicit `web` health check; only `db`, `redis`, and `finaliser` are checked.

**Runtime baseline status:** `docker --version` and `docker compose version` succeeded and `docker compose config --services` resolved `db`, `redis`, `finaliser`, and `web`. The local workflow could not be started or inspected: `docker compose ps --all` reported that the Docker Desktop Linux engine pipe was unavailable (`dockerDesktopLinuxEngine`). Start Docker Desktop and rerun the baseline before treating the runtime portion of Phase 0 as accepted. No containers or migrations were run during this audit.

**Copilot prompt**
```text
Act as a senior Docker and Django deployment engineer. Audit this repository without changing files. Trace Dockerfile, docker-compose.yml, entrypoint.sh, Django settings, URL routing, Gunicorn, PostgreSQL, Redis, and the finaliser service. Report exact commands, exposed ports, volumes, health checks, environment variables, migration behavior, media behavior, and duplicate-worker/finaliser risks. Distinguish code-verified facts from runtime assumptions. Do not invent configuration or modify application behavior.
```

### Phase 1 — Portable environment contract

**Goal:** Make the same image configurable on every hosting target.

- [x] Create/update `.env.example` with safe placeholders and comments only.
- [x] Keep real `.env` files out of Git. Never put production secrets in source code, Compose defaults, Docker build arguments, or Copilot prompts.
- [x] Document required and optional variables in [docs/DEPLOYMENT_CONFIGURATION.md](docs/DEPLOYMENT_CONFIGURATION.md).
- [x] Preserve existing runtime `DB_*` names, add separate administrator/migration credentials, and keep `DATABASE_URL` support for hosted app processes.
- [x] Keep Redis configurable by URL. Local Compose uses `redis://redis:6379/1`; managed services provide their private URL and TLS/auth requirements.
- [x] Keep `SECRET_KEY`, database credentials, email credentials, and future tunnel tokens in deployment secrets.
- [x] Set `DEBUG=False` for every internet-facing environment.
- [x] Configure `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, and `SITE_URL` per environment.
- [x] Set `SESSION_COOKIE_SECURE=True` and `CSRF_COOKIE_SECURE=True` when public traffic uses HTTPS.
- [x] Configure `SECURE_PROXY_SSL_HEADER` only for a trusted ingress and require it when `SECURE_SSL_REDIRECT=True`.
- [x] Configure `TRUSTED_PROXY_HEADER` only for an ingress that overwrites the header and restrict direct origin access.
- [x] Do not use wildcard allowed hosts or CSRF origins as a production shortcut.

**Acceptance:** Local Compose and a production-like environment can use different values without source-code edits. Missing required secrets fail safely.

**Implementation:** `.env.example` contains local-safe defaults and blank secret fields; Compose now forwards proxy, throttling, port, and worker-count settings; hosted environments can inject `DATABASE_URL` and other Django settings directly. Django rejects HTTPS canonical URLs with insecure cookies, SSL redirects without a configured proxy scheme, and mutually enabled SMTP TLS modes. Validation: `python manage.py test quiz_app.test_deployment_settings` and `docker compose config --quiet` passed.

**Copilot prompt**
```text
Implement a backwards-compatible environment configuration contract. Inspect current Django settings and Compose variable names first. Preserve existing working names unless a migration is justified and documented. Provide a safe .env.example and document required/optional variables, HTTPS, allowed hosts, CSRF origins, database and Redis provider mappings. Never add real secrets. Do not hardcode Cloudflare, VPS, Railway, or Render values in Python code. Add validation for dangerous production combinations where appropriate. Do not change quiz, grading, authentication, authorization, or business logic.
```

### Phase 2 — Local Docker with optional Cloudflare Tunnel

**Goal:** Let students access the local host without exposing the application port or internal services.

- [x] Keep the existing four application services; do not add a duplicate frontend container.
- [x] Add `cloudflared` as an optional Compose profile or separate override file.
- [x] Pin Cloudflared to a reviewed stable version (`2026.12.0`) with an explicit update policy instead of `latest`.
- [x] Supply the tunnel token through an environment variable or secret file. Never commit it.
- [x] Use the same Compose network and configure the tunnel origin as `http://web:8000`; no host-run tunnel path is added.
- [x] Bind the default Django host port only to `127.0.0.1`.
- [x] Do not publish PostgreSQL or Redis ports publicly.
- [x] Document adding the public HTTPS hostname to Django `ALLOWED_HOSTS` and `CSRF_TRUSTED_ORIGINS`.
- [ ] Test login, CSRF-protected requests, quiz start, autosave, submission, results, and media through the public hostname.
- [ ] Check Cloudflare Access policy compatibility before enabling it; do not unintentionally block students or interfere with application login.

**Implementation status:** The optional `cloudflared` profile is configured with the pinned image and `TUNNEL_TOKEN` environment variable. The profile origin is `http://web:8000`; default web publishing is loopback-only (`APP_BIND_ADDRESS=127.0.0.1`), with LAN binding available only by explicit opt-in. Both Compose profiles validate. The Docker engine is reachable, but the existing services are stopped. End-to-end public-hostname testing remains pending a tunnel token and hostname; the app was not started because its entrypoint runs migrations against the persistent database volume.

Example invocation (adapt to the selected profile/override):
```bash
docker compose up -d
docker compose --profile cloudflare up -d
```

**Acceptance:** The HTTPS hostname works; direct public access to the origin port is unavailable; PostgreSQL and Redis are private; a complete quiz attempt works through the tunnel.

**Copilot prompt**
```text
Add an OPTIONAL Cloudflare Tunnel deployment path to the existing Compose architecture. Inspect actual networks and service names first. Do not replace current services or Dockerfile. Use a cloudflare Compose profile or separate override so other deployments do not start cloudflared. The tunnel must use the correct internal service DNS name. Keep the Django host port loopback-only or unpublished for tunnel-only use; never publish PostgreSQL or Redis publicly. Read the tunnel token from an environment variable/secret and ensure it is not logged or committed. Document setup and verification. Do not add Cloudflare-specific code to Django. Do not claim success until tested.
```

### Phase 3 — Database and media persistence

**Goal:** Prevent data loss when containers or hosting providers change.

- [x] Keep PostgreSQL data in a named volume locally; document managed database or persistent disk use for hosted environments.
- [x] Define backup frequency, retention, off-host destination, encryption, and restore procedure.
- [ ] Test restoring a backup into a separate test environment.
- [x] Choose a production media strategy:
  - **Preferred for portability:** S3-compatible object storage configured through environment variables.
  - **Alternative:** persistent media volume plus a reverse proxy or dedicated media service.
- [x] Do not assume current `MEDIA_SERVE_FROM_DJANGO=False` behavior serves uploaded media.
- [x] Keep uploaded media private; apply local media authorization and use private, short-lived S3 signed URLs.
- [x] Define how media moves from local Docker to VPS or a hosted platform.
- [x] Audit/document current upload size/type checks, request timeout, and media backup coverage.

**Acceptance:** Recreating the web container does not lose data; media remains available; private media stays protected; restore is proven.

**Implementation status:** PostgreSQL and filesystem uploads retain the existing named volumes. Django can optionally use private S3-compatible storage through environment configuration; local Compose enables filesystem delivery through an authenticated route with same-school branding/profile access or quiz-scoped question-media authorization. S3 links use SigV4 signatures for five minutes and private cache metadata; bucket policy must also remain private. The deployment guide defines a backup/restore procedure and local-to-object-storage migration. Focused authorization tests are added. School logo/stamp uploads are limited to 2 MiB PNG/JPEG/WebP; profile, authority-signature, question-image, and question-audio model fields have no equivalent validation. A separate-environment restore drill and live S3/provider verification remain pending, so Phase 3 acceptance is not yet complete.

**Copilot prompt**
```text
Audit and implement a portable persistence strategy. Inspect every upload, generated file, MEDIA_ROOT use, download endpoint, and authorization check. Recommend S3-compatible object storage as the portable default while documenting a persistent-volume option for self-hosted Docker. Do not make private student files public. Do not enable Django media serving as a shortcut without reviewing access control. Document database backup/restore and media migration. Add tests for authorized and unauthorized media access. Preserve business logic.
```

### Phase 4 — VPS deployment

**Goal:** Run the same image on a VPS behind a controlled ingress.

- [ ] Reuse the same application image and environment contract.
- [ ] Use private Docker networking for web, database, Redis, and finaliser.
- [ ] Add Caddy or Nginx as public reverse proxy, or use Cloudflare Tunnel as ingress.
- [ ] If using a reverse proxy, publish only required ingress ports (normally 80/443); configure TLS, request-size limits, timeouts, and media routing.
- [ ] If using Tunnel, do not open unnecessary inbound ports.
- [ ] Restrict SSH and configure host firewall rules.
- [ ] Configure restart policies, health checks, log rotation, disk alerts, and resource limits based on measurements.
- [ ] Configure off-host backups and test restore.
- [ ] Run concurrency and soak tests on the actual VPS.

**Acceptance:** VPS reboot restores services; HTTPS works; only intended ports are exposed; backup and restore are verified.

**Copilot prompt**
```text
Create a VPS deployment option for the existing Dockerized Django/React application. Reuse the existing Dockerfile and services. Add a reverse proxy configuration (Caddy preferred unless repository constraints justify Nginx) on a private Docker network. Publish only ingress ports. Keep PostgreSQL and Redis private and persistent. Include TLS/domain setup, proxy headers, upload limits, health checks, log rotation, backup/restore, firewall guidance, and an operational runbook. Also document a tunnel-based VPS alternative. Do not hardcode domains or credentials.
```

### Phase 5 — Railway and Render compatibility

**Goal:** Reuse the application image while adapting to each provider's service model.

Do not assume the full local Compose stack runs unchanged on either platform.

- [ ] Deploy the existing Dockerfile as the web service where supported.
- [ ] Provision managed PostgreSQL and map its private connection string or variables to Django.
- [ ] Provision managed/private Redis and configure URL, TLS, and authentication as required.
- [ ] Deploy the existing `finaliser` command as a separate background/worker service using the same image and required environment.
- [ ] Ensure there is only one logical finaliser unless duplicate processing is demonstrably safe.
- [ ] Configure health-check paths and graceful shutdown based on actual application behavior.
- [ ] Set secrets through the provider dashboard/CLI, not committed files.
- [ ] Do not assume an ephemeral container filesystem preserves uploaded media.
- [ ] Prefer object storage for media; use persistent disks only where supported and appropriate.
- [ ] Confirm whether the provider assigns a dynamic `PORT`; if so, configure Gunicorn to bind to `0.0.0.0:$PORT` while retaining a local Compose default.
- [ ] Review private networking, connection pooling, outbound email, worker, and backup limitations.

**Acceptance:** The same image starts as web and finaliser services; managed PostgreSQL/Redis connect privately; media persists; health checks pass; restarts do not lose student attempts or results.

**Copilot prompt**
```text
Prepare Railway and Render deployment documentation/configuration without coupling Django to either provider. Inspect the Dockerfile and process commands. Explain how to deploy the same image as a web service and the existing finaliser as a separate worker, connect managed PostgreSQL and Redis privately, map secrets, bind to the assigned PORT when required, configure health checks and graceful shutdown, and persist media using object storage or supported disks. Do not assume full docker-compose.yml support. Do not add provider SDK dependencies to business logic. Include a parity checklist against local Docker.
```

### Phase 6 — Production security and operations

- [x] Add production startup validation for `DEBUG=False`, a 50-character minimum `SECRET_KEY`, explicit `ALLOWED_HOSTS`, HTTPS `SITE_URL`/CSRF origins, and secure cookies. Actual production values remain environment-specific and unverified.
- [x] Require secure session and CSRF cookies in production.
- [ ] Verify proxy SSL, client-IP handling, and HTTPS redirects end-to-end; the live ingress must overwrite forwarded headers and direct origin access must be blocked.
- [x] Keep student/admin authentication, role restrictions, and object-level access controls unchanged (deployment/settings changes only).
- [x] Keep `.env` and secret files excluded from Git and Docker build context; verify provider-side image/log/error/client-bundle handling per deployment.
- [x] Add separate Compose database administrator, migration, and restricted runtime roles; provision equivalent roles on hosted databases before release.
- [x] Add web liveness and finaliser heartbeat checks plus bounded Docker log rotation. [ ] External monitoring/alerts and backup alerts are not configured or tested here.
- [x] Document release and schema-aware rollback guidance. [ ] Provider incident response and rollback drills remain untested.
- [ ] No verified feature currently blocks new exam starts while preserving active attempts; schedule releases outside exams until such a feature exists.

**Acceptance:** Repository-level guards and procedures are implemented. Production values, ingress trust, provider alerts, backup restore, and rollback remain unverified until rehearsed in the target environment.

**Repository validation:** Nine deployment-settings tests pass. Compose configuration
parses successfully. The role-bootstrap SQL was exercised twice against a
disposable PostgreSQL 16 container; the migration role could create tables,
the runtime role could perform DML, and runtime DDL was denied. A fresh,
uniquely named Compose project completed migrations and passed the web
liveness check; its temporary volumes and containers were removed. The existing
local database volume was not started or modified.

**Copilot prompt**
```text
Perform a production-readiness security and operations audit of deployment configuration only. Check Django production settings, proxy trust, secure cookies, CSRF, allowed hosts, secret handling, database/Redis exposure, container privileges, image contents, logs, health checks, backups, monitoring, rollback, and exam-day operations. Do not change authentication/RBAC/business rules. Report findings with exact file/line references, severity, and minimal remediation. Implement only explicitly approved deployment-layer fixes.
```

### Phase 7 — Load and resilience testing

**Goal:** Validate the target of fewer than 100 simultaneous students on the actual host.

- [ ] Test login bursts.
- [ ] Test students opening the same quiz at nearly the same time.
- [ ] Test question loading/navigation.
- [ ] Test autosave at the actual configured interval.
- [ ] Test temporary network loss and retry recovery.
- [ ] Test simultaneous submissions near exam end.
- [ ] Test finaliser processing of expired attempts.
- [ ] Test teacher/admin result review during student activity.
- [ ] In a non-production environment, test Redis restart, web restart, and database reconnect.
- [ ] Run a soak test representative of a full exam.

Use staged concurrency, for example 10, 25, 50, 75, and 100 virtual students. Increase only when the previous stage is stable. Model realistic think time, autosave, and synchronized exam-start/submission bursts. GET-only tests are insufficient.

Record:
- Successful logins, quiz starts, saves, and submissions.
- p50/p95/p99 latency.
- HTTP errors and timeouts.
- Lost or duplicated answers/submissions.
- CPU, RAM, disk I/O, database connections/slow queries, Redis memory, and finaliser lag.
- Recovery after brief network and service interruptions.

**Release gate:** No lost answers or duplicate grading; all attempts are accounted for; latency/error targets are agreed before testing; resource headroom is acceptable; restore and rollback have been rehearsed. Do not advertise 100-student capacity until the target configuration passes.

**Copilot prompt**
```text
Create a reproducible load and resilience test plan. Inspect actual login, quiz-start, autosave, submit, finaliser, and result endpoints before designing scripts. Model 10/25/50/75/100 concurrent students with realistic pacing, autosave intervals, simultaneous starts, and submission bursts. Track p50/p95/p99 latency, errors, database/Redis load, resource use, answer integrity, duplicate grading, and finaliser lag. Include network interruption and restart scenarios. Do not make capacity claims from GET-only tests. Keep test data isolated from production.
```

---

## 5. Suggested deployment file layout

Adopt incrementally; do not create empty files just to match this diagram.

```text
/
├── Dockerfile                         # shared application image
├── docker-compose.yml                 # local baseline services
├── docker-compose.cloudflare.yml      # optional tunnel override, if selected
├── docker-compose.vps.yml             # optional VPS ingress override
├── .env.example                       # safe documented template
├── .dockerignore
├── deployment/
│   ├── README.md
│   ├── cloudflare/README.md
│   ├── vps/README.md
│   ├── railway/README.md
│   └── render/README.md
└── QuizApp_Concurrency_Scaling_Plan.md
```

Choose either Compose profiles or override files for optional services. Avoid two conflicting sources of truth for the same service.

## 6. Environment checklist

Names below are a planning checklist, not a claim that every variable already exists. Map each item to actual Django settings and Compose configuration before implementation.

| Concern | Local Docker | Cloudflare local | VPS | Railway / Render |
|---|---|---|---|---|
| Debug | Local-only as needed | False | False | False |
| Secret key | Local secret | Secret | Secret | Platform secret |
| Allowed hosts | localhost | Public hostname | Domain | Platform/custom domain |
| CSRF origins | Local origin | HTTPS hostname | HTTPS domain | HTTPS domain |
| Database | Compose Postgres | Compose Postgres | Private/managed | Managed Postgres |
| Redis | Compose Redis | Compose Redis | Private/managed | Managed/private |
| Public ingress | Local port | Tunnel | Proxy or tunnel | Platform router |
| Secure cookies | Based on HTTP | True | True | True |
| Media | Persistent volume | Volume/object storage | Object storage/disk | Object storage preferred |
| Finaliser | Compose service | Compose service | Separate process/container | Separate worker |
| Backups | Off-host copy | Off-host copy | Automated off-host | Provider + independent |

## 7. Migration and rollback procedure

1. Schedule risky maintenance outside exams. There is no verified safe exam-start freeze; do not stop the app during active attempts.
2. Take a verified PostgreSQL backup.
3. Copy/synchronize uploaded media using the chosen media strategy.
4. Provision destination database, Redis, web service, and finaliser.
5. Apply destination secrets and environment variables.
6. Deploy the same application version/image.
7. Run migrations once using the documented release procedure.
8. Verify login, quiz access, autosave, submission, result calculation, finaliser, email, and media access.
9. Switch DNS/ingress only after smoke tests pass.
10. Keep the old environment and backups until the new environment is confirmed stable.
11. Document how to reverse ingress/DNS and restore the previous database/media state. Do not run two live environments against the same database unless explicitly designed for it.

## 8. Definition of done

- [ ] One application image works in local Docker and at least one hosted target.
- [ ] Cloudflare Tunnel is optional and removable without application-code changes.
- [ ] VPS does not require a different frontend build or separate React container.
- [ ] Railway/Render have provider-specific service configuration but reuse the same app image.
- [ ] PostgreSQL and Redis are private.
- [ ] Database and media persistence are tested.
- [ ] HTTPS, host validation, CSRF, and proxy trust are verified.
- [ ] Finaliser runs as intended and does not duplicate work.
- [ ] Backup and restore are proven.
- [ ] Load tests pass at the intended concurrency on the target host.
- [ ] Deployment and rollback instructions are reproducible.

## 9. Recommended implementation order

1. Phase 0 — baseline audit.
2. Phase 1 — environment contract.
3. Phase 3 — persistence/media decision.
4. Phase 2 — local Cloudflare Tunnel.
5. Phase 6 — security and operations.
6. Phase 7 — load and resilience tests.
7. Phase 4 — VPS profile.
8. Phase 5 — Railway/Render adapters.

Provider deployment documentation can be drafted in parallel, but do not implement all providers before the common environment and persistence contracts are stable.

## 10. Official reference documentation

Check current provider documentation during implementation because capabilities and interfaces change:

- Cloudflare Tunnel: https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/
- Docker Compose profiles: https://docs.docker.com/compose/profiles/
- Docker Compose networking: https://docs.docker.com/compose/how-tos/networking/
- Django deployment checklist: https://docs.djangoproject.com/en/stable/howto/deployment/checklist/
- Railway Docker deployments: https://docs.railway.com/guides/dockerfiles
- Render Docker deployments: https://render.com/docs/docker
- Render persistent disks: https://render.com/docs/disks

---

**Implementation status:** Phases 0–3 and repository-level portions of Phase 6 have been implemented incrementally. This is not a production deployment: the Docker engine was unavailable during the baseline, no existing database volume was started or modified, and provider TLS, backup/restore, monitoring, rollback, and load tests remain incomplete. Mark environment- or runtime-dependent items complete only after verification on the target deployment.
