# Portable Deployment Implementation Plan — Reconciled

## QuizApp_React — Local Docker hosting with a stable public HTTPS address

**Repository:** `zamaani2/QuizApp_React`  
**Reviewed HEAD:** `b3df22ad1f6900d72aceb41ab3e40311a388e3e8`  
**Audit date:** 2026-12-08  
**Primary target:** Local Docker host  
**Address requirement:** Stable public hostname with HTTPS  
**Scope:** Deployment and operations only. Do not change quiz, grading, authentication/RBAC or other business logic unless a specifically identified deployment security issue requires a narrowly scoped change.

> This is the authoritative reconciled plan. It supersedes earlier task prompts that ask Copilot to recreate already implemented Docker, environment, persistence or Cloudflare-profile work. The deep audit is in `docs/LOCAL_STABLE_HOSTNAME_AUDIT.md`.

---

## 1. Executive status

The first deployment implementation is substantially present. Retain it. Do not start over.

| Workstream | Status |
|---|---|
| Shared React/Django image | Implemented |
| Compose application services | Implemented |
| Database roles and one-shot migrations | Implemented |
| Environment contract and production validation | Implemented |
| Optional Cloudflare Tunnel profile | Implemented, not connected to a real hostname |
| Stable public hostname | Not configured |
| Cloudflare client-IP rate-limit compatibility | Targeted code change required |
| Tunnel token fail-fast validation | Outstanding hardening |
| Public end-to-end application testing | Outstanding |
| Database and media restore rehearsal | Outstanding |
| Local host recovery/monitoring | Partially documented; not rehearsed |
| Load and resilience testing | Outstanding |
| VPS/Railway/Render | Future scope |

**Estimated local stable-host readiness: 55%.** This is an operational readiness estimate, not a claim that 55% of the code is implemented.

## 2. Existing architecture — preserve it

Verified in the current repository:

- `Dockerfile`: multi-stage Node 20 frontend build and Python 3.12 Django runtime. Keep one app image; do not add a React service.
- `docker-compose.yml`: `web`, `db`, `redis`, `finaliser`, one-shot `db-roles` and `migrate`, plus optional `cloudflared`.
- PostgreSQL 16 uses `postgres_data`.
- Filesystem uploads use `media_data:/app/media`.
- Redis is private and used as a cache; it has no persistence volume.
- `web` host port defaults to `127.0.0.1`; PostgreSQL and Redis have no published host ports.
- `cloudflared` is in the `cloudflare` profile and routes to `http://web:8000`.
- `entrypoint.sh` runs `collectstatic` and Gunicorn. It does **not** run migrations; the one-shot `migrate` service does.
- Django production settings validate DEBUG, key length, allowed hosts, HTTPS canonical URL/CSRF origins, secure cookies and proxy SSL header.
- Filesystem media uses an authorization-checked route. S3-compatible storage is configurable but has not been verified against a live provider.

Do not repeat Phase 0/1/2 implementation prompts. Reuse the current files and change only confirmed gaps.

## 3. Reconciled phases

### Phase A — Repository baseline and completed implementation

**Status: IMPLEMENTED IN REPOSITORY; runtime baseline is only partly verified.**

- [x] Multi-stage React/Django image.
- [x] PostgreSQL, Redis, finaliser.
- [x] Separate DB administrator, migration and runtime credentials.
- [x] One-shot role bootstrap and schema migration.
- [x] Environment-driven settings and `.env.example`.
- [x] Production startup validation.
- [x] Loopback-only default web port.
- [x] Optional pinned Cloudflare Tunnel Compose profile.
- [x] Private database and Redis networking.
- [x] PostgreSQL and media named volumes.
- [x] Web TCP liveness check, finaliser heartbeat and bounded Docker logs.
- [ ] Run the current operator's actual local Docker workflow and confirm current host state.

**Historical correction:** Earlier baseline notes describing migrations inside `entrypoint.sh` are obsolete. Current migrations are performed by the `migrate` one-shot service.

No new implementation prompt is needed for this phase.

### Phase B — Choose the stable hostname and ingress

**Status: IN CONFIGURATION.**

Read-only local recon is now available in `scripts\phase-b-network-audit.ps1`. Current evidence shows a private Wi-Fi LAN address, a reachable router administration page and a separate public IPv4. Router WAN IPv4, CGNAT/double NAT, inbound TCP 80/443 availability, hostname ownership and the selected ingress remain unconfigured.

