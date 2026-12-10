# Exam-Day Operator Runbook (`QuizApp_React` — `https://quizapp.bid`)

This runbook covers pre-exam readiness, live monitoring, recovery procedures, and escalation for running `QuizApp_React` on the local Docker host behind Cloudflare Tunnel.

---

## 1. Escalation and Contact Matrix

Fill in local names and phone numbers before exam day and keep an offline printed copy with the operator:

| Role | Name | Primary Contact | Backup Contact | Responsibility |
|---|---|---|---|---|
| **Primary Host / App Operator** | `<Operator Name>` | `<Phone / Messaging>` | `<Alt Phone>` | Docker host, `.env`, backups, restarts |
| **Network / Router Admin** | `<IT / Network Lead>` | `<Phone>` | `<Email>` | Wired Ethernet, router DHCP reservation, ISP |
| **Cloudflare / DNS Owner** | `<Domain Owner>` | `<Phone>` | `<Email>` | `quizapp.bid` DNS, Tunnel token, WAF/Access |
| **Exam Coordinator** | `<Coordinator Name>` | `<Phone>` | `<Room / Desk>` | Student comms, exam start/delay/extension decisions |

---

## 2. Pre-Exam Readiness Checklist

### T-24 hours (day before exam)
1. **Freeze code/schema changes:** Do not rebuild or deploy migrations during exam days; no verified switch blocks new exam starts while preserving active attempts.
2. **Take a verified pre-exam backup:**
   ```powershell
   docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > pre-exam.dump
   docker compose exec -T web tar -czf - -C /app/media . > pre-exam-media.tar.gz
   ```
   Encrypt with `age` and copy to off-host storage; verify backup readability before deleting local plaintext dumps.
3. **Check host hardware & OS:**
   - Host connected via **wired Ethernet** with a router-reserved LAN IP.
   - Host connected to a tested **UPS**; BIOS/UEFI set to power on after AC loss (where supported).
   - Windows AC sleep disabled (`STANDBYIDLE` AC = `0`).
   - Windows update restarts paused for the exam window.
   - Free disk space on `C:` comfortably above Docker/DB/log growth (alert threshold `< 15 GB` free or `> 85%` used).
   - Docker Desktop / WSL2 memory headroom verified (at `1.814 GiB` WSL2 VM cap, monitor `docker stats` under Phase H load tests before admitting 50–100 students).

### T-60 minutes (before students enter)
```powershell
docker compose config --quiet
docker compose --profile cloudflare config --quiet
docker compose ps
docker compose exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
docker compose exec -T redis redis-cli ping
docker compose logs --tail 20 finaliser
docker compose logs --tail 20 cloudflared
```
Confirm:
- `db`, `redis`, `web`, and `finaliser` report `Up (healthy)`; `cloudflared` reports `Up` with registered connections to `http://web:8000`.
- `https://quizapp.bid` opens cleanly from an external/mobile device (outside local Wi-Fi if possible) and a test login succeeds.
- Host port `8000` remains bound only to `127.0.0.1` (`Get-NetTCPConnection -LocalPort 8000 -State Listen`).

---

## 3. Live Monitoring Commands (During Exam)

Run from PowerShell in the repository root every 10–15 minutes during high-concurrency windows:

```powershell
# Container CPU & memory
docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}"

# Active PostgreSQL connections and long-running queries (>5s)
docker compose exec -T db sh -c 'psql -U "$POSTGRES_ADMIN_USER" -d "$POSTGRES_DB" -c "SELECT state, count(*) FROM pg_stat_activity GROUP BY state;"'
docker compose exec -T db sh -c 'psql -U "$POSTGRES_ADMIN_USER" -d "$POSTGRES_DB" -c "SELECT pid, now() - query_start AS duration, state, left(query, 100) FROM pg_stat_activity WHERE state <> '\''idle'\'' ORDER BY duration DESC LIMIT 10;"'

# Redis memory
docker compose exec -T redis redis-cli INFO memory | Select-String "used_memory_human|maxmemory_human"

# Finaliser sweep & web error tail
docker compose logs --tail 20 finaliser
docker compose logs --tail 50 web
```

Watch thresholds:
- **Container memory > 80%** or **sustained CPU > 85%**: prepare to pause non-essential teacher exports/admin reports until the submit burst finishes.
- **Disk free < 10 GB**: prune **stopped unused** build cache only (`docker builder prune` — **never** run `docker compose down -v` or `docker volume prune`!).
- **Finaliser lag:** verify `Checked N unsubmitted attempt(s)` prints every ~60 s.

---

## 4. Incident Playbooks

### A. Students cannot reach `https://quizapp.bid` (Tunnel / ISP drop)
1. Check internet connectivity on the host and inspect `docker compose logs --tail 40 cloudflared`.
2. Verify local origin responds on loopback: `Invoke-WebRequest http://127.0.0.1:8000/ -UseBasicParsing`.
3. If `cloudflared` logs repeated QUIC/UDP timeouts (`failed to accept QUIC stream`), test network/router connectivity or temporarily switch `cloudflared` to HTTP/2 (`--protocol http2`) if UDP 7844 is blocked by the ISP/firewall.
4. Inform the Exam Coordinator immediately; students' browsers automatically queue unsaved answers locally and retry with backoff (`1s → 2s → 4s → 8s → 15s`) once connectivity returns.

### B. `web` container unhealthy or workers unresponsive
1. Check `docker compose logs --tail 100 web` and `docker stats --no-stream`.
2. Restart only `web` (never `down -v`):
   ```powershell
   docker compose restart web
   ```
3. Confirm `web` returns to `healthy` (`docker compose ps`). Active student attempts remain persisted in PostgreSQL.

### C. Power loss / host reboot during exam
1. On reboot, confirm Windows signs in and **Docker Desktop** starts (`com.docker.service` / tray icon running).
2. If containers did not auto-start, run:
   ```powershell
   docker compose --profile cloudflare up -d
   docker compose ps
   ```
   *(Do **not** pass `--build` during an active exam unless required; `unless-stopped` containers restart existing images quickly.)*
3. Check `finaliser` logs (`docker compose logs --tail 20 finaliser`) to confirm expired attempts created before the outage are finalised.

### D. Post-exam verification
1. Wait at least 2 minutes after exam close, then verify no overdue expired attempts remain:
   ```powershell
   docker compose exec -T finaliser python manage.py finalise_expired_attempts --dry-run
   ```
2. Take an encrypted post-exam PostgreSQL + `media_data` backup and store off-host.
