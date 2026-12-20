# Tech plan — WhatsApp: lembretes + agendamento
(← PRDs: `../lembretes-whatsapp/PRD.md` (L) e `./PRD.md` (A), ambos aprovados)
Status: draft 2026-12-19 · um plano para os dois PRDs, porque eles dividem a conexão com a Meta, o
webhook, o cliente da API e o consentimento.

## Approach

### Em camadas
Toda regra de negócio fica numa **camada de operações** que não sabe nada de WhatsApp. O fluxo de
botões de agora e o chatbot com IA de depois chamam essa mesma camada (decisão 1 do PRD A).

```
Meta webhook ─► WhatsappWebhookController ─► roteia por phone_number_id → organização
                                               │
                        ┌──────────────────────┴─────────────────────┐
                        ▼                                            ▼
              ConversationService (botões)               ReminderReplyHandler
              [futuro: AiConversationService]            (Confirmar / Não poderei ir / SAIR)
                        │                                            │
                        ▼                                            ▼
              BookingService (operações) ◄──────────── AppointmentsService (já existe)
              listServices · listProfessionals · listDays · listSlots · book · upcoming · cancel
                        │
                        ▼
              availability.ts (função pura: expediente − ocupados → horários)

ReminderJob (a cada 5 min) ─► ReminderService ─► EmailService (já existe) + WhatsappApiClient
```

### Decisões técnicas
1. **Provedor:** WhatsApp Cloud API da Meta.
   - Um **app Meta da plataforma** e um webhook só para todas as clínicas. O `phone_number_id` de cada
     evento identifica a clínica, e um número desconhecido é ignorado (A-AC12).
   - O envio usa o `axios`, que já é dependência. Nenhum SDK novo.
2. **Assinatura do webhook:** `X-Hub-Signature-256`, um HMAC-SHA256 do corpo bruto com
   `META_APP_SECRET`.
   - Exige `rawBody: true` no `NestFactory.create`.
   - Assinatura inválida → 401, sem processar nada.
   - O `GET` de verificação usa `META_WEBHOOK_VERIFY_TOKEN`.
3. **Token de cada clínica:** criptografado com AES-256-GCM (`node:crypto`), chave em
   `WHATSAPP_TOKEN_KEY` (32 bytes, base64).
   - Nunca é serializado (`@Exclude`), nunca vai para log nem para o front (L-AC7).
4. **Conflito atômico (A-AC4):**
   - Hoje `assertNoConflict` faz um `findOne` e depois um `save`, então dois pedidos simultâneos
     passam os dois.
   - Fica uma **exclusion constraint** no Postgres: `btree_gist`,
     `EXCLUDE USING gist ("professionalId" WITH =, tsrange("startDate","endDate") WITH &&) WHERE (status <> 'cancelado')`.
   - O erro `23P01` vira o mesmo `409 APPOINTMENT_CONFLICT` de hoje, e o `assertNoConflict` continua
     existindo para dar a mensagem bonita.
   - Vale para a Agenda e para o WhatsApp (A-AC10).
5. **Horários livres:** função pura
   `availableSlots({ workingHours, durationMin, busy[], from, to, now, timezone, leadMin = 120, stepMin = 15 })`.
   - Sem I/O, e é onde ficam os testes de A-AC1.
   - O expediente é interpretado no **fuso da clínica**: nova coluna `organizations.timezone`, padrão
     `America/Sao_Paulo`, com conversão via `Intl`, sem dependência nova.
6. **Estado da conversa:** tabela `whatsapp_conversations (organizationId, waId, state jsonb,
   updatedAt, handoffUntil)`.
   - Se `updatedAt` passou de 30 min, a conversa volta ao menu (A-AC11).
   - Com `handoffUntil` no futuro, o robô fica calado (A-AC8).
   - Quem escolher "Falar com a recepção" grava `handoffUntil = now + 24h`.
7. **Interativos da Meta:** no máximo 10 linhas por lista, 24 caracteres por título e 3 botões de
   resposta.
   - Dias e horários são paginados: 9 itens + "Mais…".
   - Profissionais e serviços acima de 10 também paginam.
