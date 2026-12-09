# VPS Deployment Guide (`QuizApp_React`)

This guide runs the existing [Dockerfile](../../Dockerfile) and [docker-compose.yml](../../docker-compose.yml) stack on a Linux VPS using the same environment-variable contract described in [Deployment environment configuration](../../docs/DEPLOYMENT_CONFIGURATION.md).

Two ingress modes are supported without changing application code:

1. **Caddy reverse proxy (recommended direct-VPS ingress)** — publishes only ports `80` and `443` via [docker-compose.vps.yml](../../docker-compose.vps.yml) and [Caddyfile](Caddyfile).
2. **Cloudflare Tunnel ingress (zero open inbound web ports)** — uses the `cloudflare` profile in [docker-compose.yml](../../docker-compose.yml) instead of Caddy.

---

## 1. Prerequisites and host hardening

1. Provision a Linux VPS (for example Ubuntu 24.04 LTS) with Docker Engine and Docker Compose v2 plugin installed.
2. Enable Docker at boot so `restart: unless-stopped` services recover automatically after a VPS reboot:

   ```bash
   sudo systemctl enable --now docker
   ```

3. Harden SSH before opening the server to users:
   - Use a non-root sudo user with SSH key authentication only.
   - In `/etc/ssh/sshd_config` (or `/etc/ssh/sshd_config.d/99-hardening.conf`), set `PermitRootLogin no`, `PasswordAuthentication no`, and `KbdInteractiveAuthentication no`, then reload `sshd`.
   - Restrict SSH source IPs in your cloud security group / firewall where possible, and install `fail2ban` for SSH brute-force protection.
4. Configure host firewall rules (`ufw`) **before** starting public services:
   - **Caddy ingress:** allow only SSH (restricted if possible), `80/tcp`, and `443/tcp`:

     ```bash
     sudo ufw default deny incoming
     sudo ufw default allow outgoing
     sudo ufw allow OpenSSH
     sudo ufw allow 80/tcp
     sudo ufw allow 443/tcp
     sudo ufw enable
     ```

   - **Cloudflare Tunnel ingress:** allow only SSH; do **not** open `80/tcp`, `443/tcp`, `8000/tcp`, `5432/tcp`, or `6379/tcp`.
   - Never publish PostgreSQL (`5432`) or Redis (`6379`) on public interfaces. Keep the cloud provider security group aligned with `ufw`.

---

## 2. Environment contract (`.env`)

Copy `.env.example` to `.env` on the VPS with restrictive permissions (`chmod 600 .env`) and never commit it to Git.

Required production values for a domain such as `quiz.example.com`:

```dotenv
DEPLOYMENT_ENV=production
DEBUG=False
DEBUG_DOCKER=False
SECRET_KEY=<unique 50+ character random key>

DB_NAME=quiz_system_db
DB_USER=quizapp
DB_PASSWORD=<strong unique runtime password>
DB_ADMIN_USER=postgres
DB_ADMIN_PASSWORD=<strong unique admin password>
MIGRATIONS_DB_USER=quiz_migrator
MIGRATIONS_DB_PASSWORD=<strong unique migration password>
DB_HOST_DOCKER=db
DB_PORT=5432

REDIS_URL=redis://redis:6379/1

ALLOWED_HOSTS=quiz.example.com
CSRF_TRUSTED_ORIGINS=https://quiz.example.com
SITE_URL=https://quiz.example.com
SESSION_COOKIE_SECURE=True
CSRF_COOKIE_SECURE=True
SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https
SECURE_SSL_REDIRECT=True
TRUSTED_PROXY_HEADER=HTTP_X_FORWARDED_FOR
```

When using **Caddy** (`docker-compose.vps.yml`), also set:

```dotenv
VPS_DOMAIN=quiz.example.com
VPS_ACME_EMAIL=ops@example.com
VPS_MAX_BODY_SIZE=25MB
```

### Proxy trust and client IP handling

- `docker-compose.vps.yml` clears host port mappings on `web` (`ports: !override []`), so clients cannot bypass Caddy to spoof `X-Forwarded-Proto` or `X-Forwarded-For` directly against Gunicorn.
- [Caddyfile](Caddyfile) explicitly overwrites `X-Forwarded-For` with `{remote_host}` and `X-Forwarded-Proto` with `{scheme}` before forwarding to `web:8000`.
- If you later place Cloudflare or another CDN/proxy **in front of** Caddy, restrict ports `80`/`443` on the VPS firewall to that proxy's IP ranges and update Caddy's `trusted_proxies` / forwarded-IP configuration rather than blindly trusting client headers.

### Request limits, timeouts, and media routing

- **Upload size:** [Caddyfile](Caddyfile) sets `request_body { max_size {$VPS_MAX_BODY_SIZE:25MB} }`. Keep this aligned with allowed upload sizes (school branding is capped at 2 MiB in Django; question media/imports may need headroom).
- **Timeouts:** Caddy `transport http` uses `dial_timeout 10s` and `response_header_timeout` / `read_timeout` / `write_timeout` of `120s`, matching Gunicorn's `--timeout 120` in [entrypoint.sh](../../entrypoint.sh).
- **Media strategy:**
  - **Preferred:** Configure `MEDIA_STORAGE_BACKEND=s3` and `MEDIA_SERVE_FROM_DJANGO=False` with a private S3-compatible bucket (see [Deployment environment configuration](../../docs/DEPLOYMENT_CONFIGURATION.md)). Signed URLs expire after 5 minutes and do not stream through Caddy/Gunicorn.
  - **Persistent volume alternative:** Keep `MEDIA_STORAGE_BACKEND=filesystem` and `MEDIA_SERVE_FROM_DJANGO=True`. Caddy proxies `/media/*` to `web:8000` so Django enforces [can_access_uploaded_media](../../quiz_app/media_access.py). **Never** mount `media_data` into Caddy for unauthenticated `file_server` delivery, as that would expose private school and quiz files.

