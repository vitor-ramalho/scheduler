# Tech plan — Comissão por profissional   (← PRD: ./PRD.md)
Status: approved 2026-12-23 (built; see "As built" at the end and STATUS.md) · branch `feat/comissao` (from main `858783d`) · worktree `scheduler-comissao`

## Approach
**Novo módulo `api/src/commissions/`, isolado em tabelas próprias.** O único ponto de contato com código
existente é `AppointmentsService` (status e troca de profissional). Motivos:
- a branch do link público/sinal mexe em `professionals`, `services`, `organizations.settings` e
  `appointments` ao mesmo tempo → tabelas próprias minimizam conflito de merge;
- `RemindersAdminService.updateSettings` regrava `organizations.settings` inteiro
  (`{ reminders, whatsappBooking }`) e apagaria uma chave `commission` → a configuração da org vai numa
  tabela própria, não no jsonb. Rejeitado: colunas em `professionals`/`organizations.settings`.

### Dados (migration `1768300000000-Commissions`, = último do main `1766300000001` + 2·10⁹)
- `commission_settings` — `organizationId` PK/FK CASCADE, `includeRetainedDeposit bool default false`,
  `updatedAt`. Linha ausente = padrões.
- `commission_rules` — `id`, `organizationId` FK CASCADE, `professionalId` FK CASCADE, `enabled bool`,
  `defaultPercent numeric(5,2) CHECK 0..100`, `UNIQUE(professionalId)`.
- `commission_service_rates` — `id`, `organizationId`, `professionalId` FK CASCADE, `serviceId` FK CASCADE,
  `percent numeric(5,2) CHECK 0..100`, `UNIQUE(professionalId, serviceId)`.
- `commission_entries` (livro-razão, só INSERT; a única mutação é `reversedAt`/`closingId`):
  `id`, `organizationId`, `professionalId` FK RESTRICT, `appointmentId` FK **SET NULL** (LGPD: não bloqueia
  exclusão), `serviceId` null (sem FK), `serviceName` text null, `kind enum('servico','estorno','ajuste','sinal_retido')`,
  `baseCents int`, `percentBps int` (40,00% = 4000), `amountCents int`, `occurredAt timestamptz`,
  `reason text null`, `reversalOfId uuid null` FK, `reversedAt timestamptz null`, `closingId uuid null` FK,
  `createdByUserId uuid null`, `createdAt`.
  - **Idempotência:** `UNIQUE (appointmentId, kind) WHERE kind IN ('servico','sinal_retido') AND "reversedAt" IS NULL`
    (um lançamento ativo por agendamento e tipo); insert com `ON CONFLICT DO NOTHING`.
  - `UNIQUE (reversalOfId)` — um original só é estornado uma vez.
  - CHECK: `kind='ajuste'` ⇒ `reason` não nulo e `appointmentId` nulo.
- `commission_closings` — `id`, `organizationId`, `professionalId`, `periodFrom`, `periodTo` (date),
  `totalCents`, `paidAt date`, `paymentMethod enum('pix','dinheiro','transferencia','outro')`, `note null`,
  `paidByUserId`, `createdAt`. Só existe pago (marcar pago = criar fechamento); sem desfazer na v1.
- Professional delete: `appointments.professionalId` já impede apagar profissional com atendimentos; o
  RESTRICT do lançamento é coerente com isso.

### Lógica pura (`commission.logic.ts`, testável sem DB)
- `priceToCents(price: number|null)` = `Math.round(price*100)` (preço tem 2 casas; erro de float < 0,5).
- `percentToBps("40.5")` via string (sem float); valida 0–100, ≤ 2 casas.
- `commissionCents(base, bps)` = `Math.floor((base*bps + 5000) / 10000)` — inteiro, half-up, base ≥ 0.
  Estorno = negação exata do original (não recalcula).
- `periodRange(kind, ref, tz)` → `[from, to)` para semana (seg–dom) / quinzena / mês / custom, reusando
  `common/time/clinic-time.ts`.
- `resolvePercent(rule, overrides, serviceId)` → bps ou `null` (desativado/sem regra ⇒ sem lançamento).

