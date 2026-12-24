# PRD — API interna de admin do Agendador (backoffice unificado v1)
Status: approved (o gate é o contrato) · Stakeholder: orquestrador · Data: 2026-12-24
Contrato: `softv-admin/docs/specs/backoffice-unificado/CONTRACT.md` (v1, aprovado).

## Problema
O backoffice do Agendador só serve para habilitar empresa e conectar WhatsApp, e tem login próprio
(usuário `role=admin` dentro do app). O `softv-admin` vai centralizar isso. O Agendador continua dono dos
dados e expõe uma API interna, alcançável só pela rede Docker `edge`, protegida por token.

## Escopo
- In: módulo `internal-admin` em `/api/internal/admin/v1` (rotas comuns + extensão WhatsApp), guard de
  token interno, mapeamento de status, migração `approvedAt`, alias `agendador-api` no compose, env nova.
- Out: telas (são do `softv-admin`), desligar `/api/backoffice` (fase 3), bloqueio no Caddy (agente do Caixa),
  deploy.

## Mapeamento de status (Agendador → `TenantStatus`)
O schema tinha só `organizations.enabled` (o cadastro cria `enabled=false`, "Cadastro recebido"; o
backoffice antigo liga/desliga). Ele não distinguia "nunca aprovada" de "desabilitada". Migração mínima:

- coluna `organizations."approvedAt" timestamp NULL` (`ADD COLUMN IF NOT EXISTS`, não destrutiva);
- backfill: `approvedAt = createdAt` onde `enabled = true` (idempotente: só onde `approvedAt IS NULL`);
- empresas hoje desabilitadas ficam com `approvedAt NULL` → aparecem como `pending` (não há como saber se
  já foram aprovadas; aprovar de novo é seguro);
- daqui em diante, um hook da entidade (`@BeforeInsert/@BeforeUpdate`) grava `approvedAt` na primeira vez que
  `enabled` vira `true`, por qualquer caminho (backoffice antigo, `organizations`, seed, API interna).

| `enabled` | `approvedAt` | `TenantStatus` |
|---|---|---|
| true | qualquer | `active` |
| false | NULL | `pending` |
| false | preenchido | `suspended` |

A organização técnica `system-admin` (dona dos usuários admin da plataforma) fica fora da lista e das contagens.

Motivo da suspensão: gravado em `audit_log` (já existe), com `actorType='admin'`,
`data = { actor: <X-Admin-Actor>, reason }`. Toda mutação interna (approve, suspend, reactivate, whatsapp)
grava uma linha em `audit_log`.

## Critérios de aceite
1. Sem `ADMIN_INTERNAL_TOKEN` (ausente ou vazia) toda rota interna responde 503 `INTERNAL_API_DISABLED`.
2. Sem `Authorization`, com token errado ou de tamanho diferente → 401 `UNAUTHORIZED`; a comparação é timing-safe.
3. Sem `X-Admin-Actor` (ou inválido, não e-mail) → 400 `ADMIN_ACTOR_REQUIRED`.
4. Rotas internas não dependem de JWT de usuário, guard de roles ou rate limit (não há guard global no app).
5. `GET /health` → `{ ok: true, product: 'agendador', version }`.
6. `GET /stats` → contagens por `pending/active/suspended`, coerentes com o mapeamento.
7. `GET /tenants` lista `TenantSummary` com `total`; filtra por `status`; `q` busca nome, documento (dígitos)
   ou e-mail (da empresa ou de usuário); pagina com `page`/`pageSize` (≤100; inválido → 400).
8. `GET /tenants/:id` → `TenantDetail` com usuários e `extra`; id inexistente ou não-UUID → 404 `TENANT_NOT_FOUND`.
9. `approve` pending→active; `suspend` active→suspended exige `reason` (1–500 chars, senão 400);
   `reactivate` suspended→active; transição inválida → 409 `INVALID_TRANSITION`.
10. `POST/DELETE /tenants/:id/whatsapp` delegam ao `WhatsappConnectionService` (mesmos corpos do backoffice).
11. Erros no formato `{ error: { code, message } }` com mensagem pt-BR.
12. `/api/backoffice/*` e `admin-management` seguem funcionando como antes (suíte atual verde).
13. Compose de prod: API na rede `edge` com alias `agendador-api` e env `ADMIN_INTERNAL_TOKEN`.