---

## 3. Starting the stack

### Option A — Caddy reverse proxy (ports 80/443)

Ensure DNS `A`/`AAAA` records for `VPS_DOMAIN` point to the VPS IP, then start the stack:

```bash
docker compose -f docker-compose.yml -f docker-compose.vps.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.vps.yml ps
docker compose -f docker-compose.yml -f docker-compose.vps.yml logs -f caddy web
```

### Option B — Cloudflare Tunnel on VPS (zero open web ports)

Keep `APP_BIND_ADDRESS=127.0.0.1` in `.env`, set `CLOUDFLARE_TUNNEL_TOKEN`, point the Cloudflare Tunnel public hostname to `http://web:8000`, and start without `docker-compose.vps.yml`:

```bash
docker compose --profile cloudflare up -d --build
docker compose --profile cloudflare ps
```

---

## 4. Health checks, logging, disk alerts, and resource limits

- **Restart policies:** Long-running services (`db`, `redis`, `web`, `finaliser`, `caddy` / `cloudflared`) use `restart: unless-stopped`. One-shot jobs (`db-roles`, `migrate`) use `restart: "no"`.
- **Health checks:**
  - `db`: `pg_isready`
  - `redis`: `redis-cli ping`
  - `web`: TCP socket liveness on `127.0.0.1:$PORT`
  - `finaliser`: `/tmp/finaliser-heartbeat` freshness (< 180s)
  - `caddy`: `wget -q -O /dev/null http://127.0.0.1:2019/config/`
- **Log rotation:** All services use Docker `json-file` with `max-size: "10m"` and `max-file: "5"` (50 MiB max per service).
- **Resource limits:** [docker-compose.vps.yml](../../docker-compose.vps.yml) defines parameterized `mem_limit` and `cpus` defaults (`WEB_MEM_LIMIT`, `WEB_CPUS`, `DB_MEM_LIMIT`, `DB_CPUS`, `REDIS_MEM_LIMIT`, `FINALISER_MEM_LIMIT`, `CADDY_MEM_LIMIT`). Treat these as initial bounds only: measure actual memory/CPU during Phase 7 load and soak tests on the target VPS and adjust `WEB_CONCURRENCY` and limits accordingly.
- **Disk and uptime monitoring:**
  - Set up host disk-space alerts (warning at 75%, critical at 85% used) covering `/var/lib/docker/volumes` (`postgres_data`, `media_data`, `caddy_data`).
  - Configure external uptime probes against `https://<VPS_DOMAIN>/` and alert on `finaliser` / backup failures.

---

## 5. Backups, restore drills, and operational runbook

### Off-host backups

Follow the encrypted custom-format PostgreSQL dump and media sync/backup procedure in [Deployment environment configuration](../../docs/DEPLOYMENT_CONFIGURATION.md#database-backups-and-restore-drills):

- Schedule daily automated PostgreSQL dumps (`pg_dump -Fc`) encrypted with `age` and shipped off-host (object storage or separate backup server), plus media backups (`media_data` or S3 versioning/replication).
- Always take a pre-release backup before running migrations or schema updates.
- Rehearse restoring into an isolated non-production environment before going live and periodically afterward.

### Release and migration runbook

1. Schedule updates outside active exam windows (there is no verified freeze for new exam starts while preserving active attempts).
2. Take a verified PostgreSQL backup and media snapshot/sync.
3. Pull the release commit and rebuild/run one-shot bootstrap + migration services:

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.vps.yml build
   docker compose -f docker-compose.yml -f docker-compose.vps.yml up --exit-code-from db-roles db-roles
   docker compose -f docker-compose.yml -f docker-compose.vps.yml up --exit-code-from migrate migrate
   docker compose -f docker-compose.yml -f docker-compose.vps.yml up -d
   ```

4. Verify service health (`ps`), logs (`logs --tail 50 web finaliser caddy`), HTTPS login, CSRF-protected POSTs, a quiz start/autosave/submit flow, results, and authorized/unauthorized `/media/` access.
5. Verify reboot recovery on the VPS before admitting real students (`sudo reboot`, then confirm `docker compose ... ps` shows all long-running services `Up (healthy)` and HTTPS responds).
6. Run Phase 7 concurrency and soak tests on the actual VPS hardware before claiming target student concurrency.

### Rollback

- If application code must be rolled back and the migrated schema is backward-compatible, check out the previous commit/tag and run `docker compose -f docker-compose.yml -f docker-compose.vps.yml up -d --build web finaliser`.
- If a migration introduced an incompatible schema change, stop `web` and `finaliser`, restore the pre-release PostgreSQL backup and media state into a clean target (or restore per the documented procedure), and deploy the previous commit/tag.