### Gatilho (dentro da mesma transação da mudança de status)
`AppointmentsService.updateStatus(id, orgId, status, actorUserId?)` passa a rodar em
`dataSource.transaction`: lê o agendamento com `lock: pessimistic_write`, salva, e chama
`CommissionLedgerService.syncAppointment(manager, appointment, prevStatus, actorUserId)`:
- `prev≠realizado → realizado`: resolve regra; se houver, `INSERT … ON CONFLICT DO NOTHING` do `servico`.
- `prev=realizado → outro`: estorna o ativo (ver abaixo).
- `updateDetails` com troca de profissional num `realizado`: estorna + lança para o novo, mesma transação.
- **Estorno:** insere linha `estorno` com valores negativos, `reversalOfId`, e marca `reversedAt` no original.
  `occurredAt` do estorno = do original se o original ainda está aberto (os dois se anulam no mesmo
  fechamento), senão `now()` (cai no próximo fechamento = desconto do que já foi pago). (AC7, AC19)
- Falha no lançamento faz a mudança de status falhar inteira (dinheiro não pode ficar inconsistente) —
  diferente do outbox do Caixa, que é best-effort. `osOutbox.enqueueOnRealizado` continua depois do commit.
- `BookingService.cancelByClient` já chama `updateStatus`; sem ator (`createdByUserId=null`).

### Gancho do sinal retido (decisão 6) — contrato para a branch do sinal
```ts
// CommissionLedgerService
onDepositRetained(manager: EntityManager, input: {
  organizationId: string; appointmentId: string; professionalId: string;
  serviceId: string | null; amountCents: number; actorUserId?: string;
}): Promise<void>
```
Se `commission_settings.includeRetainedDeposit` for falso (padrão) ⇒ no-op. Se verdadeiro ⇒ lançamento
`sinal_retido` com `base = amountCents` e o % resolvido como no `servico`, idempotente pelo mesmo índice.
A branch do sinal chama isso quando o sinal vira `retido`; nada a chama nesta branch.

### API (`/commissions`, `JwtAuthGuard + OrganizationEnabledGuard + RolesGuard`, `@Roles('admin')` na classe)
Todos os ids recebidos são validados contra `organizationId` do JWT; id de outra org ⇒ 404.
| Rota | Função |
|---|---|
| `GET/PUT /commissions/settings` | `{ includeRetainedDeposit }` |
| `GET /commissions/rules` | por profissional da org: `enabled`, `defaultPercent`, `overrides[{serviceId,percent}]` |
| `PUT /commissions/rules/:professionalId` | upsert regra + substitui overrides (transação) |
| `GET /commissions/statement?from&to` | por profissional: totais + lançamentos (abertos com `occurredAt < to` e pagos com fechamento no período), flag `atrasado` |
| `POST /commissions/adjustments` | `{ professionalId, amountCents≠0, reason≥3, occurredAt? }` |
| `POST /commissions/closings` | `{ professionalId, from, to, paidAt, paymentMethod, note? }` → trava abertos `occurredAt < to` com `UPDATE … WHERE closingId IS NULL … RETURNING`; 0 linhas ⇒ 409 |
| `GET /commissions/closings?professionalId` | histórico |
| `GET /commissions/closings/:id` | fechamento + lançamentos (página de impressão) |
Dinheiro sempre em centavos no JSON; % como string `"40.00"`. DTOs com `class-validator` (padrão do repo).

### Cliente (`client/src/app/dashboard/comissoes/`)
- Item "Comissões" na sidebar só para `orgRole=admin` (padrão de Integrações).
- `services/commissionService.ts` (padrão de `integrationService.ts`).
- Aba **Fechamento** (padrão): seletor de período (semana/quinzena/mês/intervalo, com ‹ ›), tabela por
  profissional (atendimentos, base, comissão, ajustes, a pagar, status), expandir lista; ações
  Exportar CSV (gerado no cliente via Blob — sem rota nem dependência), Imprimir (rota
  `comissoes/imprimir?…` com CSS de impressão + `window.print()`), Ajuste (dialog: valor ±, motivo),
  Marcar pago (dialog: data, forma, obs.).