8. **Job de lembretes:** um `setInterval` de 5 min no `OnModuleInit`, sem `@nestjs/schedule`.
   - A segurança contra duplicidade não depende do job. Ela vem de
     `reminder_log UNIQUE(appointmentId, channel, kind, appointmentStart)`.
   - Rodar duas vezes, ou com duas réplicas, não duplica (L-AC1).
   - Remarcar muda o `appointmentStart`, o que gera um novo lembrete; o antigo some porque o filtro
     usa o horário atual (L-AC3).
   - No máximo 3 tentativas, com o motivo da falha no log (L-AC5).
9. **Templates (lembrete e confirmação fora da janela de 24 h):**
   - Criados via API na conta WhatsApp Business (WABA) **de cada clínica** ao conectar:
     - `lembrete_consulta`, com botões de resposta rápida "Confirmar" / "Não poderei ir"
     - `confirmacao_agendamento`
   - A aprovação da Meta é assíncrona. Enquanto não sai, o canal WhatsApp aparece como "aguardando
     aprovação da Meta" e só o e-mail é enviado.
   - Dentro do fluxo de agendamento, a confirmação vai como mensagem comum, porque a conversa está
     aberta.
10. **Avisar a recepção** (A-AC7, A-AC8, L-AC2): e-mail para `organizations.email` pelo
    `EmailService`. Uma notificação dentro do app fica fora do escopo.
11. **Telefone:** a Meta manda `wa_id` como `55DDDNNNNNNNN`, às vezes sem o 9 de celulares antigos.
    - Um `normalizePhoneBR()` compara só os dígitos, com e sem `55`, e com e sem o 9 após o DDD.
    - O cliente casado ou criado pelo WhatsApp guarda `waId` para os próximos contatos.

### Rejeitado
- **`@nestjs/schedule` / BullMQ:** é dependência nova para um job de 5 min; o `UNIQUE` já garante
  idempotência. Se precisar de fila de verdade, ver o `shortcut:` no job.
- **BSP terceiro (Z-API, Twilio):** o PRD decidiu pela API oficial.
- **Guardar o estado da conversa em memória:** perde tudo no deploy e quebra com duas réplicas.

## Pré-requisitos externos ⚠️ (bloqueiam ir para produção, não o desenvolvimento)
1. **App Meta da plataforma**, com WhatsApp e **Embedded Signup**:
   - exige verificação da empresa (Business Verification);
   - exige o app aprovado como *Tech Provider* para outras empresas conectarem números;
   - isso leva dias a semanas e só o Vitor pode fazer.
2. Enquanto isso não sai, o desenvolvimento usa o **número de teste** do próprio app Meta, conectado
   por um formulário manual (só no backoffice, sem Embedded Signup) com `phoneNumberId`, `wabaId` e
   token.
3. **Custo** (L, decisão 3), conferir na tabela oficial antes do lançamento:
   - template *utility* no Brasil ≈ **US$ 0,008 / R$ 0,035** por mensagem;
   - grátis quando entregue dentro de uma janela de atendimento aberta;
   - a conversa iniciada pelo cliente (o fluxo de agendamento) não paga template;
   - fontes terceiras divergem nas datas de vigência, por isso a conferência.

## Impact map

**Banco** (migrations novas em `api/src/migrations/`, sem `synchronize`):

