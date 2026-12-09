# Deployment environment configuration

Use the same application image with environment-specific values supplied by
Compose, the host, or the hosting provider. Do not edit Python settings or
commit real `.env` files to configure a deployment.

## Secrets and local development

Copy `.env.example` to `.env` for local work. The sample intentionally leaves
`SECRET_KEY`, `DB_PASSWORD`, `DB_ADMIN_PASSWORD`, and
`MIGRATIONS_DB_PASSWORD` blank. Generate a development key with:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(64))"
```

Keep the resulting values private. `.env` and secret files are excluded from
Git and the Docker build context. Hosted deployments should use their secret
manager/environment settings for `SECRET_KEY`, database credentials, SMTP
credentials, and any future tunnel token. Never place production secrets in
Compose defaults, Docker build arguments, source files, or this guide.

For direct local Django development, `.env.example` has `DEBUG=True`; the
development-only secret fallback is not appropriate for deployment. Compose
uses `DEBUG_DOCKER` (default `False`) as the container's `DEBUG`. Set
`DEPLOYMENT_ENV=production` for every internet-facing runtime; settings then
fail closed unless production security requirements are met.

## Required application settings

| Variable | Required / default | Purpose |
|---|---|---|
| `DEPLOYMENT_ENV` | `local` by default; set to `production` for public deployments | Enables startup validation for production security settings. |
| `SECRET_KEY` | Required when `DEBUG=False`; required by Compose | Unique Django signing secret. Production requires at least 50 characters; generate and store it in a secret manager. |
| `DATABASE_URL` | Optional alternative to runtime `DB_*` settings | Django accepts provider connection URLs and prefers this when set. Compose passes it to web/finaliser. |
| `MIGRATIONS_DATABASE_URL` | Optional Compose release-migration URL | Used only by Compose's one-shot `migrate` service. For hosted release commands, set `DATABASE_URL` to the migration-role URL for that command. |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST` | Required when `DEBUG=False` and no `DATABASE_URL` is set | `DB_USER`/`DB_PASSWORD` are the restricted application runtime role. `DB_PORT` defaults to 5432. |
| `DB_ADMIN_USER`, `DB_ADMIN_PASSWORD` | Required by local Compose | PostgreSQL administrator used only for local role bootstrap. Do not pass these to app services or hosted runtimes. |
| `MIGRATIONS_DB_USER`, `MIGRATIONS_DB_PASSWORD` | Required by local Compose | Dedicated schema migration role; do not use it as the runtime app credential. |
| `REDIS_URL` | Required when `DEBUG=False`; Compose defaults to `redis://redis:6379/1` | Shared cache used by authentication throttles. Use the private URL from the Redis provider; use its TLS/authenticated URL as provided. |
| `ALLOWED_HOSTS` | At least one host when `DEBUG=False` | Comma-separated hostnames, without schemes or paths. Wildcards are discarded by settings and are not a production shortcut. |
| `CSRF_TRUSTED_ORIGINS` | Required in production | Comma-separated exact HTTPS origins; production rejects wildcard, HTTP, or path-bearing origins. |
| `SITE_URL` | Defaults to `http://localhost:8000` | Canonical application URL used in links and email. Use the public HTTPS URL in production. |

Compose keeps `DB_*` as the application connection names. Its container
database host is controlled by `DB_HOST_DOCKER` (default `db`), while `DB_HOST`
is for running Django directly on the host. The local Postgres administrator,
application, and migration roles have distinct credentials. A `db-roles`
one-shot service provisions/grants those roles, and the `migrate` one-shot
service runs schema migrations before web and finaliser start. Web startup no
longer runs migrations. Hosted providers must provision equivalent roles and
run `python manage.py migrate --noinput` once as a release step using migration
credentials.

Compose interpolates and validates required variables for every command,
including `docker-compose build --no-cache`; the build itself does not connect
to PostgreSQL or apply migrations. Ensure the required secret values are
non-empty in `.env` or the process environment before running Compose commands.

The Compose role-bootstrap command also transfers ownership of existing
`public`-schema tables and sequences to the migration role and grants the
runtime role DML access. Before using it with an existing volume, take a
verified backup and set `DB_ADMIN_USER`/`DB_ADMIN_PASSWORD` to the administrator
credentials already stored in that database. Update `DB_USER` and
`DB_PASSWORD` to a new dedicated runtime role; never leave `DB_USER` set to the
administrator account. Do not delete/recreate the volume to apply this change.

## HTTPS and proxy settings

For an HTTPS deployment:

```text
DEPLOYMENT_ENV=production
DEBUG=False
SECRET_KEY=<unique random value of at least 50 characters>
ALLOWED_HOSTS=quiz.example.com
CSRF_TRUSTED_ORIGINS=https://quiz.example.com
SITE_URL=https://quiz.example.com
SESSION_COOKIE_SECURE=True
CSRF_COOKIE_SECURE=True
SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https
```

