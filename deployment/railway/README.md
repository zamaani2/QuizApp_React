# Railway Deployment Guide (`QuizApp_React`)

Deploy the existing [Dockerfile](../../Dockerfile) on Railway using separate services for `web` and `finaliser`, plus managed PostgreSQL and Redis. Do **not** deploy `docker-compose.yml` directly on Railway.

---

## 1. Service topology

1. **Managed PostgreSQL:** Provision Railway Postgres and copy its **private** internal connection URL (`DATABASE_URL` via Railway service reference, e.g. `${{Postgres.DATABASE_URL}}`).
2. **Managed Redis:** Provision Railway Redis and copy its **private** internal URL (`REDIS_URL`, e.g. `${{Redis.REDIS_URL}}`).
3. **Web service (`web`):**
   - **Builder:** `Dockerfile` at repository root.
   - **Start command:** Leave empty to use `/app/entrypoint.sh` (runs `collectstatic --noinput` then Gunicorn on `0.0.0.0:${PORT:-8000}`).
   - **Pre-deploy / release command:** `python manage.py migrate --noinput` (runs once per release before routing traffic to new containers).
   - **Networking:** Public HTTP/HTTPS domain attached to this service only; Railway assigns `PORT` dynamically and `entrypoint.sh` binds `0.0.0.0:${PORT:-8000}`.
4. **Worker service (`finaliser`):**
   - **Source / Builder:** Same repository and `Dockerfile` (no public domain / no exposed port).
   - **Replica count:** **1** logical instance only. (`finalise_expired_attempts` uses `select_for_update()`, so duplicate instances would contend on row locks.)
   - **Start command:**
     ```sh
     sh -c 'while true; do python manage.py finalise_expired_attempts --heartbeat-file /tmp/finaliser-heartbeat; sleep 60; done'
     ```
     ([entrypoint.sh](../../entrypoint.sh) executes passed arguments directly via `exec "$@"`, bypassing `collectstatic` and Gunicorn.)

---

## 2. Environment variables and secrets

Set all secrets in the Railway dashboard or CLI (**never** commit `.env`). Apply shared variables to both `web` and `finaliser`:

```dotenv
DEPLOYMENT_ENV=production
DEBUG=False
SECRET_KEY=<unique 50+ character random string>

DATABASE_URL=${{Postgres.DATABASE_URL}}
REDIS_URL=${{Redis.REDIS_URL}}

ALLOWED_HOSTS=<your-service>.up.railway.app,<custom-domain>
CSRF_TRUSTED_ORIGINS=https://<your-service>.up.railway.app,https://<custom-domain>
SITE_URL=https://<primary-domain>

SESSION_COOKIE_SECURE=True
CSRF_COOKIE_SECURE=True
SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https
SECURE_SSL_REDIRECT=False
TRUSTED_PROXY_HEADER=HTTP_X_FORWARDED_FOR

WEB_CONCURRENCY=3
```

> **Note on `SECURE_SSL_REDIRECT`:** Railway's edge proxy terminates TLS and redirects HTTP to HTTPS at the edge. Keep `SECURE_SSL_REDIRECT=False` if Railway's internal health-check probe hits `http://<container>:$PORT/` without `X-Forwarded-Proto: https` (otherwise Django returns `301`). Verify health-check status codes in Railway logs before enabling `SECURE_SSL_REDIRECT=True`.

> **Least-privilege database roles:** Where Railway Postgres allows custom roles, provision separate migration and runtime DML roles (modeled after [bootstrap_roles.sql](../postgres/bootstrap_roles.sql)) and supply the migration-role URL only to the pre-deploy migration command.

---

## 3. Media persistence (required — container filesystem is ephemeral)

Railway container filesystems are **ephemeral** and reset on every redeploy or restart. Use private S3-compatible object storage (e.g., AWS S3, Cloudflare R2, Backblaze B2):

```dotenv
MEDIA_STORAGE_BACKEND=s3
MEDIA_SERVE_FROM_DJANGO=False
AWS_STORAGE_BUCKET_NAME=<private-bucket-name>
AWS_S3_REGION_NAME=<region-or-auto>
AWS_S3_ENDPOINT_URL=https://<s3-compatible-endpoint>
AWS_S3_ADDRESSING_STYLE=auto
AWS_ACCESS_KEY_ID=<secret>
AWS_SECRET_ACCESS_KEY=<secret>
```

Keep the bucket private (no public ACL or unsigned CDN). Django generates 5-minute SigV4 signed URLs ([settings.py](../../quiz_system/settings.py)). If you ever use a Railway Volume instead of S3, mount it at `/app/media`, set `MEDIA_STORAGE_BACKEND=filesystem` and `MEDIA_SERVE_FROM_DJANGO=True`, and keep `web` at 1 replica because mounted volumes cannot be shared across multiple horizontal replicas.

---

## 4. Health checks, graceful shutdown, and platform limits

- **Health check path:** Configure `/` as the HTTP health check path on `web` (ensure `ALLOWED_HOSTS` includes the Railway health-check host or domain, and confirm `200` response). Gunicorn handles `SIGTERM` gracefully during rolling deploys (`30s` default graceful timeout).
- **Connection pooling:** Under `DATABASE_URL`, [settings.py](../../quiz_system/settings.py#L163-L167) sets `conn_max_age=600` with `ssl_require=True`. Ensure `WEB_CONCURRENCY` plus `finaliser` fits well inside your Railway Postgres `max_connections` limit.
- **Outbound email:** Railway blocks or restricts outbound TCP port `25` on many plans. Configure transactional SMTP on port `587` (`EMAIL_USE_TLS=True`, `EMAIL_USE_SSL=False`) or `465` (`EMAIL_USE_SSL=True`).
- **Backups:** Export scheduled logical PostgreSQL dumps (`pg_dump -Fc`) off-platform in addition to Railway snapshots, and enable S3 versioning/backups for uploaded media.

---

## 5. Parity checklist against local Docker

| Concern | Local Docker (`docker-compose.yml`) | Railway |
|---|---|---|
| Image | Multi-stage `Dockerfile` | Same `Dockerfile` |
| Web command | `/app/entrypoint.sh` (`PORT=8000`) | `/app/entrypoint.sh` (dynamic `$PORT`) |
| Migrations | One-shot `migrate` service | Pre-deploy command (`python manage.py migrate --noinput`) |
| Finaliser | Separate `finaliser` container (1 replica) | Separate worker service (1 replica, `exec "$@"` override) |
| Database | Private Compose Postgres 16 | Private Railway Managed Postgres (`DATABASE_URL`) |
| Redis | Private Compose Redis 7 (`redis://redis:6379/1`) | Private Railway Managed Redis (`REDIS_URL`) |
| Media | `media_data` volume (`filesystem`) | Private S3-compatible bucket (`MEDIA_STORAGE_BACKEND=s3`) |
| TLS / Proxy | Loopback / Caddy / Cloudflare Tunnel | Railway Edge HTTPS (`HTTP_X_FORWARDED_PROTO,https`) |
