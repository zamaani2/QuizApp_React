# Run QuizApp locally with Docker Desktop or Podman Desktop

This is the local development and local-host setup guide for the existing Compose architecture. It also documents the separate requirements for exposing the local host through a stable public HTTPS address.

The Compose setup builds React, packages the frontend with Django, starts PostgreSQL and Redis, and stores database and uploaded media in named volumes. Docker Compose is the supported deployment path. Do not add a separate React container.

## 1. Prepare the environment

Copy `.env.example` to `.env`. Set a unique Django `SECRET_KEY` and distinct values for:

- `DB_ADMIN_PASSWORD`
- `DB_PASSWORD`
- `MIGRATIONS_DB_PASSWORD`

Keep `.env` private. The Docker build excludes it from the image. See [Deployment environment configuration](DEPLOYMENT_CONFIGURATION.md).

For a new database volume, Compose initializes PostgreSQL with the administrator credentials, then `db-roles` creates the restricted runtime and migration roles. The one-shot `migrate` service applies migrations before web and finaliser start. The current `entrypoint.sh` runs `collectstatic` and Gunicorn; it does not run migrations.

Before upgrading an existing volume, take and verify a backup. Set the admin credentials to the credentials already stored in that database. Do not remove or recreate `postgres_data` to work around credential problems.

## 2. Start local Docker

Open PowerShell in the project directory:

```powershell
docker compose up -d --build
docker compose ps
docker compose logs -f web
```

Open `http://localhost:8000`. If port 8000 is occupied, set `APP_PORT` in `.env`.

The host port binds to `127.0.0.1` by default. PostgreSQL and Redis are not published to the host. Do not use `docker compose down -v` as routine cleanup; it deletes named volumes.

## 3. Stable public hostname — choose the ingress first

A stable hostname is not supplied by the Docker stack. You must choose and configure a DNS/ingress provider.

| Option | Stable hostname? | Works behind CGNAT? | Notes |
|---|---|---|---|
| Cloudflare named Tunnel | Yes | Yes | Requires a hostname on a domain/zone configured in Cloudflare, a named tunnel, token and published hostname route |
| DuckDNS + direct reverse proxy | Yes | No, not if CGNAT blocks inbound traffic | Requires a public reachable IP, router port forwarding, firewall and TLS reverse proxy |
| Other persistent tunnel provider | Provider-dependent | Usually | Confirm reserved hostname, HTTPS, uptime/quotas, bandwidth and terms before relying on it |
| Cloudflare Quick Tunnel | No | Yes | Random temporary URL for testing only; not suitable for the stable-address requirement |

A DuckDNS hostname is not automatically a Cloudflare-managed zone. Do not assume it can be used as the public hostname of a Cloudflare named Tunnel.

### Check the local network before choosing direct DNS/port forwarding

1. Find the WAN IPv4 address shown in the router administrator page.
2. Compare it with the public IPv4 shown by an external IP-check service.
3. If they differ, or the router WAN address is private/shared, contact the ISP to check CGNAT or double NAT.
4. Confirm that inbound TCP 80/443 can be forwarded and are not blocked by the ISP.
5. If CGNAT is present, direct DuckDNS port forwarding will not solve it; use an outbound tunnel or obtain a public IP from the ISP.

Do not expose the Django development port directly to the internet. For direct public hosting, use a properly configured TLS reverse proxy and firewall. For a tunnel, keep the web host binding loopback-only and route the connector to `http://web:8000` over the Compose network.

## 4. Optional Cloudflare named Tunnel

The repository already includes an optional `cloudflared` Compose profile. Do not recreate it.

Prerequisites:
- A domain/zone configured in Cloudflare and a stable hostname within that zone.
- A remotely managed named Tunnel.
- A published application route whose origin is `http://web:8000`.
- A valid tunnel token stored privately in the ignored `.env`.

Set `CLOUDFLARE_TUNNEL_TOKEN` in `.env`. Never paste it into chat, commit it, or publish unredacted Compose/log output. The `cloudflare` profile includes a one-shot `cloudflared-preflight` guard that fails fast before starting `cloudflared` if `CLOUDFLARE_TUNNEL_TOKEN` is missing or blank (naming the variable without printing any secret), while normal Compose commands without `--profile cloudflare` continue to work with a blank token.

Start the profile:

```powershell
docker compose --profile cloudflare up -d
docker compose ps
docker compose logs --tail 100 cloudflared
```

Reproducible token-absent / token-present preflight checks (using a temporary env file so real `.env` is untouched):

