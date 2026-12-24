# QA — API interna de admin do Agendador
Data: 2026-12-24 · Banco: `scheduler_admin_dev` (:55432, migrado + `npm run seed:demo`) · `TZ=UTC`

## Comandos (contagens reais)
- `npx jest` (unit, suíte completa): **53 suítes, 407 testes, todos PASS** (inclui `internal-token.guard.spec` 11 e `tenant-status.spec` 6).
- `npx jest --config ./test/jest-e2e.json`: **79/80 PASS**. A falha é `test/app.e2e-spec.ts` (`GET /` → 404), pré-existente: falha igual em `origin/main` sem as mudanças.
  - `test/internal-admin.e2e-spec.ts`: **24/24 PASS**.
- `npx tsc --noEmit`: OK.
- `npx eslint "{src,apps,libs,test}/**/*.ts"`: 658 problemas, **idênticos ao baseline** de `origin/main` (658); 0 nos arquivos novos.
- Manual: API em `:4210` (build de `dist/`), curl em todas as rotas comuns (token lido do arquivo, não impresso).

## Critérios
| # | Critério | Resultado | Evidência |
|---|---|---|---|
| 1 | env ausente/vazia → 503 `INTERNAL_API_DISABLED` | PASS | unit (undefined, ''), e2e "503 when the token env is empty" |
| 2 | sem header / token errado / tamanho diferente → 401, timing-safe | PASS | unit (6 casos); sha256 + `timingSafeEqual`; curl sem token → 401 |
| 3 | `X-Admin-Actor` ausente/inválido → 400 `ADMIN_ACTOR_REQUIRED` | PASS | unit; curl sem actor → 400 |
| 4 | fora de JWT/roles/rate limit | PASS | não há `APP_GUARD`/`APP_INTERCEPTOR`; guards e rate limit são por controller; e2e chama sem JWT |
| 5 | `/health` | PASS | e2e + curl `{"ok":true,"product":"agendador","version":"1.0.0"}` |
| 6 | `/stats` por status | PASS | e2e + curl `{"tenants":{"pending":0,"active":1,"suspended":0}}` (seed) |
| 7 | list/filtro/busca/paginação/400 | PASS | e2e (3 filtros, doc por dígitos, e-mail de usuário, 2 páginas, 4 casos 400) |
| 8 | detail + 404 (inexistente e não-UUID) | PASS | e2e; sem `password`/`refreshToken` na resposta |
| 9 | approve / suspend (400 sem motivo, branco, >500) / 409 / reactivate | PASS | e2e + curl; motivo gravado em `audit_log` (`actorType=admin`, `data.actor`, `data.reason`) |
| 10 | WhatsApp POST/DELETE delegados | PASS (parcial) | e2e: 404 tenant desconhecido, 400 corpo inválido, DELETE 204. Connect real não testado (chama a Meta) |
| 11 | formato de erro `{error:{code,message}}` pt-BR | PASS | e2e + curl |
| 12 | `/api/backoffice` e `admin-management` inalterados | PASS | suíte unit verde; curl `/api/backoffice/stats` sem JWT → 401 como antes |
| 13 | compose: alias `agendador-api` na `edge` + `ADMIN_INTERNAL_TOKEN` | PASS | `docker compose -f docker-compose.prod.yml config` mostra alias e env |

Migração `OrganizationApprovedAt1768500000000` rodou no `scheduler_admin_dev`; o seed (que salva com `enabled=true`)
ganhou `approvedAt` pelo hook da entidade; o e2e confirma que `disableOrganization` do backoffice antigo leva a `suspended`.

## Não testado
- `POST /tenants/:id/whatsapp` com sucesso (depende da Graph API da Meta e de `WHATSAPP_TOKEN_KEY`).
- Bloqueio de `/api/internal/*` no Caddy (agente do Caixa) e alcance pela rede `edge` (sem deploy neste ciclo).
- Migração contra uma cópia do banco de produção (backfill validado só no dev).

## Observações / riscos
- Empresas hoje **desabilitadas** em produção aparecem como `pending` (não há histórico de aprovação). Aprovar de novo é seguro.
- `version` vem de `npm_package_version` (mesma regra do `/api/health`); em `node dist/main` vira `1.0.0`.
- Respostas de `PATCH /api/backoffice/organizations/:id/enable|disable` agora incluem o campo `approvedAt` (aditivo).

## Propostas de mudança de contrato
- Nenhuma obrigatória. Sugestões: (a) o contrato não fixa o status de `X-Admin-Actor` ausente — usamos 400
  `ADMIN_ACTOR_REQUIRED`; (b) erro de validação usa o código `VALIDATION_ERROR`; erro inesperado, 500 `INTERNAL_ERROR`.

## Fase 3 · C — desligar o backoffice antigo (2026-12-24)
| Critério | Resultado | Evidência |
|---|---|---|
| `/api/backoffice/*` e `/api/admin-management/*` respondem 404 | PASS | e2e `the old backoffice and admin-management routes are gone (404)` (10 rotas) + curl local na 4210 |
| `internal-admin` segue funcionando (suspend/reactivate via `BackofficeService`, WhatsApp) | PASS | `internal-admin.e2e-spec.ts` 26/26 |
| Admin da plataforma vê "O backoffice agora fica em admin.softv.cloud" com link | PASS | Playwright `backoffice moved` (login, /dashboard redireciona, sair) + GIF |
| Dono de clínica entra normalmente no painel | PASS | Playwright `sign-in › success … /dashboard` + GIF |
| `/backoffice` no client dá 404 | PASS | Playwright `the old /backoffice route is gone` |
| jest / e2e / tsc / lint / next build | PASS | jest 408/408; e2e 80/82 (as 2 falhas, `app.e2e` e `reminders` task 14, também falham em `c635667`); tsc api+client ok; lint api 571 erros/87 avisos = antes, client 0; `next build` ok |

Client Playwright (não-gallery): 417 passaram, 6 falharam — `clients.spec` :128/:143 e `professional-hours.spec` :58
(desktop+mobile), que falham igual em `c635667` (pré-existentes, fora do escopo).
