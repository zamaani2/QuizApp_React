# Local Hosting and Stable Public Address — Deep Repository Audit

**Repository:** `zamaani2/QuizApp_React`  
**Audit date:** 2026-12-08  
**Reviewed HEAD:** `b3df22ad1f6900d72aceb41ab3e40311a388e3e8`  
**Primary target:** Local Docker hosting  
**Address requirement:** Stable public hostname with HTTPS  
**Scope:** Repository source/configuration and documentation review. No application code, Compose configuration, secrets, DNS, infrastructure, or live database was changed.

## 1. Executive conclusion

The first portable-deployment implementation is substantially present. **Do not rebuild it from scratch or repeat its completed Copilot prompts.** The repository already contains:

- One multi-stage Docker image: React/Vite is built and packaged with Django.
- PostgreSQL 16, Redis 7, and the separate finaliser service.
- Separate database administrator, migration, and runtime roles.
- One-shot role-bootstrap and migration services.
- Persistent PostgreSQL and filesystem-media volumes.
- Environment-based configuration and Django production validation.
- Loopback-only default web-port publishing.
- An optional Cloudflare Tunnel Compose profile.

The application is **not yet ready for real student exams at a stable public hostname**. Remaining work includes selecting and configuring the hostname/ingress, resolving a Cloudflare client-IP/rate-limiting compatibility issue, public end-to-end testing, backup/media restore rehearsal, and load/resilience testing.

The reconciled deployment target is one local Docker host reached through a stable HTTPS hostname. VPS/Railway/Render remain future portability work, not prerequisites for this milestone.

### Readiness estimate

| Dimension | Assessment |
|---|---|
| Local Docker architecture | Implemented in repository |
| Stable public hostname and ingress | Not configured or verified |
| HTTPS and Django production settings | Configuration exists; live path unverified |
| Cloudflare client-IP/rate-limit compatibility | Targeted code change required before relying on IP throttling through Tunnel |
| Data persistence | Volumes and procedures documented |
| Backup and restore | Procedure documented; restore drill outstanding |
| Public application workflow | Not tested through a real hostname |
| Student concurrency and resilience | Not tested on the target host |

**Overall local stable-host deployment readiness: approximately 55%.** This is a judgement-based operational-readiness estimate, not a percentage of source-code lines or checkboxes. Repository implementation is further along than operational readiness.

## 2. Architecture verified

Files inspected:

- `Dockerfile`
- `docker-compose.yml`
- `entrypoint.sh`
- `.env.example`
- `quiz_system/settings.py`
- `quiz_system/urls.py`
- `quiz_app/rate_limiting.py`
- `docs/LOCAL_DOCKER_SETUP.md`
- `docs/DEPLOYMENT_CONFIGURATION.md`
- `PORTABLE_DEPLOYMENT_IMPLEMENTATION_PLAN.md`
- `QuizApp_Concurrency_Scaling_Plan.md`

### Current services

| Service | Responsibility | Exposure / persistence |
|---|---|---|
| `web` | Django/Gunicorn serves the built React application | Host port defaults to `127.0.0.1:8000`; media volume mounted |
| `db` | PostgreSQL 16 | Private Compose network; `postgres_data` volume |
| `db-roles` | One-shot database role bootstrap and grants | No public port |
| `migrate` | One-shot schema migration using migration credentials | Runs after role bootstrap |
| `redis` | Redis 7 cache | Private Compose network; no host port or persistent volume |
| `finaliser` | Expired-attempt finalisation loop | No public port; heartbeat health check |
| `cloudflared` | Optional Cloudflare Tunnel connector | Starts only with `cloudflare` profile; origin `http://web:8000` |

The frontend is built in the Node stage and copied into the Python/Django runtime image. A separate React container is not needed.

### Migration correction

The current `entrypoint.sh` runs `collectstatic` and then Gunicorn. It **does not run migrations**. Migrations now run in the one-shot `migrate` service after `db-roles` succeeds. Earlier plan text saying that ordinary web startup runs migrations is historical and must not be treated as current behavior.

### Persistence