- Aba **Regras**: lista de profissionais com switch ativo, % padrão, e editor de overrides por serviço.
- Aba **Histórico**: fechamentos pagos (data, profissional, período, total, forma, quem pagou) → imprimir.
- Configuração "sinal retido entra na comissão" na aba Regras (switch).
- Reusa `components/ui/*` (Dialog, AlertDialog, Switch, Table) e `useLoad`.

**Matriz de estados (contrato de UI, gate junto com este plano):**
| Superfície | Estados |
|---|---|
| Fechamento | carregando · vazio (nenhum profissional com comissão ativa → CTA "Configurar regras") · período sem lançamentos · com dados (aberto / pago / misto) · atrasados sinalizados · erro de rede (retry) |
| Linha expandida | lista · "sem preço" em lançamento base 0 · estorno (valor negativo, riscado no original) · ajuste (motivo) |
| Dialog Marcar pago | padrão · enviando · 409 (já pago/sem abertos → recarrega) · erro |
| Dialog Ajuste | padrão · validação (valor 0, motivo curto) · enviando · erro |
| Regras | carregando · sem profissionais · lista · salvando · erro de validação de % · sem serviços (override desabilitado) |
| Histórico | carregando · vazio · lista |
| Staff | item de menu oculto; rota direta mostra "Acesso restrito a administradores" |

## Impact map
- Novo: `api/src/commissions/{commissions.module,controller,ledger.service,closings.service,commission.logic,…spec}.ts`,
  `entities/*.entity.ts`, `dto/*.ts`; `api/src/migrations/1768300000000-Commissions.ts`.
- Alterado: `appointments.service.ts` (transação + gancho em `updateStatus`/`updateDetails`, parâmetro
  `actorUserId`), `appointments.controller.ts` (passa `userId`), `appointments.module.ts` (importa
  `CommissionsModule`), `app.module.ts`, specs de appointments (mock do ledger/DataSource).
- Novo: `api/test/commissions.e2e-spec.ts` (Postgres real, padrão `os-delivery.e2e-spec.ts`, pula sem DB).
- Novo: `api/scripts/seed-comissao-demo.ts` + script npm `seed:comissao`.
- Cliente: `app/dashboard/comissoes/**`, `services/commissionService.ts`, sidebar, mensagens i18n se o
  padrão do arquivo exigir, `e2e/comissoes.spec.ts` + mocks.
- Docs: `docs/specs/comissao/STATUS.md`.
- Sem nova dependência.

## Test strategy
- **Unit (jest):** `commission.logic.spec.ts` — arredondamento (AC13, incl. 0%, 100%, base 0), validação de %
  (AC1), períodos (semana cruzando mês, quinzena 16–31/28/29, mês, fuso), `resolvePercent` (AC2, AC10).
- **Unit:** `appointments.service.spec.ts` — ledger chamado nas transições certas e não nas outras (AC5–9, 12).
- **e2e real Postgres** (`commissions.e2e-spec.ts`): idempotência e concorrência (2× `realizado` em paralelo → 1
  ativo, AC6), estorno/relançamento (AC7, 8), snapshot (AC14), sem preço (AC11), troca de profissional (AC12),
  fechamento + trava + estorno pós-pago (AC17–19), marcar pago concorrente (AC20), ajuste (AC15), 403 staff
  (AC3), isolamento A×B em cada rota (AC4, 25), no-op do gancho (AC24), exclusão de agendamento não bloqueada (AC26).
- **Cliente:** `npm run build`, `npm run lint`, Playwright `e2e/comissoes.spec.ts` com API mockada: fechamento
  renderiza totais, dialog marcar pago, validação de ajuste, CSV baixado com total correto (AC21), staff sem acesso.
- **Manual com seed:** fluxo AC22 cronometrado nos servidores locais :4020/:4021.

