# TECHPLAN — API interna de admin do Agendador

## Abordagem
Módulo novo `api/src/internal-admin/`, controller em `internal/admin/v1` (o prefixo global `api` completa a URL).

- **Guard** `InternalTokenGuard` (controller-level): lê `ADMIN_INTERNAL_TOKEN` a cada request (vazia → 503),
  compara `sha256(recebido)` com `sha256(esperado)` via `crypto.timingSafeEqual` (tamanhos iguais sempre, não
  vaza o tamanho do token), exige `X-Admin-Actor` com formato de e-mail e guarda o actor no request.
- **Guards globais:** verificado — o app não registra `APP_GUARD`/`APP_INTERCEPTOR`; JWT, roles e
  `OrganizationEnabledGuard` são por controller; o rate limit de login/cadastro é local ao `AuthController`;
  o `OrganizationEnabledMiddleware` não está registrado. Logo o controller interno só usa o próprio guard; não
  há mecanismo de "rota pública" a usar.
- **Filtro** `InternalAdminExceptionFilter` (controller-level) converte qualquer erro no formato
  `{ error: { code, message } }`; erros não-HTTP viram 500 `INTERNAL_ERROR` (logados).
- **Delegação:** approve/reactivate → `BackofficeService.enableOrganization`; suspend →
  `BackofficeService.disableOrganization`; WhatsApp → `WhatsappConnectionService.connect/disconnect` (igual ao
  `BackofficeController`). As leituras (lista paginada/filtrada, stats por status, detalhe) são queries novas,
  porque o backoffice antigo não filtra, não pagina e carrega todos os agendamentos no detalhe.
- **Status:** `tenant-status.ts` (função pura + mapa de transições + SQL do filtro). Migração
  `1768500000000-OrganizationApprovedAt` + hook na entidade `Organization`.
- **Auditoria:** `audit()` existente, ator novo `'admin'` (cabe no `varchar(10)`).

## Arquivos
- `api/src/internal-admin/{internal-admin.module,internal-admin.controller,internal-admin.service,internal-token.guard,internal-admin.filter,tenant-status,dto}.ts`
- `api/src/organizations/entities/organization.entity.ts` (coluna + hook)
- `api/src/migrations/1768500000000-OrganizationApprovedAt.ts`
- `api/src/common/audit/audit-log.entity.ts` (`'admin'`)
- `api/src/app.module.ts`, `docker-compose.prod.yml`, `.env.production.example`, `api/.env.example`

## Testes
- Unit: `internal-token.guard.spec.ts` (sem header, token errado, tamanho diferente, env vazia/ausente → 503,
  actor ausente/inválido, ok); `tenant-status.spec.ts` (mapeamento e transições).
- E2E `test/internal-admin.e2e-spec.ts` (AppModule real, Postgres `scheduler_admin_dev`): health, stats,
  list, filtro, busca, paginação, detail, 404, approve, suspend sem motivo (400), 409, reactivate,
  approvedAt gravado pelo backoffice antigo, auditoria.

## Tarefas
1. Migração + entidade + mapeamento (TDD unit). 2. Guard (TDD unit). 3. Service/controller/filter. 4. E2E.
5. Compose/env. 6. Validação manual com curl na porta 4210; suíte, lint, typecheck.