| Mudança | Para |
|---|---|
| `clients`: tira o `UNIQUE` global de `email`, `phone` e `identifier`; põe `UNIQUE(organizationId, phone)`, `UNIQUE(organizationId, email) WHERE email IS NOT NULL` e `UNIQUE(organizationId, identifier)`; `email` passa a aceitar null; colunas novas `waId`, `whatsappConsentAt`, `whatsappConsentByUserId`, `whatsappConsentSource` (`recepcao`\|`whatsapp`) e `whatsappOptOutAt` | A-AC5, A-AC6, L-AC4 |
| `professionals`: `workingHours jsonb NOT NULL DEFAULT '[]'` com `[{weekday 0-6, start "HH:mm", end "HH:mm"}]`; também tira o `UNIQUE` global de `email` e `phone` e põe por clínica (mesmo bug do cliente) | A-AC1 |
| Tabela `services` (`id`, `organizationId`, `name`, `durationMin`, `active`, timestamps) e `service_professionals` (N:N) | A-AC1, A-AC2 |
| `appointments`: `serviceId NULL` e `source` (`agenda`\|`whatsapp`, default `agenda`) + extensão `btree_gist` + exclusion constraint. A migration **para com uma mensagem clara** se já houver sobreposição, para alguém resolver antes. | A-AC3, A-AC4, A-AC10 |
| `organizations`: `timezone` (default `America/Sao_Paulo`), `address` e `settings jsonb` com `{ reminders: { email, whatsapp, leadHours: [24] }, whatsappBooking: false }` | L-AC6, A-AC3, A-AC9 |
| Tabela `whatsapp_connections` (`organizationId UNIQUE`, `phoneNumberId UNIQUE`, `wabaId`, `displayPhone`, `accessTokenEnc`, `status`, `templates jsonb`) | L-AC7, A-AC12 |
| Tabela `whatsapp_conversations` (ver decisão 6) | A-AC8, A-AC11 |
| Tabela `reminder_log` (`appointmentId`, `channel`, `kind`, `appointmentStart`, `status` enviado\|entregue\|lido\|falhou\|respondido, `attempts`, `error`, `providerMessageId`, timestamps, `UNIQUE` da decisão 8) | L-AC1, L-AC3, L-AC5 |

**API:**
- `api/src/services/`: módulo novo com o CRUD de serviços, por clínica, no mesmo padrão de
  `professional/`.
- `api/src/professional/`: DTO e validação de `workingHours`, com faixas sem sobreposição e
  `start < end`.
- `api/src/clients/`: DTO com `email` opcional, consentimento (grava data e usuário a partir do JWT) e
  `409` amigável para telefone duplicado.
- `api/src/appointments/`:
  - `serviceId` no DTO; com serviço, o `endDate` é calculado se vier vazio;
  - tradução do erro `23P01`;
  - os GETs devolvem `service` e `source`.
- `api/src/booking/` (novo):
  - `availability.ts` (pura) e `availability.spec.ts`;
  - `booking.service.ts`, a camada de operações.
- `api/src/whatsapp/` (novo):
  - `whatsapp-api.client.ts` (Graph API: text, interactive list/buttons, template, create template);
  - `token-crypto.ts`;
  - `webhook.controller.ts` (GET verify, POST com assinatura);
  - `conversation.service.ts` (máquina de estados do fluxo);
  - `reply.handler.ts` (botões dos lembretes, SAIR);
  - `connection.service.ts` e controller de configuração (conectar, status, templates);
  - `phone.ts` (`normalizePhoneBR`).
- `api/src/reminders/` (novo):
  - `reminder.service.ts`, que seleciona os pendentes, envia e grava o log;
  - `reminder.job.ts`, com o `setInterval`;
  - controller de histórico e prévia.
- `api/src/notification/email.service.ts`:
  - template de lembrete;
  - aviso à recepção;
  - **todas as datas formatadas com `timeZone` da clínica**.
  - Bug existente: hoje `toLocaleTimeString` roda no fuso do container (UTC), então o e-mail mostra
    a hora 3 h adiantada.
- `api/src/main.ts`: `rawBody: true`.
- `api/src/config/`: `whatsapp.config.ts` com `META_APP_ID`, `META_APP_SECRET`,
  `META_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_TOKEN_KEY` e `META_GRAPH_VERSION`.
- `.env.example`, `docker-compose.prod.yml` e `docs/deploy/VPS.md`: variáveis novas e a URL do
  webhook.

**Client** (precisa de contrato de UI antes: `/design-brief`, gate humano):
- `/dashboard/services`: lista e formulário de serviços, com item novo no menu.
- Formulário do profissional: editor de expediente.
- Formulário do cliente: e-mail opcional e checkbox "Aceita receber lembretes por WhatsApp".
- Agenda:
  - seleção de serviço, que preenche o fim;
  - mostra o serviço e um selo "WhatsApp" na consulta;
  - mostra o status confirmado/cancelado vindo da resposta.
- `/dashboard/lembretes` (volta ao menu):
  - conectar WhatsApp, status dos templates e o aviso de custo da Meta;
  - liga/desliga de e-mail, WhatsApp e agendamento pelo WhatsApp;
  - antecedência e prévia com dados reais;
  - histórico por agendamento.
