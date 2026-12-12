# QuizApp Docker commands (Windows PowerShell)

Run these commands from the repository folder in PowerShell. This guide assumes the public site uses the Cloudflare Tunnel and that the optional LAN HTTP service is wanted.

> **LAN security:** `web-lan` uses plain HTTP. Passwords, session cookies, quizzes, and other traffic are not encrypted on the LAN. Use it only on a trusted school network, restrict its firewall rule to the LAN, and do not forward its port from the router.

## 1. Configure `.env`

Copy the example only when creating a new `.env`; do not overwrite an existing one:

```powershell
Copy-Item .env.example .env
```

In the private `.env` file, make sure the host ports are available on this Windows machine. The following values were outside the excluded range observed on this computer:

```dotenv
APP_PORT=9000
LAN_HTTP_BIND_ADDRESS=0.0.0.0
LAN_HTTP_PORT=9001
LAN_HTTP_HOSTNAME=Lenovo-v15
LAN_HTTP_EXTRA_ALLOWED_HOSTS=192.168.0.108,Lenovo-v15,Lenovo-v15.local
```

Keep `PORT=8000`. It is the container port used by Gunicorn and the Cloudflare Tunnel; `APP_PORT` and `LAN_HTTP_PORT` are host-side ports. Windows excluded-port ranges can change, so check them before selecting ports:

```powershell
netsh interface ipv4 show excludedportrange protocol=tcp
```

If PowerShell has an old port override, remove it in the current window so Compose reads `.env`:

```powershell
Remove-Item Env:LAN_HTTP_PORT -ErrorAction SilentlyContinue
Remove-Item Env:APP_PORT -ErrorAction SilentlyContinue
```

Check the resolved port mappings without printing the rest of the Compose configuration:

```powershell
$cfg = docker compose --profile lan-http config --format json | ConvertFrom-Json
$cfg.services.web.ports | Format-Table host_ip,published,target
$cfg.services.'web-lan'.ports | Format-Table host_ip,published,target
```

Expected host ports are `9000` for `web` and `9001` for `web-lan`. If they differ, check `.env` and PowerShell environment overrides before starting services.

## 2. Allow LAN access through Windows Firewall

In an **Administrator PowerShell**, allow port `9001` only from this LAN's subnet. The example subnet below matches a `192.168.0.x` network with a `255.255.255.0` mask:

```powershell
New-NetFirewallRule -DisplayName "QuizApp LAN HTTP 9001" -Direction Inbound -Protocol TCP -LocalPort 9001 -RemoteAddress 192.168.0.0/24 -Action Allow -Profile Private
```

Only run this once. Confirm the Windows network is marked **Private** when this is a trusted school network. Do not configure router port forwarding for `9001`.

## 3. Start the public and LAN services

Make sure `.env` contains the required app/database secrets and the Cloudflare Tunnel token. Keep those values private. Then start the default services plus both optional profiles:

```powershell
docker compose --profile cloudflare --profile lan-http up -d --build
```

Check service status:

```powershell
docker compose --profile cloudflare --profile lan-http ps
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
```

The one-shot `db-roles` and `migrate` containers normally show `Exited (0)` after successful completion. The web services, Redis, database, finaliser, and configured Cloudflare Tunnel should be running.

Open:

- Public: `https://quizapp.bid`
- LAN by IP: `http://192.168.0.108:9001`
- LAN by computer name, if the device resolves it: `http://Lenovo-v15:9001`

Phones/tablets may not resolve the Windows computer name. Use the LAN IP if name resolution does not work. The server and student devices must be on the same permitted network.

## 4. Routine commands

Run or reconcile services without rebuilding images:

```powershell
docker compose --profile cloudflare --profile lan-http up -d
```

Rebuild and start after application code changes:

```powershell
docker compose --profile cloudflare --profile lan-http up -d --build
```

Follow recent application logs (`Ctrl+C` stops log following, not the containers):

```powershell
docker compose --profile cloudflare --profile lan-http logs --tail 100 web web-lan cloudflared
```

Restart or recreate only the LAN service after changing its Compose environment or port:

```powershell
docker compose --profile lan-http up -d --force-recreate web-lan
```

Stop only LAN access while leaving the public site running:

```powershell
docker compose --profile lan-http stop web-lan
```

Start it again:

```powershell
docker compose --profile lan-http up -d web-lan
```

## 5. Rebuild without cache

`build --no-cache` rebuilds images; it does not start containers. Include the LAN profile to include `web-lan`:

```powershell
docker compose --profile cloudflare --profile lan-http build --no-cache
docker compose --profile cloudflare --profile lan-http up -d --force-recreate
```

To build only the two web images without cache:

```powershell
docker compose --profile lan-http build --no-cache web web-lan
docker compose --profile lan-http up -d --force-recreate web web-lan
```

Port or other `.env` changes do not require rebuilding an image; recreate the affected service instead.

## 6. Diagnose a port binding error

Show processes listening on the host ports:

```powershell
Get-NetTCPConnection -LocalPort 8000,8001,9000,9001 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress,LocalPort,OwningProcess
```

Show Windows TCP port exclusions:

```powershell
netsh interface ipv4 show excludedportrange protocol=tcp
```

If Compose reports that a port is unavailable, verify the resolved mapping from section 1 and choose a host port outside both the excluded ranges and ports used by other programs. A port can be excluded even when no process is listening on it. Do not delete Windows excluded-port ranges to make Docker bind.

Check service state and recent logs:

```powershell
docker compose --profile cloudflare --profile lan-http ps -a
docker compose --profile cloudflare --profile lan-http logs --tail 100 web web-lan
```

## 7. Optional pgAdmin

After setting `PGADMIN_DEFAULT_PASSWORD` in `.env`, start pgAdmin on this computer only:

```powershell
docker compose --profile database-ui up -d pgadmin
```

Open `http://localhost:5050`. Stop it with:

```powershell
docker compose stop pgadmin
```

## 8. Stop the stack safely

Stop and remove the stack's containers and networks while preserving database and media volumes:

```powershell
docker compose --profile cloudflare --profile lan-http down
```

Do **not** add `-v` unless permanent deletion of the database, uploaded media, and pgAdmin data is intended.