- PostgreSQL: `postgres_data`.
- Filesystem uploads: `media_data`, mounted at `/app/media`.
- Static files: collected into the container filesystem and regenerated during web startup.
- Redis: disposable cache with no persistence volume. Do not make Redis the only durable store for irreplaceable exam answers or job state.
- Exports/spooled temporary files and the finaliser heartbeat are not durable storage.
- PostgreSQL dumps do not include uploaded media. Media needs a separate backup or private object-storage recovery plan.

## 3. Reconciliation matrix

| Workstream | Status | Audit result |
|---|---|---|
| Shared React/Django image | Implemented | Existing Dockerfile builds frontend and packages it with Django |
| PostgreSQL and Redis | Implemented | Private Compose networking |
| Finaliser | Implemented | Separate service |
| Database role bootstrap | Implemented | Admin, migration and runtime roles are distinct |
| One-shot migrations | Implemented | Separate `migrate` service |
| Environment contract | Implemented | `.env.example`, Compose and Django settings |
| Production startup validation | Implemented | DEBUG, key length, hosts, HTTPS origins, secure cookies and proxy SSL checks |
| Loopback-only origin port | Implemented | `APP_BIND_ADDRESS` defaults to `127.0.0.1` |
| Optional Cloudflare Tunnel | Implemented | Pinned image and internal origin `web:8000` |
| Tunnel token preflight | Outstanding hardening | Compose currently permits an empty token |
| Stable hostname | Outstanding | No hostname/DNS zone configured |
| Cloudflare client-IP handling | Code change required | Production currently permits only `HTTP_X_FORWARDED_FOR`; Cloudflare Tunnel guidance recommends `CF-Connecting-IP` |
| Public HTTPS/CSRF/student workflow | Outstanding | Must be tested through the selected hostname |
| Cloudflare Access policy | Optional, unverified | Must not block student flows |
| Database backup procedure | Documented | Encrypted/off-host retention and restore procedure described |
| Separate database restore | Outstanding | No completed restore drill evidenced |
| Media persistence/authorization | Implemented in code | Authorized media route and persistent volume |
| Media backup/restore rehearsal | Outstanding | DB dump alone is insufficient |
| S3-compatible media option | Implemented, provider unverified | Private signed URL settings exist |
| Health checks/log rotation | Implemented | Web check is TCP liveness; finaliser heartbeat; bounded Docker logs |
| External monitoring/alerts | Outstanding | No verified host-level alerts |
| Load/resilience tests | Outstanding | No measured run on selected local host |
| VPS/Railway/Render | Future scope | Not required for local stable-host milestone |

## 4. Findings requiring attention

### Finding 1 — Cloudflare Tunnel client IP and login rate limiting do not align

**Severity: High — resolve before relying on per-IP login throttling through Cloudflare Tunnel.**

Current code:

- `quiz_system/settings.py` permits only `HTTP_X_FORWARDED_FOR` as `TRUSTED_PROXY_HEADER` in production.
- `quiz_app/rate_limiting.py` reads the first address in the configured header.
- Cloudflare's Tunnel guidance says the origin sees the `cloudflared` process IP and recommends `CF-Connecting-IP` to retrieve the visitor IP.
- Cloudflare documents that `X-Forwarded-For` may contain a chain when an earlier proxy supplied that header. Reading the first item is not as reliable as the single-value `CF-Connecting-IP` header for this tunnel use case.

**Potential impact:** Many students may share one origin/connector IP rate-limit bucket. Alternatively, trusting a forwarded chain without confirming the actual proxy path can yield incorrect client-IP attribution.

**Required follow-up code change (not made in this documentation update):**

1. Add narrowly scoped production support for `HTTP_CF_CONNECTING_IP` as a trusted proxy header for the Cloudflare Tunnel deployment.
2. Keep `SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https` for HTTPS scheme detection only when the ingress overwrites that header.
3. Ensure the web origin cannot be reached directly from the public internet; keep host publishing loopback-only or remove host publication in a tunnel-only override.
4. Add tests for IPv4, IPv6, missing and malformed header values, and direct-origin fallback.
5. Confirm the actual Tunnel path supplies the header before configuring `TRUSTED_PROXY_HEADER=HTTP_CF_CONNECTING_IP`.
6. Never trust arbitrary client-supplied proxy headers.