- `client/src/services/`: `serviceService.ts` e `whatsappService.ts`, no padrão dos arquivos
  existentes.
- `client/locales/pt-BR.json` e `en-US.json`.

**Docs:**
- `docs/deploy/VPS.md`: variáveis e webhook.
- `docs/specs/*/` como ponto de retomada.
- Nota de arquitetura (camada de operações + webhook único) no topo deste plano. Não existe doc de
  arquitetura separado.

## Test strategy
- **Unit (jest, já configurado):**
  - `availability.spec.ts`:
    - expediente com duas faixas;
    - serviço de 30 e de 90 min (A-AC1);
    - ocupados e cancelados;
    - antecedência;
    - fuso (00:00 em São Paulo ≠ 00:00 UTC);
    - horário de verão desligado.
  - `normalizePhoneBR`.
  - `token-crypto` (ida e volta, adulteração falha).
  - Assinatura do webhook.
  - `ConversationService` com o `WhatsappApiClient` e o `BookingService` mockados: cada transição,
    timeout de 30 min, handoff, horário ocupado no último segundo.
  - `ReminderService`: seleção, idempotência, cancelado, remarcado, sem consentimento, falha com
    retentativa.
- **Integração com Postgres** (o compose de dev já sobe o banco): a exclusion constraint com
  `Promise.all` de dois `book()` no mesmo horário → um 201 e um 409 (A-AC4); migrations sobem e
  descem.
- **E2E da API** (`test/app.e2e-spec.ts`): o webhook com um payload real da Meta assinado com um
  secret de teste percorre o fluxo inteiro até a consulta aparecer em `GET /appointments` com
  `source=whatsapp`.
- **Manual** com o número de teste da Meta: um roteiro por critério de aceite, registrado em `QA.md`.
- **UI:** a harness de screenshots do pipeline, por estado do contrato aprovado.

## Task breakdown

**Fase 1: dados (PR 1)**

| # | Tarefa | Size | Owner | Teste de aceite |
|---|---|---|---|---|
| 1 | Migration + entidade: unicidade de `clients` e `professionals` por clínica, `email` opcional e campos de consentimento/opt-out/`waId`; DTOs e `409` amigável | sr | backend | Spec: mesmo telefone em 2 clínicas → ok; repetido na mesma → 409; cliente sem e-mail é criado; a migration sobe e desce num banco com dados |
| 2 | Migration + entidade: `services` + N:N e módulo CRUD por clínica | jr | backend | Spec do controller e do service: CRUD isolado por `organizationId` (o id de outra clínica dá 404) |
| 3 | `professionals.workingHours`, DTO e validação | jr | backend | Spec: faixa sobreposta ou `start >= end` → 400; GET devolve o expediente |
| 4 | `appointments.serviceId` e `source`; `endDate` calculado pelo serviço; exclusion constraint + `btree_gist` + pré-checagem de sobreposição; `23P01` → 409 | sr | backend | Teste de integração: dois creates simultâneos no mesmo horário → exatamente um salvo; a migration num banco com sobreposição para com a mensagem que lista os ids |
| 5 | `organizations.timezone`, `address` e `settings`; `EmailService` formata com o fuso da clínica | jr | backend | Spec: consulta às 13:00Z aparece como "10:00" no e-mail de uma clínica em `America/Sao_Paulo` |

**Fase 2: operações (PR 2)**

| # | Tarefa | Size | Owner | Teste de aceite |
|---|---|---|---|---|
| 6 | `availability.ts`, função pura | sr | backend | `availability.spec.ts` cobrindo todos os casos de A-AC1 + fuso + antecedência |
| 7 | `BookingService`: `listServices` (só oferecíveis, A-AC9), `listProfessionals` (só quem faz o serviço e tem expediente), `listDays` (14 dias com vaga), `listSlots` ("Qualquer um" = união), `book` (cria cliente se preciso e `source=whatsapp`), `upcoming`, `cancel` | sr | backend | Spec com repositórios mockados: um caso por critério A-AC1, AC2, AC5, AC7, AC9, AC10 |

**Fase 3: WhatsApp core (PR 3)**

