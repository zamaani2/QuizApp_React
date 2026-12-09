# Render Deployment Guide (`QuizApp_React`)

Deploy the existing [Dockerfile](../../Dockerfile) on Render as a **Web Service** (`web`) plus a **Background Worker** (`finaliser`), connected privately to Render PostgreSQL and Render Key Value (Redis). Do **not** assume `docker-compose.yml` runs on Render.

---

## 1. Service topology

1. **Render PostgreSQL:** Provision a managed PostgreSQL instance in the same region. Use its **Internal Database URL** (`DATABASE_URL`) so traffic stays on Render's private network.
2. **Render Key Value (Redis):** Provision a private Key Value / Redis instance in the same region and copy its **Internal Redis URL** (`REDIS_URL`, `redis://` or `rediss://`).
3. **Web Service (`web`):**
   - **Environment / Runtime:** `Docker` (uses root [Dockerfile](../../Dockerfile)).
   - **Pre-Deploy Command:** `python manage.py migrate --noinput` (runs once before zero-downtime swap; requires [entrypoint.sh](../../entrypoint.sh) argument passthrough).
   - **Docker Command:** Leave blank so `/app/entrypoint.sh` runs `collectstatic --noinput` and starts Gunicorn on `0.0.0.0:${PORT:-8000}` (Render supplies `PORT`, commonly `10000`).
4. **Background Worker (`finaliser`):**
   - **Environment / Runtime:** `Docker` (same repository & [Dockerfile](../../Dockerfile); no public URL).
   - **Instances:** **1** instance only (do not autoscale `finaliser`).
   - **Docker Command:**
     ```sh
     sh -c 'while true; do python manage.py finalise_expired_attempts --heartbeat-file /tmp/finaliser-heartbeat; sleep 60; done'
     ```
     ([entrypoint.sh](../../entrypoint.sh) detects passed arguments and runs `exec "$@"` directly instead of starting Gunicorn.)

---

## 2. Environment variables and secrets

Set environment variables via the Render Dashboard or Environment Groups (**never** commit `.env`):

```dotenv
DEPLOYMENT_ENV=production
DEBUG=False
SECRET_KEY=<unique 50+ character random string>

DATABASE_URL=<Render Internal Postgres URL>
REDIS_URL=<Render Internal Redis URL>

ALLOWED_HOSTS=<your-service>.onrender.com,<custom-domain>
CSRF_TRUSTED_ORIGINS=https://<your-service>.onrender.com,https://<custom-domain>
SITE_URL=https://<primary-domain>

SESSION_COOKIE_SECURE=True
CSRF_COOKIE_SECURE=True
SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https
SECURE_SSL_REDIRECT=False
TRUSTED_PROXY_HEADER=HTTP_X_FORWARDED_FOR

WEB_CONCURRENCY=3
```

> **Note on `SECURE_SSL_REDIRECT`:** Render terminates TLS at its edge router and redirects HTTP to HTTPS automatically. Leave `SECURE_SSL_REDIRECT=False` unless you verify Render's internal health-check probe passes with it enabled (Render's internal HTTP health check hits the container directly without TLS).

> **Database roles:** If using Render PostgreSQL's default owner role, plan least-privilege role separation ([bootstrap_roles.sql](../postgres/bootstrap_roles.sql)) if supported by your database tier, and use the migration role URL only in the Pre-Deploy Command.

---

## 3. Media persistence (required — container filesystem is ephemeral)

Render web service filesystems are ephemeral across deploys, restarts, and scaling events:

- **Preferred (portable, supports multi-instance scaling):** Private S3-compatible object storage:
  ```dotenv
  MEDIA_STORAGE_BACKEND=s3
  MEDIA_SERVE_FROM_DJANGO=False
  AWS_STORAGE_BUCKET_NAME=<private-bucket-name>
  AWS_S3_REGION_NAME=<region>
  AWS_S3_ENDPOINT_URL=https://<s3-compatible-endpoint>
  AWS_S3_ADDRESSING_STYLE=auto
  AWS_ACCESS_KEY_ID=<secret>
  AWS_SECRET_ACCESS_KEY=<secret>
  ```
- **Alternative (single-instance `web` only):** Attach a Render Persistent Disk mounted at `/app/media` (`MEDIA_STORAGE_BACKEND=filesystem`, `MEDIA_SERVE_FROM_DJANGO=True`). Render persistent disks attach to a single service instance (zero-downtime rolling deploys and horizontal scaling require S3 instead).

---

## 4. Health checks, graceful shutdown, and platform limits

- **Health Check Path:** Set `Health Check Path` to `/`. Confirm `ALLOWED_HOSTS` includes `<your-service>.onrender.com` and any custom domain; verify HTTP `200` during deploy.
- **Graceful shutdown:** Render sends `SIGTERM` before replacing an instance; Gunicorn drains active requests up to its graceful timeout, and `finalise_expired_attempts` commits each expired attempt atomically under `select_for_update()`.
- **Connection limits & pooling:** `DATABASE_URL` sets `conn_max_age=600` (`ssl_require=True`). Check your Render PostgreSQL plan's `max_connections` limit (`WEB_CONCURRENCY` workers + `finaliser` + pre-deploy migration).
- **Outbound email:** Use authenticated SMTP on port `587` (`EMAIL_USE_TLS=True`) or `465` (`EMAIL_USE_SSL=True`) rather than port `25`.
- **Backups:** Render PostgreSQL automated backups depend on plan tier; schedule independent off-host `pg_dump -Fc` encrypted backups and test restoring into an isolated database before going live.

---

## 5. Parity checklist against local Docker

| Concern | Local Docker (`docker-compose.yml`) | Render |
|---|---|---|
| Image | Multi-stage `Dockerfile` | Same `Dockerfile` |
| Web command | `/app/entrypoint.sh` (`PORT=8000`) | `/app/entrypoint.sh` (Render `$PORT`) |
| Migrations | One-shot `migrate` service | Render `Pre-Deploy Command` (`python manage.py migrate --noinput`) |
| Finaliser | Separate `finaliser` container (1 replica) | Render Background Worker (1 instance, `Docker Command` override) |
| Database | Private Compose Postgres 16 | Render Private Managed PostgreSQL (`DATABASE_URL`) |
| Redis | Private Compose Redis 7 (`redis://redis:6379/1`) | Render Private Key Value / Redis (`REDIS_URL`) |
| Media | `media_data` volume (`filesystem`) | Private S3-compatible bucket (or single-instance Render Disk) |
| TLS / Proxy | Loopback / Caddy / Cloudflare Tunnel | Render Edge TLS (`HTTP_X_FORWARDED_PROTO,https`) |
