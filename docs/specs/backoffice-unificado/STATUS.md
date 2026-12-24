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

## Fase 3 · C — backoffice antigo desligado (2026-12-24, branch `feat/fase3`, sem push)
- Removido: `BackofficeController` (`/api/backoffice/*`), `admin-management` inteiro (`/api/admin-management/*`),
  `scripts/create-admin.sh` + `npm run admin:create`, skip `/api/backoffice` no `OrganizationEnabledMiddleware`;
  no client `app/backoffice/**`, `services/backofficeService.ts`, `components/AdminGuard.tsx`, `middleware.ts`
  (só casava `/backoffice`), namespace i18n `Backoffice` e `Common.accessDenied`.
- Mantido: `BackofficeService` só com enable/disable (o `internal-admin` delega), `WhatsappConnectionService`,
  `AdminGuard` da api (ainda protege `organizations.controller`), slug reservado `backoffice`.
- Novo: `/backoffice-moved` (aviso + link `https://admin.softv.cloud` + sair). `useAuth.setLogin`, `AuthGuard`
  e `LandingPageGuard` mandam `role === 'admin'` para lá; clínicas seguem para `/dashboard`.
- Evidência: QA.md § Fase 3 · C; GIF `softv-admin/docs/gifs/agendador-backoffice-antigo-aviso.gif`.
