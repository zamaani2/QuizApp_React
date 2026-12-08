# Run QuizApp locally with Docker Desktop or Podman Desktop

The Compose setup builds the application from this checkout. It builds the
React frontend, packages it with Django, starts PostgreSQL, and stores database
and uploaded media in named volumes.

Docker Compose is the supported deployment path. Vercel is not supported;
`vercel.json` has been removed because that configuration did not provide the
required persistent media storage, Redis cache, migrations, and frontend build.

## Prepare the environment

Copy `.env.example` to `.env`, then set a unique Django `SECRET_KEY` and
distinct passwords for `DB_ADMIN_PASSWORD`, `DB_PASSWORD`, and
`MIGRATIONS_DB_PASSWORD`. Keep `.env` private. Compose reads it for local
settings; the Docker build excludes it from the image.
See [Deployment environment configuration](DEPLOYMENT_CONFIGURATION.md) for
the hosted environment contract, HTTPS/proxy settings, and secret handling.
An empty `REDIS_URL` uses Django's local-memory cache when running outside
Compose; Compose supplies its `redis` service URL automatically.

The Compose configuration runs Django with `DEBUG=False`. It defaults cookie
security off for local HTTP access. Keep this setup on a trusted local network;
for HTTPS hosting, set `SESSION_COOKIE_SECURE=True` and
`CSRF_COOKIE_SECURE=True` and configure HTTPS origins.

For a new database volume, Compose initializes PostgreSQL with
`DB_ADMIN_USER`/`DB_ADMIN_PASSWORD`, then `db-roles` creates the restricted
runtime role and migration role. The one-shot `migrate` service applies
migrations before web and finaliser start; normal web restarts do not apply
migrations.

Before upgrading an existing volume from the prior configuration, stop and
back up the database. Set `DB_ADMIN_USER` and `DB_ADMIN_PASSWORD` to the
administrator credentials already stored in that volume (the previous
configuration commonly used `DB_USER`/`DB_PASSWORD` for this account). Set
`DB_USER=quizapp` and provide new, separate runtime and migration passwords.
The `db-roles` step will transfer existing `public` table/sequence ownership to
the migration role and grant the runtime role DML access; do not remove or
recreate `postgres_data`. Changing environment values alone does not change a
password stored in an existing database. Do not start the updated stack until
the admin credentials and a verified backup are available.

## Uploaded media

The `media_data` volume persists uploaded files. Local Compose enables
`MEDIA_SERVE_FROM_DJANGO=True` so those files are available through the
authorization-checked `/media/` route. Profile, school-branding, and signature
files require an authenticated user from the same school (or an active
superadmin); question media requires a school admin, the quiz's owning teacher,
or a student with an attempt for that quiz. Unauthorized and unreferenced paths
return 404. Set the flag to `False` to disable filesystem media delivery.

When using `MEDIA_STORAGE_BACKEND=s3`, set `MEDIA_SERVE_FROM_DJANGO=False`;
startup rejects enabling both. See
[Deployment environment configuration](DEPLOYMENT_CONFIGURATION.md) for
private bucket requirements, signed URL behavior, and migration guidance.

## Start with Docker Desktop

Open PowerShell in the project directory and run:

```powershell
docker compose up -d --build
docker compose logs -f web
```

Open <http://localhost:8000>. If port 8000 is occupied, set `APP_PORT` in
`.env` (for example, `APP_PORT=18080`) and use that port in the URL.
The host port binds to `127.0.0.1` by default. To expose it to other LAN
devices, explicitly set `APP_BIND_ADDRESS=0.0.0.0` and apply the host firewall
rules described below. Do not use that LAN setting for tunnel-only hosting.

## Optional Cloudflare Tunnel

The optional `cloudflared` service joins the Compose network and routes to
`http://web:8000`. The Django host port stays loopback-only by default, while
PostgreSQL and Redis remain unpublished. The service uses the pinned
`cloudflare/cloudflared:2026.12.0` image; review Cloudflare releases and update
the pin deliberately rather than using `latest`.

1. Create a remotely-managed Cloudflare Tunnel and configure its public
   hostname to use the service origin `http://web:8000`.
2. Set `CLOUDFLARE_TUNNEL_TOKEN` in the ignored local `.env` file or a secret
   manager. The value is passed only to `cloudflared` as `TUNNEL_TOKEN`; it is
   not included in the command or application logs. Do not paste it into
   Compose output, logs, source control, or support requests.