**GitHub Copilot prompt:**

```text
Inspect quiz_system/settings.py and quiz_app/rate_limiting.py. Add narrowly scoped support for Cloudflare Tunnel's HTTP_CF_CONNECTING_IP as a production TRUSTED_PROXY_HEADER option while preserving the existing HTTP_X_FORWARDED_FOR option for other trusted proxies. Do not change login limits or authentication behavior. Validate the configured header against an explicit allowlist. Ensure get_client_ip parses exactly one IP for CF-Connecting-IP and handles invalid/missing values safely. Add tests for IPv4, IPv6, malformed/missing headers, and untrusted direct-origin requests. Update deployment documentation to state that this header may only be trusted when requests reach Django through the intended Cloudflare Tunnel ingress and the origin cannot be reached publicly. Do not claim the header behavior is verified until tested through the actual tunnel.
```

### Finding 2 — Cloudflare token is optional to Compose interpolation

**Severity: Medium.**

Compose currently uses:

```yaml
TUNNEL_TOKEN: ${CLOUDFLARE_TUNNEL_TOKEN:-}
```

This permits an empty token during Compose configuration. The container may start and repeatedly fail instead of giving a clear preflight error.

**Action:** Add a fail-fast token check in a future Compose/configuration change or safe preflight script. Never print the token. Until then, verify privately that the ignored `.env` contains a non-empty token before starting the profile. Review logs locally; do not paste unredacted tunnel output into tickets or chat.

### Finding 3 — Stable hostname is separate from the Tunnel container

**Severity: High for the selected requirement.**

The repository has a Tunnel connector, but it cannot create the stable hostname or DNS zone.

| Path | Stable address | CGNAT compatible? | Requirements / trade-off |
|---|---|---|---|
| Cloudflare named Tunnel | Yes | Yes | Hostname on a domain/zone configured in Cloudflare, named tunnel, token and published hostname route |
| DuckDNS + direct reverse proxy | Yes | No, if CGNAT blocks inbound traffic | Publicly reachable IP, router port forwarding, firewall, TLS reverse proxy and dynamic DNS updater |
| Another persistent tunnel provider | Provider-dependent | Usually | Verify reserved hostname, HTTPS, quotas, connection duration, bandwidth, terms and operational reliability |
| Cloudflare Quick Tunnel | No | Yes | Temporary random URL; testing only, not the selected stable-address solution |

A DuckDNS hostname is not automatically a Cloudflare-managed zone and cannot simply be substituted as the hostname for a Cloudflare named Tunnel. Do not document those options as interchangeable.

**Network discovery before choosing:**

- Establish whether the host is behind a router and whether you control its settings.
- Compare the router WAN IPv4 address with the public IPv4 address reported by an external IP-check service.
- If they differ, or the WAN address is private/shared, investigate CGNAT or double NAT with the ISP.
- Confirm whether inbound TCP 80/443 can be forwarded and whether the ISP blocks those ports.
- If CGNAT is present, use an outbound tunnel; direct DuckDNS port forwarding does not bypass CGNAT.
- Confirm the host can remain powered on and connected during exam sessions.

**Operator decision checklist — Phase B remains NOT CONFIGURED until every applicable item is evidenced:**