| # | Tarefa | Size | Owner | Teste de aceite |
|---|---|---|---|---|
| 8 | `whatsapp.config.ts`, `token-crypto.ts`, entidade e serviço de `whatsapp_connections`, conexão manual (backoffice) | sr | backend | Spec: o token salvo não é texto puro; GET da conexão não devolve o token; criptografia adulterada falha |
| 9 | `WhatsappApiClient`: text, interactive list/buttons, template, criação de template | jr | backend | Spec com o axios mockado: payloads iguais aos exemplos da doc da Meta; erro da Graph API vira exceção com o motivo |
| 10 | Webhook: GET verify, POST com HMAC sobre o corpo bruto, roteamento por `phone_number_id`, statuses → `reminder_log`; `rawBody` no `main.ts` | sr | backend | E2E: assinatura errada → 401; `phone_number_id` desconhecido → 200 e nada processado; status `delivered` atualiza o log |
| 11 | Criação dos templates ao conectar + polling/atualização de status | jr | backend | Spec: conectar dispara a criação dos 2 templates; status `PENDING` deixa o canal WhatsApp inativo nos lembretes |

**Fase 4: lembretes (PR 4)**

| # | Tarefa | Size | Owner | Teste de aceite |
|---|---|---|---|---|
| 12 | `reminder_log` + `ReminderService` + job: e-mail e WhatsApp, respeitando consentimento, opt-out, settings, cancelado e remarcado, até 3 tentativas | sr | backend | Spec: L-AC1 (rodar 2× = 1 envio), AC3, AC4, AC5 |
| 13 | Confirmação na criação também por WhatsApp (template, com consentimento) | jr | backend | Spec: cria pela Agenda com consentimento → template de confirmação enviado e registrado; sem consentimento → só e-mail |
| 14 | `ReplyHandler`: "Confirmar" → `confirmado`; "Não poderei ir" → `cancelado` + aviso à recepção; "SAIR" → opt-out + log | jr | backend | Spec: L-AC2; SAIR grava `whatsappOptOutAt` e o próximo lembrete não sai pelo WhatsApp |
| 15 | Endpoints de histórico e prévia (com dados reais de um agendamento) | jr | backend | Spec: prévia traz nome, data no fuso da clínica e profissional; histórico isolado por clínica |

**Fase 5: fluxo de agendamento (PR 5)**

| # | Tarefa | Size | Owner | Teste de aceite |
|---|---|---|---|---|
| 16 | `whatsapp_conversations` + `ConversationService`: menu → serviço → profissional → dia → horário → confirma; paginação; timeout de 30 min; handoff de 24 h; "Meus agendamentos" e cancelar; consentimento por iniciar a conversa; respeita `whatsappBooking` desligado | sr | backend | Spec por transição; A-AC4 (vaga tomada entre a lista e o clique → mensagem + lista nova), AC5, AC8, AC9, AC11 |
| 17 | E2E do fluxo inteiro via webhook assinado | jr | backend | `test/whatsapp-booking.e2e-spec.ts`: a sequência de payloads termina com a consulta `source=whatsapp` no GET da Agenda (A-AC3) |

**Fase 6: UI (PR 6, só depois do contrato aprovado)**

| # | Tarefa | Size | Owner | Teste de aceite |
|---|---|---|---|---|
| 18 | `/design-brief`: matriz de estados de Serviços, Expediente, Cliente (consentimento), Agenda (serviço/selo/status) e Lembretes (conectar, templates pendentes, toggles, prévia, histórico, vazio, erro) | self | orchestrator | Contrato aprovado pelo Stakeholder (gate) |
| 19 | Página Serviços + item no menu | jr | frontend | Capturas por estado iguais ao contrato; CRUD funcionando contra a API |
| 20 | Editor de expediente no profissional + cliente (e-mail opcional, consentimento) | jr | frontend | Capturas por estado; salvar → GET devolve o salvo |
| 21 | Agenda: serviço preenche o fim; selo WhatsApp; 409 de conflito com a mensagem de hoje | jr | frontend | Capturas; criar com serviço de 90 min → fim = início + 90 |
| 22 | Página Lembretes (conectar, status, toggles, antecedência, prévia, histórico, aviso de custo) | sr | frontend | Capturas de todos os estados do contrato; L-AC6 |

**Fase 7: depois do pré-requisito externo**