**Current evidence:** `quizapp.bid` was registered on 2026-12-09 through Cloudflare and delegates to Cloudflare nameservers. The public DNS records resolve to Cloudflare, and the existing Tunnel reports a connected route from `quizapp.bid` to `http://web:8000`. Django is configured for the public hostname and redirects HTTP to HTTPS. The HTTPS TLS handshake currently fails, so check Cloudflare **SSL/TLS → Edge Certificates** and wait for Universal SSL to become active before public acceptance testing. Phase B is not complete until HTTPS succeeds externally and the host-availability/origin-isolation checks are recorded.

Choose only after checking the actual local network:

1. Establish whether the local host is behind a router and whether its administrator settings are accessible.
2. Compare router WAN IPv4 with the public IPv4 reported by an external IP-check service.
3. If addresses differ or WAN is private/shared, ask the ISP whether CGNAT/double NAT is in use.
4. Confirm whether inbound TCP 80/443 can be forwarded and whether the ISP blocks them.
5. Confirm that the host, power and internet connection can remain available during exams.

Decision table:

| Option | Stable URL | CGNAT | Requirement |
|---|---|---|---|
| Cloudflare named Tunnel | Yes | Works behind CGNAT | A hostname on a domain/zone configured in Cloudflare, named tunnel, token and published hostname route |
| DuckDNS + direct TLS reverse proxy | Yes | Does not bypass CGNAT | Public inbound IP, router port forwarding, firewall, TLS reverse proxy and dynamic DNS updater |
| Other persistent tunnel | Depends on provider | Usually | Verify reserved hostname, HTTPS, uptime/quotas, bandwidth and terms |
| Cloudflare Quick Tunnel | No | Works | Random temporary URL; testing only |

A DuckDNS subdomain is not automatically a Cloudflare-managed DNS zone. Do not assume it can be used as the hostname for a Cloudflare named Tunnel. A free DNS name does not itself provide a tunnel, TLS, always-on hosting or reliability.

**Acceptance:** The selected provider/hostname combination is documented; DNS route resolves; the local host can maintain the connection; origin exposure is understood.

**Copilot prompt — documentation/recon only:**

```text
Review docs/LOCAL_STABLE_HOSTNAME_AUDIT.md and docs/LOCAL_DOCKER_SETUP.md. Do not modify application code or infrastructure. Produce a short decision checklist for the operator to establish hostname ownership, router WAN/public IP comparison, CGNAT/double NAT, inbound port availability, and the chosen ingress provider. Explicitly distinguish Cloudflare named Tunnel, DuckDNS direct port forwarding, other persistent tunnel providers, and Cloudflare Quick Tunnel. Do not claim a free stable tunnel/hostname is available without checking its current provider terms. Do not request or print secrets.
```

### Phase C — Fix Cloudflare client-IP handling if Cloudflare Tunnel is selected

**Status: TARGETED CODE CHANGE REQUIRED. High priority.**

Current mismatch:

- `quiz_system/settings.py` only allows `HTTP_X_FORWARDED_FOR` for production `TRUSTED_PROXY_HEADER`.
- `quiz_app/rate_limiting.py` reads the first value of the configured header.
- Cloudflare Tunnel guidance recommends `CF-Connecting-IP` for the original visitor IP; the origin otherwise sees the `cloudflared` process IP.
- `X-Forwarded-For` may contain a proxy chain.

Potential effect: all students can appear to share one origin IP rate-limit bucket, or the first address in a supplied chain may not be the real visitor address.

**Copilot prompt:**

```text
Inspect quiz_system/settings.py and quiz_app/rate_limiting.py. Add narrowly scoped support for Cloudflare Tunnel's HTTP_CF_CONNECTING_IP as a production TRUSTED_PROXY_HEADER option while preserving HTTP_X_FORWARDED_FOR for other trusted proxies. Do not change login limits or authentication behavior. Validate the configured header against an explicit allowlist. Parse exactly one valid IPv4/IPv6 address for CF-Connecting-IP and safely fall back when absent or malformed. Add tests for IPv4, IPv6, malformed/missing values, and direct-origin fallback. Update deployment documentation. State that the header may only be trusted when requests reach Django through the intended Tunnel ingress and the origin is not publicly reachable. Do not claim live verification until tested through the actual tunnel.
```

**Acceptance:**
- Tests pass.
- The production setting accepts only explicitly supported proxy headers.
- The real Tunnel request shows the expected client-IP value.
- The local origin cannot be reached directly from the public internet.
- Login rate limiting distinguishes separate test client IPs.

Do not set `TRUSTED_PROXY_HEADER=HTTP_CF_CONNECTING_IP` until this code change is merged and the live Tunnel header is verified.

