# PRD — Deploy de produção funcional e fechado
Status: approved (Stakeholder, 2026-12-19: "coloca na fila e corrige o deploy") · Small infra fix, no TECHPLAN.

## Problem
`docker-compose.prod.yml` não subia nem era seguro: Dockerfile inexistente, front sem URL da API, Postgres e portas da app abertas, nginx com domínio de exemplo, sem backup.

## Acceptance criteria (verified 2026-12-19 on Docker 28, local)
1. `docker compose -f docker-compose.prod.yml build` builds api + client. ✅
2. `up -d` → postgres, api, client all `healthy`; `/api/health` → `{"status":"online","database":true}`; client 200. ✅
3. Postgres publishes no port; api/client bind 127.0.0.1 only. ✅
4. Client bundle contains `API_URL` from `.env` (build arg). ✅ (grep of `.next/static` for a test URL)
5. HTTPS: Stakeholder (2026-12-19) chose to share the stock-control Caddy instead of nginx ("unifica no caddy do stock control"). Scheduler api/client join external network `edge`; nginx/ removed. ✅ local: both stacks + Caddy up, all 4 `.localhost` domains routed (scheduler front 200, `/api/health` online+db, stock front 200, stock api reached). Runbook: `docs/deploy/VPS.md`.
6. `scripts/backup.sh` + documented cron, optional rclone off-site (`BACKUP_REMOTE`). ⚠️ syntax-checked only, not run.

Also fixed: healthchecks pointed at `/health` (route is `/api/health`, so client never started); token refresh URL lacked `/api`; deploy.sh ran a redundant migration step (main.ts migrates at boot) whose "restore" would psql a dump over a live schema.