| # | Tarefa | Size | Owner | Teste de aceite |
|---|---|---|---|---|
| 23 | Embedded Signup na página Lembretes (substitui a conexão manual para as clínicas) | sr | frontend + backend | Conectar um número real de teste por Embedded Signup → conexão ativa e templates criados |
| 24 | QA de ponta a ponta com o número de teste e `QA.md` por critério | — | qa | GO/NO-GO com evidência por critério de L e A |

### Critérios de aceite → tarefas
- **PRD A:**
  - AC1 → 3, 6
  - AC2 → 7
  - AC3 → 4, 7, 17
  - AC4 → 4, 16
  - AC5 → 1, 7
  - AC6 → 1
  - AC7 → 7, 16
  - AC8 → 16
  - AC9 → 7, 16
  - AC10 → 4
  - AC11 → 16
  - AC12 → 10
- **PRD L:**
  - AC1 → 12
  - AC2 → 14
  - AC3 → 12
  - AC4 → 1, 12
  - AC5 → 12
  - AC6 → 15, 22
  - AC7 → 8

## Risks / rollout
- **Migration de unicidade em `clients`/`professionals`:**
  - os nomes das constraints antigas vêm da `InitialSchema`, então é preciso ler e dropar pelo nome
    certo;
  - testar `up`/`down` numa cópia do banco de produção antes do deploy.
- **Exclusion constraint:** se produção já tiver sobreposição, a migration para.
  - É intencional: o deploy falha antes de subir e a lista vai para o log.
  - Rodar a query de checagem em produção **antes** do merge da Fase 1.
- **Fuso:** as colunas são `timestamp` sem tz, e o processo Node roda em UTC. Isso funciona enquanto
  o container estiver em UTC.
  - Fixar `TZ=UTC` no compose para isso não mudar por acidente.
- **Aprovação dos templates pela Meta:** pode demorar ou ser recusada. O sistema já trata isso com e-mail
  apenas e status visível. Texto dos templates sem nada promocional, para cair em *utility*.
- **Número BR sem o 9:** coberto por `normalizePhoneBR` + `waId` gravado. Ainda pode haver casos
  estranhos, que aparecem como cliente novo duplicado.
- **Webhook público:** a assinatura é obrigatória, o rate limit existente (`express-rate-limit`) se
  aplica, e a resposta é sempre 200 rápido para a Meta não reenviar em loop.
- **Branches:** uma por fase, a partir de `main` (`feat/whatsapp-1-dados`, …), com PR para a `main`
  protegida (check `test`).
  - Fases 1–5 vão para produção com tudo desligado por padrão (`whatsappBooking: false`, sem
    conexão), então não há mudança visível até a Fase 6.
  - As Fases 1–2 podem seguir enquanto o Vitor cuida do app Meta.

## Status: Fase 1 (tarefas 1–5) implementada na working tree de `feat/whatsapp-1-dados`
- Migrations `1766200000000`–`1766200000003` (unicidade por clínica + consentimento, expediente + serviços,
  `serviceId`/`source` + exclusion constraint, fuso/endereço/settings da clínica). Up/down/up testado.
- Os índices antigos eram só `UQ_clients_identifier` no banco de dev (o `unique` de email/phone só existia
  na entidade); a migration remove qualquer `UNIQUE` de coluna única nessas colunas, qualquer que seja o nome.
- `409 CLIENT_DUPLICATE|PROFESSIONAL_DUPLICATE {field}` e `409 APPOINTMENT_CONFLICT` (23P01) vêm do
  `DatabaseExceptionFilter`.
- Teste de integração com Postgres real: `npx jest --config ./test/jest-e2e.json test/data-foundation`.

## Status: Fase 2 (tarefas 6–7) implementada na working tree de `feat/whatsapp-2-operacoes`
- `api/src/booking/availability.ts` (pura, `Intl` apenas): `availableSlots`, `zonedToUtc`, `localDate`,
  `localDays`, `addDays`. O offset do fuso é calculado por data.
- `api/src/booking/booking.service.ts` + `booking.module.ts`: `listServices`, `listProfessionals`,
  `listDays`, `listSlots`, `findOrCreateClientByPhone`, `book` (revalida; `SlotTakenError` para
  conflito/23P01), `upcoming`, `cancel` (avisa a recepção por e-mail) e `notifyReception`.
  O módulo ainda não está importado no `AppModule`: a Fase 5 faz isso. Nada exposto por HTTP.
