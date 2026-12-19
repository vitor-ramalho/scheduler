# PRD — Deploy de produção funcional e fechado
Status: approved (Stakeholder, 2026-12-19: "coloca na fila e corrige o deploy") · Small infra fix, no TECHPLAN.

## Problem
`docker-compose.prod.yml` não subia nem era seguro: Dockerfile inexistente, front sem URL da API, Postgres e portas da app abertas, nginx com domínio de exemplo, sem backup.

## Acceptance criteria (verified 2026-12-19 on Docker 28, local)
1. `docker compose -f docker-compose.prod.yml build` builds api + client. ✅
2. `up -d` → postgres, api, client all `healthy`; `/api/health` → `{"status":"online","database":true}`; client 200. ✅
3. Postgres publishes no port; api/client bind 127.0.0.1 only. ✅
4. Client bundle contains `API_URL` from `.env` (build arg). ✅ (grep of `.next/static` for a test URL)
5. nginx rendered from `DOMAIN` (`__DOMAIN__` template). ✅ (sed render)
6. `scripts/backup.sh` + documented cron. ⚠️ syntax-checked only, not run against a live VPS.

Also fixed: healthchecks pointed at `/health` (route is `/api/health`, so client never started); token refresh URL lacked `/api`; deploy.sh ran a redundant migration step (main.ts migrates at boot) whose "restore" would psql a dump over a live schema.