### Phase D — Tunnel token preflight and local production configuration

**Status: PARTIALLY IMPLEMENTED.**

Existing `cloudflared` Compose profile is already present. One hardening gap: Compose currently defaults an absent `CLOUDFLARE_TUNNEL_TOKEN` to an empty string. Add fail-fast validation in a follow-up Compose/preflight change; never print the token.

After hostname and ingress selection, privately configure:

```dotenv
DEPLOYMENT_ENV=production
DEBUG_DOCKER=False
ALLOWED_HOSTS=<exact-public-hostname>
CSRF_TRUSTED_ORIGINS=https://<exact-public-hostname>
SITE_URL=https://<exact-public-hostname>
SESSION_COOKIE_SECURE=True
CSRF_COOKIE_SECURE=True
SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https
TRUSTED_PROXY_HEADER=HTTP_CF_CONNECTING_IP
APP_BIND_ADDRESS=127.0.0.1
PORT=8000
```

The `TRUSTED_PROXY_HEADER` value above applies only after Phase C. For a different ingress, use only the header that the trusted proxy actually overwrites and the code explicitly supports.

**Copilot prompt — fail-fast token check:**

```text
Inspect docker-compose.yml, .env.example and docs/LOCAL_DOCKER_SETUP.md. Add a safe fail-fast preflight for the optional Cloudflare profile so a missing/blank CLOUDFLARE_TUNNEL_TOKEN is detected before cloudflared enters a restart loop. Never echo, log, or include the token in error messages. Keep Cloudflare optional; normal local Compose must continue to work without it. Add tests or reproducible checks for token-present and token-absent cases. Do not alter the existing application services.
```

**Acceptance:** Normal local Compose works without Cloudflare. Cloudflare profile refuses to start with a missing token. No secret appears in logs, output or source control.

### Phase E — Public hostname end-to-end verification

**Status: NOT VERIFIED.**

Keep the default origin binding loopback-only. Do not expose PostgreSQL or Redis. Do not turn on LAN binding as a shortcut for public access.

**Verification checklist:**

- [ ] `docker compose config --quiet`.
- [ ] `docker compose --profile cloudflare config --quiet`.
- [ ] Start local services and confirm `db`, `redis`, `web`, `migrate`, and `finaliser` health/status.
- [ ] Start Tunnel only after hostname and token are configured.
- [ ] Confirm public HTTPS hostname opens from a device outside the local LAN.
- [ ] Confirm the origin port is not publicly reachable.
- [ ] Test login/logout for expected roles.
- [ ] Test CSRF-protected actions.
- [ ] Start a student test quiz, navigate, autosave, reload/resume and submit.
- [ ] Confirm result calculation and finaliser behavior.
- [ ] Confirm authorized media works and unauthorized/unreferenced media returns 404.
- [ ] Test required SMTP/password-reset flows.
- [ ] Check Cloudflare Access only if enabled; ensure student requests and application login are not blocked.

**Copilot prompt:**

```text
Create a public-hostname smoke-test checklist for this existing Django/React Compose app. Inspect actual routes and test helpers before writing scripts. Cover login/logout, CSRF, student quiz start/resume, question navigation, autosave, submission, result calculation, finaliser, authorized/unauthorized media, and required email flows. Include external-device HTTPS verification and a check that the origin port is not publicly reachable. Never run against a live exam database. Do not claim tests pass unless they are executed and results are recorded.
```

### Phase F — Database and media backup/restore

**Status: PROCEDURE DOCUMENTED; RESTORE NOT PROVEN.**

Existing work to retain:
- PostgreSQL named volume.
- Media named volume.
- Documented encrypted/off-host PostgreSQL backup and isolated restore procedure.
- Private S3-compatible media option and authorization-checked local filesystem media.

Outstanding:
- [ ] Create encrypted off-host PostgreSQL backup.
- [ ] Back up `media_data` separately or verify object-store recovery/versioning.
- [ ] Restore PostgreSQL into a new isolated database.
- [ ] Restore media into an isolated media volume/bucket.
- [ ] Verify representative school, user, quiz, attempt, response, result and media records.
- [ ] Record recovery time and gaps.
- [ ] Establish a repeatable backup schedule and alert on failures.

**Copilot prompt:**

```text
Audit the existing database and media backup/restore documentation. Do not create a new backup system until checking existing scripts and operator procedures. Identify exact gaps between PostgreSQL dump coverage and media_data/object-storage coverage. Propose a safe, isolated restore drill with exact commands, validation queries and a recovery record. Never point restore commands at the live school database or production media bucket. Do not print credentials.
```