- `AppointmentsService.createAppointment` ganhou o 4º argumento interno `{ source }`;
  `AppointmentsModule` exporta o serviço. `EmailService.sendReceptionNotice` é novo.
- `api/src/whatsapp/phone.ts`: `normalizePhoneBR` (candidatos com/sem 55 e com/sem o 9).
- Testes: specs unitárias em `src/booking/` e `src/whatsapp/`; integração real
  `npx jest --config ./test/jest-e2e.json test/booking` (dois `book()` simultâneos: um vence).

## Status: Fase 3 (tarefas 8–11) implementada na working tree de `feat/whatsapp-3-core`
- Migration `1766200000004` (`whatsapp_connections`, com `templatesCheckedAt`). Up/down/up testado.
- `api/src/whatsapp/`: `token-crypto.ts`, `templates.ts` (nomes e ordem dos params, fonte única para a Fase 4),
  `whatsapp-api.client.ts`, `connection.service.ts` (+ `GET /whatsapp/connection`, que atualiza os templates
  no máximo a cada 10 min), `webhook.controller.ts` (`/api/whatsapp/webhook`, HMAC sobre o corpo bruto) e
  `whatsapp-inbound.ts` (`WhatsappInbound.registerMessageHandler` / `registerStatusHandler`: as Fases 4 e 5
  registram aqui; a lista começa vazia).
- Conexão manual: `POST|DELETE /backoffice/organizations/:id/whatsapp` (JwtAuthGuard + AdminGuard).
- `WhatsappModule` e `BookingModule` agora estão no `AppModule`.
- Teste do webhook: `npx jest --config ./test/jest-e2e.json test/whatsapp-webhook` (sem banco).
- Limite conhecido: reconectar uma clínica cujos templates já existem na WABA grava `ERROR` (nome duplicado)
  até o próximo `refreshTemplates`.

## Status: Fase 4 (tarefas 12–15) implementada na working tree de `feat/whatsapp-4-lembretes`
- Migration `1766200000005` (`reminder_log`, enums `reminder_log_channel_enum`/`reminder_log_status_enum`, `UNIQUE`
  da decisão 8, índice em `providerMessageId`). Up/down/up testado no banco de dev.
- `api/src/reminders/`: `reminder.service.ts` (`runOnce`: seleciona por clínica e `leadHours`, **reivindica com
  `INSERT ... ON CONFLICT DO NOTHING` antes de enviar**, retentativa atômica até 3, falha nunca sai do `runOnce`;
  também a `confirmacao` da tarefa 13), `reminder.job.ts` (`setInterval` de 60 s, guarda de reentrância, desligado em
  `NODE_ENV=test` ou `REMINDERS_DISABLED=true`), `reminder-reply.handler.ts` (statuses, Confirmar / Não poderei ir,
  SAIR), `reminders.controller.ts` + `reminders-admin.service.ts` (`GET|PATCH /reminders/settings`,
  `GET /reminders/preview`, `GET /reminders/history`).
- `WhatsappInbound`: `contextId` na mensagem normalizada e handler de mensagem que devolve `true` interrompe a
  cadeia. A Fase 5 deve registrar o handler da conversa **depois** do módulo de lembretes (ordem de import no
  `AppModule`), para SAIR e os botões não chegarem ao fluxo de agendamento.
- `formatWhen` virou `common/format-when.ts`; `toWaId()` em `whatsapp/phone.ts`;
  `WhatsappConnectionService.resolveByOrganizationId`; `EmailService.sendAppointmentReminder` (diferente dos outros
  envios, **lança** o erro, para o log registrar o motivo).
- Escolhas: o SAIR é registrado como linha `kind='optout'` (canal whatsapp, `respondido`) no próximo agendamento do
  cliente; sem agendamento só vai para o log da aplicação. Botão de lembrete antigo (consulta passada, cancelada ou
  remarcada desde o envio) recebe um texto educado e não muda nada. O refresh dos templates (no máx. a cada 10 min)
  é chamado dentro do `runOnce`, não no job.
