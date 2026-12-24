# STATUS — backoffice-unificado (Agendador)
2026-12-24 · branch `feat/admin-interno` (de `origin/main` 4ef2ee4), sem push.

Feito: PRD, TECHPLAN, módulo `api/src/internal-admin`, migração `approvedAt`, compose/env, testes (ver QA.md).

Retomada:
- Subir local na 4210 contra `scheduler_admin_dev`: ver comando no relatório / abaixo.
- Próximo passo (fora deste agente): integrar com o `softv-admin` (`AGENDADOR_ADMIN_URL=http://localhost:4210/api/internal/admin/v1`),
  bloqueio no Caddy (Caixa), deploy coordenado com `ADMIN_INTERNAL_TOKEN` no `.env` da VPS.

```sh
S=/private/tmp/claude-501/s/191444690257/scratchpad
cd api && npm run build && . $S/agendador-admin-db.env && \
  ADMIN_INTERNAL_TOKEN=$(sed -n 's/^AGENDADOR_ADMIN_TOKEN=//p' $S/admin-dev-tokens.env) \
  TZ=UTC PORT=4210 NODE_ENV=development node dist/main
```
(`agendador-admin-db.env` só exporta `DATABASE_URL` do `scheduler_admin_dev` em :55432.)
