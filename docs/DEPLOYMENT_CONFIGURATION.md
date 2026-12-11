# Deployment environment configuration

Use the same application image with environment-specific values supplied by Compose, the host, or the hosting provider. Do not edit Python settings or commit real `.env` files to configure a deployment.

## Secrets and local development

Copy `.env.example` to `.env`. The sample intentionally leaves `SECRET_KEY`, `DB_PASSWORD`, `DB_ADMIN_PASSWORD`, and `MIGRATIONS_DB_PASSWORD` blank.

Generate a key privately:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(64))"
```

Keep `.env` and all production secrets private. The Docker build excludes them. Never place credentials, tunnel tokens, reset links or student data in source files, Copilot prompts, public logs or support tickets.

## Required application settings

| Variable | Required / default | Purpose |
|---|---|---|
| `DEPLOYMENT_ENV` | `local`; set `production` for internet-facing use | Enables production startup validation |
| `SECRET_KEY` | Required by Compose; production minimum 50 characters | Django signing secret |
| `DATABASE_URL` | Optional alternative to `DB_*` | Hosted database connection URL |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST` | Required when production has no `DATABASE_URL` | Runtime database role |
| `DB_ADMIN_USER`, `DB_ADMIN_PASSWORD` | Required by local Compose | Local PostgreSQL bootstrap administrator |
| `MIGRATIONS_DB_USER`, `MIGRATIONS_DB_PASSWORD` | Required by local Compose | Schema migration role |
| `REDIS_URL` | Compose defaults to `redis://redis:6379/1`; required when DEBUG is off | Cache connection |
| `ALLOWED_HOSTS` | Explicit hostnames when DEBUG is off | Comma-separated hostnames, no scheme/path |
| `CSRF_TRUSTED_ORIGINS` | Exact HTTPS origins in production | Comma-separated browser origins |
| `SITE_URL` | Defaults to local URL | Canonical URL used in links/email |

The local Compose database host is `db`. The database administrator, runtime application and migration roles must remain distinct. The one-shot `db-roles` service provisions roles; `migrate` applies schema migrations once before web/finaliser start. The current `entrypoint.sh` runs `collectstatic` and Gunicorn only.

## Production HTTPS settings

For an HTTPS deployment behind a trusted TLS-terminating ingress:

```dotenv
DEPLOYMENT_ENV=production
DEBUG_DOCKER=False
SECRET_KEY=<unique-random-secret-at-least-50-characters>
ALLOWED_HOSTS=<exact-public-hostname>
CSRF_TRUSTED_ORIGINS=https://<exact-public-hostname>
SITE_URL=https://<exact-public-hostname>
SESSION_COOKIE_SECURE=True
CSRF_COOKIE_SECURE=True
SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https
```

Django production settings reject DEBUG, short keys, wildcard/local hosts, non-HTTPS canonical/CSRF origins, insecure cookies and missing/incorrect proxy SSL configuration. These checks validate settings; they do not prove that the live proxy actually overwrites the header.

Only trust forwarded scheme headers when the selected ingress overwrites them and the origin cannot be reached directly from untrusted clients.

## Proxy client-IP settings — Cloudflare Tunnel and reverse proxies

`TRUSTED_PROXY_HEADER` controls the header read by `quiz_app/rate_limiting.py` for client IP attribution. In production (`DEPLOYMENT_ENV=production`), Django allowlists only `HTTP_X_FORWARDED_FOR` and `HTTP_CF_CONNECTING_IP`:

- **`HTTP_CF_CONNECTING_IP` (Cloudflare Tunnel):** Parses exactly one valid IPv4 or IPv6 address using `ipaddress.ip_address` (comma-separated chains, hostnames, and malformed values are rejected and fall back safely to `REMOTE_ADDR`). Set this only after confirming via a live Tunnel request that `CF-Connecting-IP` reaches Django and that direct origin access is blocked (`APP_BIND_ADDRESS=127.0.0.1`).
- **`HTTP_X_FORWARDED_FOR` (other trusted reverse proxies such as Caddy):** Reads the first comma-separated IP address in the header. Use only when the reverse proxy overwrites client-supplied `X-Forwarded-For` headers and direct origin access is blocked.
- Keep `SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https` for scheme detection only after confirming the ingress overwrites it.
- Never trust arbitrary client-supplied forwarding headers.