```powershell
# Token absent -> fails fast with CLOUDFLARE_TUNNEL_TOKEN error before starting cloudflared
docker compose --env-file <temp.env> -p cf_preflight_test --profile cloudflare up -d cloudflared

# Token present -> cloudflared-preflight exits 0 without printing the token
docker compose --env-file <temp_with_token.env> -p cf_preflight_test --profile cloudflare up --exit-code-from cloudflared-preflight cloudflared-preflight
```

The tunnel reaches `web:8000` through the Compose network. PostgreSQL and Redis remain private. The web host port defaults to loopback only; do not change it to `0.0.0.0` for tunnel-only hosting.

### Production environment settings

Because the tunnel makes the application internet-facing, use production settings and the exact public hostname:

```dotenv
DEPLOYMENT_ENV=production
DEBUG_DOCKER=False
ALLOWED_HOSTS=<exact-public-hostname>
CSRF_TRUSTED_ORIGINS=https://<exact-public-hostname>
SITE_URL=https://<exact-public-hostname>
SESSION_COOKIE_SECURE=True
CSRF_COOKIE_SECURE=True
SECURE_PROXY_SSL_HEADER=HTTP_X_FORWARDED_PROTO,https
APP_BIND_ADDRESS=127.0.0.1
PORT=8000
```

Verify the tunnel overwrites the forwarded scheme (`HTTP_X_FORWARDED_PROTO=https`) and confirm redirect/CSRF behavior through the public hostname (`https://quizapp.bid`). Keep `APP_BIND_ADDRESS=127.0.0.1` so untrusted clients cannot bypass Cloudflare to hit port `8000` directly.

For visitor-IP rate limiting behind Cloudflare Tunnel, Django supports `TRUSTED_PROXY_HEADER=HTTP_CF_CONNECTING_IP` (accepting a single valid IPv4/IPv6 address and falling back to `REMOTE_ADDR` if absent or malformed). Before enabling it in `.env`, manually verify through the live Tunnel that Cloudflare supplies `CF-Connecting-IP` on incoming requests to `web` (for example by inspecting `META.get("HTTP_CF_CONNECTING_IP")` on a live request or checking Tunnel logs/headers without logging secrets), then set `TRUSTED_PROXY_HEADER=HTTP_CF_CONNECTING_IP` and recreate `web`. If Cloudflare Access is enabled, test that it does not block students or interfere with the application's own login.

## 5. Public hostname acceptance tests

Test from a device outside the local Wi-Fi/LAN:

- Public HTTPS hostname opens.
- Login/logout works for expected roles.
- CSRF-protected requests succeed.
- Student quiz start, navigation, autosave, reload/resume and submission work.
- Result calculation and finaliser work.
- Authorized profile/school/question media works; unauthorized media returns 404.
- Required email/password reset flow works.
- The local origin port is not publicly reachable.
- PostgreSQL and Redis remain private.

A TCP web health check is only a liveness check; it does not prove these workflows.

## 6. Uploaded media and backups

The `media_data` volume persists filesystem uploads. Local Compose enables the authorization-checked `/media/` route. Do not assume a PostgreSQL dump includes uploaded media.

Back up:
1. PostgreSQL using the documented encrypted backup procedure.
2. `media_data` separately, or verify private object-storage backup/versioning if S3-compatible storage is selected.

Restore both into an isolated test environment. Never test restore over the live school database or production media bucket.

## 7. Local host reliability

A tunnel does not make the local machine highly available. Before real exams:

- Reserve a stable LAN IP for the host.
- Prefer wired Ethernet.
- Provide reliable power/UPS.
- Configure Docker Engine/Desktop to start after reboot.
- Confirm Compose services restart correctly.
- Monitor disk space, memory, backups and tunnel connectivity.
- Rehearse host restart and internet/router interruption.
- Assign an operator who can distinguish host, ISP, tunnel and application failures.

## 8. Podman Desktop

Podman Compose delegates to an installed Compose provider; supported options depend on that provider. On Windows/macOS, containers run in a VM. Confirm that the Podman machine starts automatically as required and that published ports are reachable from the host.

## 9. Stop and update

```powershell
docker compose down
```

This stops containers without deleting named volumes. Do not use `down -v` unless permanent deletion of database and uploaded media is intended.

Rebuild after source changes:

```powershell
docker compose up -d --build
```

For the authoritative remaining work, see [Portable deployment implementation plan](../PORTABLE_DEPLOYMENT_IMPLEMENTATION_PLAN.md).