## Task breakdown
| # | Task | Size | Owner | Acceptance test |
|---|---|---|---|---|
| 1 | `commission.logic.ts` + spec | jr | backend | logic spec verde (AC1, 2, 10, 13, períodos) |
| 2 | Entidades + migration `1768300000000` | sr | backend | `migration:run` / `revert` / `run` limpos em `scheduler_comissao`; índices/CHECKs presentes |
| 3 | `CommissionLedgerService` + gatilho transacional em `AppointmentsService` (status + troca de profissional) + gancho do sinal | sr | backend | e2e AC5–12, 14, 24, 26; unit de appointments verde |
| 4 | Regras + settings (controller/DTOs) | jr | backend | e2e AC1–4, 23 |
| 5 | Statement, ajustes, fechamentos | sr | backend | e2e AC15–20, 25 |
| 6 | Seed `Barbearia Exemplo` | jr | backend | script roda 2× sem duplicar; statement do mês bate com contagem SQL |
| 7 | Cliente: service + aba Regras + sidebar | jr | frontend | Playwright regras; build/lint |
| 8 | Cliente: Fechamento (CSV, imprimir, ajuste, pagar) + Histórico | sr | frontend | Playwright AC16, 18, 21; build/lint |
| 9 | Self-review do diff + 1 passada de correção + bateria completa + STATUS.md | self | orchestrator | api unit + e2e, client build/lint/e2e — contagens reais no STATUS |

## Risks / rollout
- **Conflito com a branch do sinal** em `appointments.service.ts` (`updateStatus`) e `appointment.entity.ts`
  (novo status `aguardando_sinal`). Mitigação: mudança mínima e localizada; a regra "sai de `realizado` ⇒
  estorno" vale para qualquer status novo sem alteração. Migration com timestamp distante.
- **Transação no `updateStatus`** muda o comportamento: erro no ledger agora reverte a mudança de status.
  Intencional (consistência financeira); coberto por teste.
- **Preço mutável:** como o agendamento não guarda preço, a base é o preço no momento da conclusão. Se o
  preço mudar entre agendar e concluir, vale o da conclusão. Documentado; guardar preço no agendamento é
  trabalho futuro (provável na branch do sinal, que precisa do valor do serviço).
- **Atrasados:** um atendimento antigo concluído depois de o período ser pago entra no próximo fechamento
  (sinalizado), nunca reabre o pago.
- Sem push/deploy. Merge após sign-off; ordem sugerida: link/sinal primeiro, depois comissão (rebase simples).

## As built — deviations from the plan above (2026-12-23)
- **Percent stored as integer basis points** (`defaultBps`, `bps` int, CHECK 0..10000) instead of `numeric(5,2)`:
  exact integer math end to end; the API still speaks percent numbers (`40`, `33.33`).
- **Ledger sync is a state-based `reconcile(org, appointmentId, actor)`**, one localized call after the save in
  `updateStatus` (and in `updateDetails` when the professional changes), not a transaction around the save. It
  locks the appointment row, re-reads the committed status and makes the ledger match it, so repeats and racing
  requests converge on the last committed status (e2e "converges on the last committed status"). Trade-off: if
  the ledger write fails, the status is already saved and the request returns 500; re-sending the same status
  heals it (idempotent). Chosen to keep the merge with the PIX branch trivial (Stakeholder ask).
- **Deposit hook takes only** `{ organizationId, appointmentId, amountCents, actorUserId? }` (+ optional
  `EntityManager`); professional and service are read from the org-scoped appointment, so a caller cannot attach
  a deposit to another org's professional.
- **Period presets are computed in the client** (`client/src/app/dashboard/comissoes/lib.ts`); the API takes
  inclusive `from`/`to` calendar dates and converts them with `clinicDateRange` (new, in `clinic-time.ts`).
- **No `GET /closings/:id` CSV/PDF on the server**: CSV is built in the browser (`;`-separated, BOM, decimal
  comma); print = `/dashboard/comissoes/imprimir` (`?from&to` or `?closing=id`) + `window.print()`.
- FKs to `professionals` from entries/closings use the default NO ACTION (not RESTRICT) so deleting an org still
  cascades; `paidByUserId`/`createdByUserId` have no FK on purpose (audit outlives a removed user).