See [Local stable-hostname audit](LOCAL_STABLE_HOSTNAME_AUDIT.md).

## Stable hostname and ingress

The DNS hostname and the ingress tunnel/proxy are separate dependencies.

| Option | Stable hostname | Network requirement |
|---|---|---|
| Cloudflare named Tunnel | Yes | Hostname on a domain/zone configured in Cloudflare; works behind CGNAT |
| DuckDNS + direct TLS reverse proxy | Yes | Public reachable IP and inbound port forwarding; does not bypass CGNAT |
| Other persistent tunnel provider | Provider-dependent | Verify reserved hostname, HTTPS, limits, uptime and terms |
| Cloudflare Quick Tunnel | No | Temporary random URL; development/testing only |

A DuckDNS hostname is not automatically a Cloudflare-managed DNS zone. Do not treat DuckDNS and Cloudflare named Tunnel hostnames as interchangeable.

## Optional settings

- `DEBUG_DOCKER`: Compose DEBUG value; keep false for public hosting.
- `APP_BIND_ADDRESS`: host interface published by Compose; defaults to `127.0.0.1`. Use `0.0.0.0` only for intentional trusted-LAN access, not tunnel-only hosting.
- `LAN_HTTP_BIND_ADDRESS`, `LAN_HTTP_PORT`, `LAN_HTTP_HOSTNAME`, `LAN_HTTP_EXTRA_ALLOWED_HOSTS`: optional second web process, enabled only by `docker compose --profile lan-http up -d web-lan`. The bind address controls which host interfaces listen; hostname and extra hosts are allowed only by the LAN Django service. A wildcard bind (`0.0.0.0`) must be paired with firewall restrictions to the trusted subnet. This endpoint uses HTTP and non-secure cookies; credentials and traffic are visible to LAN observers. It shares application data with the public service but uses an isolated session cache.
- `APP_PORT`: host port. `PORT`: Gunicorn container port. The current Cloudflare origin defaults to `http://web:8000`; keep `PORT=8000` unless the tunnel origin is changed too.
- `PGADMIN_DEFAULT_EMAIL`, `PGADMIN_DEFAULT_PASSWORD`, `PGADMIN_PORT`: local-only pgAdmin login and port, used only with `docker compose --profile database-ui`. pgAdmin binds to loopback and should not be exposed publicly.
- `WEB_CONCURRENCY`: Gunicorn worker count.
- `CLOUDFLARE_TUNNEL_TOKEN`: required when starting the optional `cloudflare` profile; `cloudflared-preflight` fails fast before `cloudflared` starts if the variable is missing or blank (without printing its value), while normal Compose without `--profile cloudflare` ignores an empty value. Store it only in ignored `.env` or a secret manager. Never print it.
- `AUTH_LOGIN_USER_LIMIT`, `AUTH_LOGIN_IP_LIMIT`, `AUTH_WINDOW_SECONDS`, `TEMP_PASSWORD_MAX_BATCH`: authentication throttle/batch settings.
- `MEDIA_STORAGE_BACKEND`: `filesystem` locally or `s3` for private S3-compatible storage.
- `MEDIA_SERVE_FROM_DJANGO`: filesystem media delivery switch; S3 mode rejects enabling it.
- `AWS_STORAGE_BUCKET_NAME`, `AWS_S3_REGION_NAME`, `AWS_S3_ENDPOINT_URL`, `AWS_S3_ADDRESSING_STYLE`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`: S3-compatible storage settings. Keep bucket private; signed URLs are short-lived bearer links.

## Health checks and operations

The Compose web health check opens a TCP connection to Gunicorn. It is a liveness check only. It does not prove public HTTPS, CSRF, database/Redis readiness, media authorization or a successful quiz workflow.

Compose log rotation bounds local Docker log files; it is not external monitoring. Configure host-level alerts for application availability, disk space, backup age/failure, host memory and tunnel connectivity.

## Database backups and restore

The existing procedure defines encrypted off-host PostgreSQL backups, retention and isolated restore. A PostgreSQL dump does **not** include the `media_data` volume. Back up filesystem media separately or verify private object-storage backup/versioning. Rehearse both restores in an isolated test environment, never over production.

## Deployment target

The current target is local Docker with a stable public HTTPS hostname. VPS, Railway and Render remain future portability options. Do not implement them as a prerequisite for the local deployment milestone.