With `DEPLOYMENT_ENV=production`, settings reject `DEBUG=True`, a short key,
non-HTTPS `SITE_URL`/CSRF origins, wildcard or local allowed hosts, a canonical
host missing from `ALLOWED_HOSTS`, insecure cookies, or a missing proxy SSL
header. These checks validate configuration, not the live ingress behavior.
Compose keeps cookie flags `False` by default for local HTTP; set both to
`True` for HTTPS Compose deployments.

Only configure proxy settings when the ingress is trusted and overwrites the
forwarded headers before sending requests to Django:

- `SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https` tells Django that the
  trusted proxy's forwarded scheme identifies HTTPS.
- Production startup requires this setting because the app's Gunicorn listener
  is plain HTTP behind a TLS-terminating ingress. Configure it only if that
  ingress overwrites the header and direct origin access is restricted.
- `SECURE_SSL_REDIRECT=True` is rejected unless `SECURE_PROXY_SSL_HEADER` is
  also configured. Confirm the proxy sends the configured value before
  enabling redirects, or clients may encounter redirect loops.
- `TRUSTED_PROXY_HEADER=HTTP_X_FORWARDED_FOR` lets the authentication
  rate-limiter use the first validated IP in that header. Do not set it if
  clients can reach the origin directly or if the proxy preserves
  client-supplied values instead of overwriting them.
- `SECURE_HSTS_SECONDS` defaults to `0`. Enable HSTS only after HTTPS is
  permanent and the domain/subdomain policy is understood.

## Optional settings

- `DEBUG_DOCKER` controls `DEBUG` in Compose. Keep it `False` on any
  internet-facing deployment.
- `SESSION_COOKIE_SECURE` and `CSRF_COOKIE_SECURE` default to `False` in
  Compose for local HTTP. The Django settings default them to `True` when
  `DEBUG=False` if the variables are not supplied.
- `APP_BIND_ADDRESS` chooses the host interface published by Compose and
  defaults to `127.0.0.1`. Set `0.0.0.0` only when intentionally serving a
  trusted LAN; do not use it for tunnel-only hosting.
- `APP_PORT` chooses the published host port in Compose. `PORT` sets the
  container's Gunicorn port (default `8000`); the Compose mapping follows it.
  The Cloudflare Tunnel dashboard origin defaults to `http://web:8000`, so keep
  `PORT=8000` when using that origin or update the tunnel origin to match.
- `WEB_CONCURRENCY` sets Gunicorn's worker count (default `3`).
- `CLOUDFLARE_TUNNEL_TOKEN` is required only when starting the optional
  `cloudflare` Compose profile. Store it in an ignored `.env` locally or in a
  secret manager; it is passed only to `cloudflared`, which routes through
  `web:8000`.
- `AUTH_LOGIN_USER_LIMIT` (8), `AUTH_LOGIN_IP_LIMIT` (300),
  `AUTH_WINDOW_SECONDS` (900), and `TEMP_PASSWORD_MAX_BATCH` (100) configure
  throttling and temporary-password batch limits.
- `MEDIA_STORAGE_BACKEND` defaults to `filesystem`. Use `s3` for private
  S3-compatible object storage; set `AWS_STORAGE_BUCKET_NAME` and, as required
  by the provider, `AWS_S3_REGION_NAME`, `AWS_S3_ENDPOINT_URL`, and
  `AWS_S3_ADDRESSING_STYLE`. Supply `AWS_ACCESS_KEY_ID` and
  `AWS_SECRET_ACCESS_KEY` together as deployment secrets, or omit both when
  using the provider's workload/IAM identity. `AWS_SESSION_TOKEN` can be used
  with temporary access-key credentials and must also remain secret.
- S3 storage uses private ACL behavior, Signature Version 4 signed query-string
  URLs that expire after five minutes, and `Cache-Control: private`. Keep the
  bucket private:
  no public ACL, public website endpoint, or unsigned CDN. A signed URL is a
  bearer link until it expires. S3 mode rejects `MEDIA_SERVE_FROM_DJANGO=True`.
- When `DEBUG=False`, a configured S3-compatible endpoint must use HTTPS.
- Filesystem uploads use `MEDIA_ROOT` (`media/` locally, `/app/media` in
  Compose). Compose persists this directory in the `media_data` named volume,
  which survives web-container recreation. `docker compose down -v` deletes
  named volumes and must not be used as routine cleanup.
- `MEDIA_SERVE_FROM_DJANGO` defaults to `True` in local Compose and is `True`
  in `.env.example`; direct Django settings default it to `False`. With
  filesystem storage, Django serves only media referenced by a database record
  and requires authentication. Profile, school-branding, and signature files are
  limited to users in that school (or an active superadmin); question images
  and audio are limited to school admins, the quiz's owning teacher, or a
  student with an attempt for that quiz. Unauthorized and unreferenced paths
  return 404.
- `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`,
  `EMAIL_USE_TLS`, `EMAIL_USE_SSL`, `EMAIL_TIMEOUT`, and `DEFAULT_FROM_EMAIL`
  configure SMTP. TLS and SSL modes cannot both be enabled. Store credentials
  as deployment secrets.