3. Start the optional profile:

   ```powershell
   docker compose --profile cloudflare up -d
   ```

   Without the profile, `cloudflared` is not started. Check its connection
   status with `docker compose logs cloudflared`; never publish those logs if
   they contain sensitive operational details.
4. Because the tunnel exposes the app to the internet, configure
   `DEPLOYMENT_ENV=production`, `DEBUG_DOCKER=False`, the exact public hostname
   in `ALLOWED_HOSTS`, its HTTPS origin in `CSRF_TRUSTED_ORIGINS`, the HTTPS
   `SITE_URL`, both secure-cookie flags, and
   `SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https`. The settings reject
   invalid production combinations at startup. Verify that the tunnel
   overwrites the forwarded scheme and test redirect/CSRF behavior through the
   public hostname before use. Follow the
   [deployment configuration guide](DEPLOYMENT_CONFIGURATION.md).
5. Test login, CSRF-protected requests, a full quiz attempt, results, and any
   required media through the public hostname. If using Cloudflare Access,
   verify its policy permits the intended student flows before enabling it.

The public hostname requires a Cloudflare-managed domain and a valid tunnel
token; this repository cannot create either on your behalf.

Create the first administrator account:

```powershell
docker compose exec web python manage.py createsuperuser
```

This creates a Django staff superuser for `/admin/`. It is separate from the
application's school `superadmin` role, which is used by the QuizApp workspace.

With Podman, use `podman compose exec web python manage.py createsuperuser`.

## Start with Podman Desktop

Start the Podman machine in Podman Desktop, and make sure a Compose provider
such as `podman-compose` or Docker Compose is installed. Then run:

```powershell
podman compose up -d --build
podman compose logs -f web
```

Podman's Compose command delegates to an installed provider, so supported
options depend on that provider. On Windows and macOS, Podman containers run in
a VM; confirm the machine's networking forwards published ports to the host.

## Allow access from other devices on your LAN

Use a stable LAN IP for the host, such as `192.168.1.50`, then set
`APP_BIND_ADDRESS=0.0.0.0` and these values in `.env` (replace the example host
and port):

```dotenv
APP_PORT=8000
APP_BIND_ADDRESS=0.0.0.0
ALLOWED_HOSTS=localhost,127.0.0.1,192.168.1.50,quiz-server.local
CSRF_TRUSTED_ORIGINS=http://localhost:8000,http://192.168.1.50:8000,http://quiz-server.local:8000
SITE_URL=http://192.168.1.50:8000
SESSION_COOKIE_SECURE=False
CSRF_COOKIE_SECURE=False
```

Restart after changing `.env`:

```powershell
docker compose up -d
```

or:

```powershell
podman compose up -d
```

On Windows, allow inbound TCP traffic on the chosen port in Windows Defender
Firewall. Other devices can then open `http://192.168.1.50:8000`. For a
hostname, configure that name in your LAN DNS or each client device's hosts
file. The hostname must appear in both `ALLOWED_HOSTS` and
`CSRF_TRUSTED_ORIGINS`.

If you change `APP_PORT`, update the port in every `CSRF_TRUSTED_ORIGINS` URL
and in the browser address. `SITE_URL` should use the same host and port so
email links point back to this server.

## Email delivery

Account creation and password recovery need working SMTP settings. Configure
`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, and the
appropriate TLS setting in `.env`. If delivery fails, users can request a new
password setup link from the login page.

## Expired attempt finaliser worker

QuizApp includes a dedicated background worker service (`finaliser`) that runs continuously to scan for and automatically submit expired student quiz attempts whose time limit has elapsed.

Inspect finaliser worker activity:

```powershell
docker compose logs finaliser
```

Follow live worker logs with `docker compose logs -f finaliser`.

To test or inspect unsubmitted expired attempts without modifying the database, run the finaliser command in dry-run mode:

```powershell
docker compose exec finaliser python manage.py finalise_expired_attempts --dry-run
```

With Podman, use `podman compose logs finaliser` and `podman compose exec finaliser python manage.py finalise_expired_attempts --dry-run`.

## Stop and update

Stop containers without removing application data:

```powershell
docker compose down
```

Use `podman compose down` with Podman. Database and uploaded media persist in
named volumes. Do not use `down -v` unless you intend to permanently remove
both volumes.

To rebuild after changing source code, run `docker compose up -d --build` or
`podman compose up -d --build`. The image build uses `npm ci` and requires the
frontend lockfile to match `package.json`.