- [x] Run the read-only local network audit:
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\phase-b-network-audit.ps1
  ```
- [ ] Record the router WAN IPv4 from the router administrator page.
- [ ] Identify the router and confirm whether its administrator settings are accessible.
- [ ] Record the router WAN IPv4 and compare it with the public IPv4 from an external IP-check service. If they differ, or the WAN address is private/shared, ask the ISP whether CGNAT or double NAT is in use.
- [ ] Confirm whether inbound TCP 80/443 can be forwarded and whether the ISP blocks either port.
- [ ] Confirm the host, power, router and internet connection can stay available during exam sessions, including recovery after interruption.
- [ ] Record hostname/domain ownership and select an ingress path using the comparison below. Do not treat a DuckDNS name as a Cloudflare-managed DNS zone.
- [ ] After configuration, verify the public DNS route resolves to the intended provider and document how the origin is protected from direct public access.
- [ ] Record the chosen provider, hostname, required account/configuration prerequisites and operational limits. Do not record or share tunnel tokens or other secrets.

| Choice | Stable URL | CGNAT | Required check before selection |
|---|---|---|---|
| Cloudflare named Tunnel | Yes | Works behind CGNAT | Hostname on a domain/zone configured in Cloudflare, named tunnel, private token and published hostname route |
| DuckDNS + direct TLS reverse proxy | Yes | Does not bypass CGNAT | Public inbound IP, router forwarding, firewall, TLS reverse proxy and dynamic DNS updater |
| Other persistent tunnel | Provider-dependent | Usually works | Verify reserved hostname, HTTPS, uptime/quotas, bandwidth and current provider terms |
| Cloudflare Quick Tunnel | No | Works | Random temporary URL; testing only |

Read-only recon on 2026-12-09 found the host behind `192.168.0.1` on a private Wi-Fi address (`192.168.0.108`) and confirmed that the router administration page is reachable. The external public IPv4 lookup returned `143.105.209.239`. These findings establish the LAN/public separation but do not establish the router WAN IPv4 or whether CGNAT/double NAT is present. Re-run `scripts\phase-b-network-audit.ps1` after network changes. Keep the gate open until the operator records the router WAN IPv4, ISP result, inbound 80/443 result, hostname ownership and selected provider/hostname.

On 2026-12-09, `quizapp.bid` was confirmed as a newly registered Cloudflare-managed domain with Cloudflare nameservers. DNS resolves to Cloudflare, and the connected named Tunnel reports its public route to `http://web:8000`. Django's public-host variables use `quizapp.bid`, and `SECURE_SSL_REDIRECT=True` is enabled. The local HTTP route returns a 301 redirect to HTTPS, but the HTTPS TLS handshake currently fails from the audit host while a control handshake to `www.cloudflare.com` succeeds. Check Cloudflare **SSL/TLS → Edge Certificates** and wait for Universal SSL to become active, then re-test HTTPS externally. Do not mark Phase B complete until TLS succeeds and host availability/origin-isolation evidence is recorded.

### Finding 4 — Local hosting is a single-host availability risk

A tunnel avoids inbound port forwarding but does not make the local computer highly available. The host, Docker engine, power, router, ISP and tunnel provider are all part of the service.

Before real exams, provide:

- Stable host LAN address and router DHCP reservation.
- Wired Ethernet where practical.
- Reliable power/UPS and automatic recovery after power restoration.
- Docker Engine/Desktop configured to start after reboot.
- Compose restart policies and a documented startup check.
- Host disk-space and backup monitoring.
- A tested recovery procedure after host restart and internet interruption.
- An exam-day operator who can distinguish host, ISP, tunnel and application failures.

### Finding 5 — Health checks are liveness checks, not full readiness monitoring

The Compose web health check opens a TCP socket to Gunicorn. It does not prove the public hostname, HTTPS, CSRF, PostgreSQL queries, Redis, media authorization or student workflows are healthy. Keep this check, but do not describe it as end-to-end readiness.

### Finding 6 — Database and media recovery are separate

The existing backup guide correctly notes that PostgreSQL dumps do not include media. The `media_data` volume must be backed up separately, or media must be in private object storage with its own recovery policy. Restore into isolated database and media targets; never test restore over the live school database or production media bucket.

## 5. Recommended implementation order

Do not repeat the already completed baseline, environment-contract or Compose-profile work.