### Phase G — Local host reliability and operations

**Status: PARTIALLY DOCUMENTED; NOT REHEARSED.**

- [ ] Reserve a stable LAN IP for the host.
- [ ] Prefer wired Ethernet.
- [ ] Provide reliable power/UPS.
- [ ] Configure Docker Engine/Desktop to start after reboot.
- [ ] Confirm Compose restart policies recover services.
- [ ] Monitor disk space, memory, host availability, backup age and tunnel connectivity.
- [ ] Rehearse full host restart.
- [ ] Rehearse internet/router interruption and recovery.
- [ ] Document who operates the host during an exam.
- [ ] Create exam-day incident and communication steps.

The existing web health check is a TCP liveness check only. It does not prove public HTTPS, CSRF, DB/Redis readiness, media authorization or a successful student workflow.

**Copilot prompt:**

```text
Review the current Compose health checks, restart policies and docs/LOCAL_DOCKER_SETUP.md. Create a local-host operations runbook for startup, shutdown, reboot recovery, disk-space checks, backup verification, tunnel status, and ISP/power interruption. Distinguish TCP liveness from end-to-end application readiness. Do not add monitoring products or modify app behavior without approval. Include operator commands and expected outcomes.
```

### Phase H — Load and resilience testing

**Status: NOT TESTED ON THE TARGET HOST.**

Test in a non-production environment at 10, 25, 50, 75 and 100 simulated students. Model login bursts, simultaneous quiz starts, realistic question navigation, autosave, temporary network loss and simultaneous submission. Include teacher/admin activity and finaliser work.

Record p50/p95/p99 latency, errors, lost/duplicated answers, duplicate grading, CPU, RAM, disk, DB connections/slow queries, Redis and finaliser lag.

**Copilot prompt:**

```text
Create a reproducible load and resilience test plan. Inspect actual login, quiz-start, autosave, submit, finaliser and result endpoints before designing scripts. Model 10/25/50/75/100 concurrent students with realistic pacing, autosave intervals, simultaneous starts and submission bursts. Track p50/p95/p99 latency, errors, DB/Redis load, resource use, answer integrity, duplicate grading and finaliser lag. Include network interruption and service/host restart scenarios. Do not make capacity claims from GET-only tests. Use isolated test data, never production exam data.
```

**Release gate:** No lost answers or duplicate grading; all attempts accounted for; agreed latency/error targets met; acceptable resource headroom; restore and recovery rehearsed. Do not claim support for 100 students until the actual host passes.

## 4. Future portability phases — not current blockers

### Phase I — VPS

Future work only: reuse the same image and environment contract; add Caddy/Nginx or a tunnel ingress; keep DB/Redis private; persistent DB/media; firewall/SSH; monitoring, backup/restore and measured load tests.

### Phase J — Railway/Render

Future work only: provider-specific web and finaliser processes; managed private PostgreSQL/Redis; provider secrets; assigned `PORT`; object storage or supported persistent media; provider health checks and release migrations. Do not assume the full local Compose stack runs unchanged.

## 5. Definition of done for the selected local deployment

- [ ] Stable public hostname selected and controlled.
- [ ] Local network/CGNAT constraints understood.
- [ ] Selected ingress is configured and survives reconnect/restart.
- [ ] Cloudflare client-IP issue fixed if using Cloudflare Tunnel.
- [ ] Tunnel token preflight prevents blank-token startup.
- [ ] Production settings match the exact hostname and trusted ingress.
- [ ] Public HTTPS, CSRF and complete student quiz workflow pass.
- [ ] Origin is not publicly exposed; DB and Redis remain private.
- [ ] Database and media restore drills pass in isolation.
- [ ] Local host restart and network recovery are rehearsed.
- [ ] Realistic load test passes at the expected concurrency with headroom.
- [ ] Exam-day runbook is usable by an operator.

## 6. Recommended order

1. Phase B — stable hostname/ingress decision.
2. Phase C — Cloudflare client-IP compatibility, if applicable.
3. Phase D — token preflight and production environment.
4. Phase E — public hostname end-to-end tests.
5. Phase F — database/media recovery.
6. Phase G — local host operations.
7. Phase H — load/resilience.
8. Phases I/J only when migration to hosted infrastructure is desired.

**Do not repeat:** baseline Docker architecture, environment contract, DB roles, one-shot migration service, media authorization, or optional Cloudflare Compose profile unless a new audit demonstrates regression.
