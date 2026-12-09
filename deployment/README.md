# Deployment Guides (`QuizApp_React`)

All supported targets build and run the same multi-stage [Dockerfile](../Dockerfile) (Node 20 Alpine builds the React/Vite bundle; Python 3.12 runs Django/Gunicorn) and share the environment-variable contract in [Deployment environment configuration](../docs/DEPLOYMENT_CONFIGURATION.md).

## Targets

- **Local Docker (+ optional Cloudflare Tunnel):** [docs/LOCAL_DOCKER_SETUP.md](../docs/LOCAL_DOCKER_SETUP.md) and [docker-compose.yml](../docker-compose.yml)
- **VPS (Caddy reverse proxy or Cloudflare Tunnel):** [deployment/vps/README.md](vps/README.md) and [docker-compose.vps.yml](../docker-compose.vps.yml)
- **Railway:** [deployment/railway/README.md](railway/README.md)
- **Render:** [deployment/render/README.md](render/README.md)
- **Load & resilience testing:** [loadtest/README.md](../loadtest/README.md)

## Database role bootstrap

- [postgres/bootstrap_roles.sql](postgres/bootstrap_roles.sql) provisions separate runtime (`quizapp`) and schema-migration (`quiz_migrator`) PostgreSQL roles for local/VPS Compose. Provision equivalent separated roles on managed databases where supported before release.