- Limites conhecidos: uma linha presa em `enviando` (processo morto entre a reivindicação e o envio) não é
  reenviada; `createdAt`/`startDate` são `timestamp` sem fuso, então o `runOnce` assume o Node em UTC (`TZ=UTC`).
- Testes: `npx jest src/reminders src/whatsapp`; integração real
  `npx jest --config ./test/jest-e2e.json test/reminders`.

## Status: Fase 5 (tarefas 16–17) implementada na working tree de `feat/whatsapp-5-agendamento`
- `WhatsappInbound.registerMessageHandler(handler, priority = 100)`: menor prioridade roda primeiro, empate mantém a
  ordem de registro. Lembretes = 10 (`PRIORITY_REMINDER_REPLY`), conversa = 50 (`PRIORITY_CONVERSATION`); a ordem de
  import no `AppModule` deixou de importar.
- Migration `1766200000006` (`whatsapp_conversations`, `UNIQUE(organizationId, waId)`, `updatedAt`/`handoffUntil` em
  `timestamptz`). Up/down/up testado no banco de dev.
- `api/src/conversation/`: `conversation.store.ts` (transação por mensagem: `INSERT ... ON CONFLICT DO NOTHING` +
  `SELECT ... FOR UPDATE` da linha), `conversation.service.ts` (handler; toda regra de negócio vem do
  `BookingService`), `conversation.controller.ts` (`GET /whatsapp/conversations?handoff=true`,
  `POST /whatsapp/conversations/:waId/release`), `ConversationModule` no `AppModule`.
- Estados (`state.step`): `menu` > `service` > `professional` (pulado com 1 profissional) > `day` > `slot` > `name`
  (só se o número não é cliente) > `confirm`; ramos `appointments` > `appointment` (Meus agendamentos). Estado `null` =
  ocioso: a próxima mensagem mostra o menu (também após 30 min parada, ou ao fim das 24 h de handoff).
- Ids de resposta (o prefixo diz a qual passo pertencem; id de outro passo = antigo): `menu:book|mine|human`,
  `svc:<id>`, `pro:<id|any>`, `day:<YYYY-MM-DD>`, `more:days:<página>`, `slot:<iso>|<professionalId>`,
  `more:slots:<página>`, `confirm:yes|no`, `apt:<id>`, `ap:cancel|back`. Todo id é revalidado contra a lista que o
  `BookingService` devolve agora (nunca vira consulta direta), e `book` revalida o horário.
- Mensagem repetida (`lastMessageId`) é ignorada; durante o handoff o robô fica mudo mas devolve `true`.
- Escolhas: sem checagem extra de "conexão ativa" no handler, pois o webhook só resolve clínicas com conexão ativa;
  mais de 10 serviços (ou 9 profissionais) são cortados sem paginação; o horário escolhido é gravado com o
  profissional já resolvido (nunca `any`) no `book`.
- `test/jest-e2e.json` ganhou `setupFiles` (shim do `SlowBuffer`) e `moduleNameMapper` para `src/*` (o `AppModule`
  completo usa esse import absoluto).
- Testes: `npx jest src/conversation`; integração real (AppModule, webhook assinado, Postgres)
  `npx jest --config ./test/jest-e2e.json test/whatsapp-booking`.
- Gate de UI (2026-12-19), API: bot mudo com `whatsappBooking` desligado (handler devolve `false`; SAIR/botões de lembrete seguem pelo handler de lembrete); re-consentimento após SAIR limpa `whatsappOptOutAt` e grava auditoria nova; 409 `CLIENT_DUPLICATE` de criar/editar cliente traz `existing: {id, name}`; GET de clientes devolve `whatsappConsentByName` (join sem FK em `whatsappConsentByUserId`).
- Status: Fase 6 (UI, tarefas 19–22) implementada em `client/` conforme `contract/STATES.md`: páginas `/dashboard/services` e `/dashboard/lembretes` (+ `/historico`), editor de expediente no modal de profissional, consentimento/e-mail opcional/409 no cliente, serviço no agendamento + selo WhatsApp + linhas do painel. Specs Playwright (mock de API) por estado e capturas `@gallery` (`wa-<código>-*.png`) aguardam o gate visual do Stakeholder.