The `.env.example` file lists local-safe defaults and blank secret fields.
Compose forwards the Django variables it lists, including `DATABASE_URL`.
`MIGRATIONS_DATABASE_URL` is passed only to the migration service. Hosted
platforms should configure the runtime URL in the app service and use the
migration-role URL only for the release command. Cloudflare Tunnel is an
optional Compose profile and is not required by the application image or other
deployment targets.

## Health checks, logs, and operations

Compose checks that Gunicorn accepts a TCP connection and that the finaliser
has written a recent heartbeat. The web check is a liveness check only; it
does not prove database/Redis readiness or validate a public HTTPS route.
Compose services use Docker's `json-file` log driver with 10 MiB files and five
rotated files. These settings do not provide centralized monitoring or alerts.
Configure and test host/provider alerts for application errors, database and
Redis availability, disk capacity, backups, and finaliser lag before release.

For each release, verify a backup and media recovery point, deploy one image
version, run the migration role once, then smoke-test login, quiz start,
autosave, submission, results, email, and authorized media access. Keep the
previous image and recovery points. Roll back ingress/application code only
when the previous code is compatible with the migrated schema; otherwise
restore the database and media into an isolated recovery target before
switching traffic. Never run two live releases against one database unless
that arrangement has been explicitly designed and tested.

The application has no verified switch that blocks new exam starts while
preserving active attempts. Do not use a deployment toggle or stop the app as
an exam-day freeze. Schedule risky releases outside exams; any future start
freeze needs an explicitly designed, tested application feature. Incident
response, provider alert delivery, rollback, and exam-day procedures remain
operator responsibilities and have not been rehearsed by this repository
change.

## Database backups and restore drills

Use this baseline unless the hosting provider offers a stronger managed
backup policy:

- Take a PostgreSQL logical backup at least daily and immediately before
  migrations or other risky changes.
- Retain 7 daily, 4 weekly, and 12 monthly recovery points.
- Keep copies off the application host and database provider; encrypt backups
  before transfer and restrict decryption keys to recovery operators.
- Monitor backup-job success and storage capacity. A successful command is not
  proof of a usable backup.
- Restore at least quarterly into a separate, isolated test database and verify
  migrations, login, quiz/attempt records, and required media. Never test a
  restore over production.

For a self-hosted Compose database, stream a custom-format dump directly into
encryption from Bash (so plaintext is not written to a temporary file):

```bash
set -o pipefail
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' | age -r "$BACKUP_AGE_RECIPIENT" -o quiz-db.dump.age
```

Upload only the encrypted artifact to the approved off-host destination. Keep
the age private key outside the host and outside source control. For managed
PostgreSQL, use the provider's encrypted snapshot/export facility and copy
recovery points to an independent destination.

For a restore drill, create a new isolated PostgreSQL database/environment,
then stream the decrypted backup into that test target:

```bash
set -o pipefail
age -d -i "$BACKUP_AGE_IDENTITY_FILE" quiz-db.dump.age | pg_restore --host "$RESTORE_DB_HOST" --username "$RESTORE_DB_USER" --dbname "$RESTORE_DB_NAME" --clean --if-exists --no-owner
```

Provide database authentication through a protected `.pgpass` file or the
restore platform's secret manager, not a command-line password. Point the
restored app at a test media bucket or isolated media copy, never a production
bucket with write access. Run the project's migrations and smoke checks against
the test database, then record the backup identifier, restore date, result, and
recovery gaps in the operator's recovery log. No restore has been performed by
this repository change.

## Media migration and coverage

The Compose `media_data` volume is the durable local filesystem copy. Before
moving from filesystem storage to S3-compatible storage, stop uploads or put
the app in maintenance mode, copy the contents of `MEDIA_ROOT` to the private
bucket without applying public ACLs (for example,
`aws s3 sync "$MEDIA_ROOT/" "s3://$AWS_STORAGE_BUCKET_NAME/"`; add
`--endpoint-url "$AWS_S3_ENDPOINT_URL"` for a compatible provider). Do not use
`--delete` during the initial copy. Verify object names/counts and representative
checksums, deploy with `MEDIA_STORAGE_BACKEND=s3`, then verify authenticated
profile, branding, and quiz media access before resuming uploads.
Keep the original volume until the new storage has been verified and backed up.
For a self-hosted VPS alternative, mount a durable disk at `MEDIA_ROOT` and back
it up alongside the database; a container's writable layer is not persistent.

Current code validates school logo/stamp uploads as PNG, JPEG, or WebP no larger
than 2 MiB. The profile-picture, authority-signature, question-image, and
question-audio model fields do not define comparable size/type validators.
The inspected models do not currently define a dedicated student-document
upload field; any future private document field must receive a corresponding
authorization rule before it is exposed.
Before accepting larger uploads on a public deployment, set and test matching
limits at the ingress and application layer. The image's Gunicorn timeout is
120 seconds; tune ingress/request timeouts for the selected upload size and
network, and verify any provider body-size cap. The database backup does not
contain media objects: filesystem media must be included in volume backups,
and S3 objects need their own versioning/replication/backup policy.