1. Resolve the address/ingress decision: domain/hostname ownership and ISP/CGNAT status.
2. Fix and test Cloudflare client-IP handling if Cloudflare Tunnel is selected.
3. Add fail-fast token preflight.
4. Prepare local production environment values privately: `DEPLOYMENT_ENV=production`, `DEBUG_DOCKER=False`, unique long `SECRET_KEY`, exact hostname in `ALLOWED_HOSTS`, exact HTTPS origin in `CSRF_TRUSTED_ORIGINS`, HTTPS `SITE_URL`, secure cookies and verified proxy headers.
5. Start the local stack/tunnel only after a verified database backup exists.
6. Verify ingress and origin isolation. Public hostname works; direct origin is not publicly reachable; PostgreSQL and Redis remain private.
7. Test login/logout, CSRF-protected actions, quiz start/resume, navigation, autosave, submission, finaliser, results, authorized media and required email flows through the public hostname.
8. Run database and media restore drills into an isolated recovery environment.
9. Run staged load/resilience tests at 10, 25, 50, 75 and 100 simulated students on the actual host. Stop if correctness or resource headroom fails.
10. Write and rehearse the exam-day runbook, including host restart and ISP/tunnel interruption.

### Cloudflare Tunnel environment template

Apply only after the client-IP code change and live header test:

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

This is a template, not a ready-to-paste configuration. Keep the tunnel token and all database/application secrets only in the ignored local `.env` or a secret store. Do not set the Cloudflare-specific client-IP variable until the code change and live header test are complete.

## 6. Verification commands

Run from the repository root. These commands were not executed as part of this source audit.

### Compose validation

```powershell
docker compose config --quiet
docker compose --profile cloudflare config --quiet
```

Do not paste full `docker compose config` output into chat or tickets; interpolated secrets may appear.

### Start and inspect

```powershell
docker compose up -d --build
docker compose ps
docker compose logs --tail 100 web
docker compose logs --tail 100 migrate
docker compose logs --tail 100 finaliser
```

Only after token and hostname setup:

```powershell
docker compose --profile cloudflare up -d
docker compose ps
docker compose logs --tail 100 cloudflared
```

Review logs privately before sharing.

### Functional smoke tests

- Open the public HTTPS hostname from a device outside the local Wi-Fi/LAN.
- Sign in and sign out using expected roles.
- Confirm CSRF-protected actions succeed.
- Start a test quiz, navigate, save answers, reload/resume, submit and inspect results.
- Confirm expired attempts are handled by the finaliser.
- Confirm authorized profile/school/question media works and unauthorized media returns 404.
- Confirm password reset/email delivery if required.
- Confirm no unintended public origin port exists.

### Persistence and recovery

- Take an encrypted PostgreSQL backup and copy it off the local host.
- Back up `media_data` separately or verify object-store recovery/versioning.
- Restore both into an isolated test environment.
- Verify schools, users, quizzes, attempts, responses, results and representative media.
- Record recovery time and missing data.

### Load and resilience

Use non-production data and realistic workflow scripts, not only page GETs. Measure p50/p95/p99, HTTP errors, save/submit integrity, CPU, memory, disk, DB connections, Redis and finaliser lag. Test host restart and brief network interruption. Never run load tests against the live exam database.

## 7. Future scope

VPS reverse-proxy implementation, Railway/Render deployment, horizontal scaling, and capacity claims are not prerequisites for this local milestone. Preserve them as future portability work. Do not rewrite application business logic, grading, authentication or RBAC for this deployment task.

## 8. References

Repository:
- [Portable deployment implementation plan](../PORTABLE_DEPLOYMENT_IMPLEMENTATION_PLAN.md)
- [Local Docker setup](LOCAL_DOCKER_SETUP.md)
- [Deployment configuration](DEPLOYMENT_CONFIGURATION.md)
- [Concurrency and scaling plan](../QuizApp_Concurrency_Scaling_Plan.md)

Cloudflare:
- https://developers.cloudflare.com/fundamentals/reference/http-headers/
- https://developers.cloudflare.com/cloudflare-one/networks/connectivity-options/
- https://developers.cloudflare.com/support/troubleshooting/restoring-visitor-ips/restoring-original-visitor-ips/

**Audit result:** Existing deployment work is retained. The next work is to resolve stable-host ingress, close the Cloudflare client-IP compatibility gap, and complete operational verification.
