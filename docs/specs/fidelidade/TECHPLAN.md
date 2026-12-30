# TECHPLAN — Agendador → Caixa (fidelidade)

Aprovado pelo Ômega em 30/12/2026, com a emenda v1.1 do CONTRACT (ciclo no `externalRef`; 408/429/5xx/rede = retry).

## Abordagem
Espelhar a integração de OS (`api/src/integrations/os-*`), reaproveitando `signRequest`, `classifyStatus`,
`nextDelayMs`, `ssrf-guard`, `decryptToken` e a linha `organization_integrations` (URL + chave).

- **Config:** coluna `loyaltyEnabled boolean default false` em `organization_integrations`; DTO/GET/PUT
  de `/integrations/caixa` ganham o campo. Independente do toggle `enabled` (que é o da OS).
- **Outbox:** tabela `loyalty_deliveries` (id, organizationId, appointmentId, type `credit|reversal`,
  payload jsonb, status `pending|delivered|failed`, attempts, nextAttemptAt, lastError, result, timestamps),
  `cycle int`, `UNIQUE(appointmentId, cycle, type)`. `externalRef = agendador:appointment:<id>:<ciclo>`:
  ciclo 1 no 1º credit, +1 a cada credit depois de um reversal; o reversal usa o ciclo do credit que estorna.
- **Gatilho:** `AppointmentsService.updateStatus`, depois do commit (como a OS):
  - entrou em `realizado` → `enqueueCredit` (só se `loyaltyEnabled`);
  - saiu de `realizado` → `enqueueReversal` (só se o último ciclo tem credit e ainda não tem reversal;
    não depende do toggle: fica estacionado enquanto desligado e sai quando religa).
  Ambos nunca lançam exceção.
- **Ordem:** um reversal não é reivindicado enquanto o credit do mesmo atendimento estiver `pending`
  (senão o Caixa responderia NOT_CREDITED e depois creditaria).
- **Entrega:** `LoyaltyOutboxService.deliverDue` + job em intervalo (mesmo padrão `OsDeliveryJob`,
  `LOYALTY_DELIVERY_DISABLED`). Toggle desligado na hora do envio → estaciona 1h sem gastar tentativa.
- **Telefone:** `+55` + nacional (10 ou 11 dígitos, com/sem 55, DDD válido). Inválido → não enfileira; o log só tem os 4 últimos dígitos.
- **HTTP compartilhado:** `caixa-client.ts#postToCaixa` (chave, HMAC, guard SSRF, erros genéricos) usado pela OS e pela fidelidade.
- **amountCents:** `appointment.priceCents` (snapshot já gravado ao entrar em realizado).
- **UI:** um `Switch` a mais no card de Integrações; textos em `messages/*`.

## Testes
- Unit (`loyalty-delivery.logic.spec.ts`): payload, E.164, ordem/idempotência.
- E2E real Postgres + Caixa falso (`test/loyalty-delivery.e2e-spec.ts`): credit assinado; repetir
  realizado não duplica; reversal depois do credit; falta sem envio; 503 → retry; 403 MODULE_DISABLED →
  failed sem retry; toggle desligado → nada; `duplicate`/`ignored` = entregue.
- Suites atuais (`npm test`, `test:e2e`) e `build` de api e client continuam verdes.

## Limites conhecidos
- O job de entrega é o mesmo da OS (`OsDeliveryJob`): `OS_DELIVERY_DISABLED=true` também pausa a fidelidade.
- Ligar o toggle libera na hora as linhas estacionadas (`releaseParked`, relógio do banco).

## Tarefas
1. Migration + entidade + config (self). 2. Lógica + outbox + job + gatilho (self). 3. UI toggle (self).
4. Testes unit/e2e (self). 5. Seed + GIF Playwright com Caixa falso (self).

## Estado (resume point)
Implementado na `feat/fidelidade`. Testes: `api` unit + `test/loyalty-delivery.e2e-spec.ts` (Postgres real + Caixa falso);
client `e2e/integracoes.spec.ts`. Demo: `docs/specs/fidelidade/demo/record-gif.mjs` grava o GIF contra o Caixa real local.

Ponta a ponta contra o Caixa real (30/12/2026, tenant `cafe-fidelidade`, API :3110, web :3111; cliente João Lima,
(31) 99999-0002, que já tinha cartão com 3 pontos):
- realizado → ciclo 1 `credit` → `credited` (saldo 4);
- de volta a agendado → ciclo 1 `reversal` → `reversed` (saldo 3);
- realizado de novo → ciclo 2 `credit` → `credited` (saldo 4);
- reenvio do mesmo evento do ciclo 2 → `duplicate`, sem movimento novo no Caixa;
- cliente sem cartão (Felipe Dias) → `ignored` / `NO_CARD`.
- Não testado contra o real: 403 `MODULE_DISABLED` (exigiria desligar o módulo no tenant do Bento); está coberto no e2e com Caixa falso.
- Evidência: `demo/fidelidade.gif` e `demo/caixa-historico.png` (histórico do Caixa com +1, −1, +1 do Agendador).

Resultados (30/12/2026, banco `scheduler_fidelidade_dev` em :55432):
- api unit: 54 suites / 413 testes verdes. api e2e: 90/91; a falha `app.e2e` (GET / → 404) também acontece na HEAD.
- `loyalty-delivery.e2e`: 9/9. `os-delivery.e2e`: 4/4 (depois de extrair o `postToCaixa`).
- client Playwright: 419 passed, 6 failed, 41 skipped. As 6 falhas (`clients.spec` QA#5/QA#8, `professional-hours.spec`)
  também acontecem na HEAD. `integracoes.spec`: tudo verde.
- builds: `api` e `client` ok. Rodar o Playwright num worktree precisa de `client/.env.local` com
  `NEXT_PUBLIC_API_URL=http://localhost:3020`.
