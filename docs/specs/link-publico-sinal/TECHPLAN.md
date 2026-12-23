# Tech plan — Link público + sinal Pix   (← PRD: ./PRD.md)
Status: draft 2026-12-23 · branch `feat/link-publico-sinal` (de `origin/main` 858783d) · worktree
`scheduler-agendar` · DB local `scheduler_agendar` · portas locais: API :4010, client :4011.

## Approach

### Arquitetura em uma frase
Um controller público novo, sem JWT, vive em `api/src/booking/` e chama o **mesmo** `BookingService` que o bot
de WhatsApp já usa. Um serviço novo, `DepositService`, cuida do sinal. Toda regra de horário continua em
`availability.ts` (pura) e `BookingService` (I/O). A concorrência continua garantida pela exclusion constraint
`EX_appointments_professional_period`, que já existe.

```
/agendar/{slug} (Next, SSR metadata + client steps)
        │ axios (sem token)
        ▼
PublicBookingController  ── rate limit (IP / telefone) · honeypot
  GET  /api/public/booking/:slug                 perfil + serviços/profissionais visíveis
  GET  /api/public/booking/:slug/days|slots      → BookingService.listDays/listSlots (o mesmo motor)
  POST /api/public/booking/:slug/bookings        → BookingService.book(source='link_publico') + DepositService.open
  GET  /api/public/booking/r/:token              reserva + BR Code
  POST /api/public/booking/r/:token/paid|cancel|reschedule
        │
        ▼
BookingService ──► availability.ts (+ buffer) ──► AppointmentsService.createAppointment (constraint 23P01 → SlotTaken)
DepositService ──► pix-brcode.ts / pix-key.ts (portados) · deposit-rules.ts (pura) · AuditService
DepositExpiryJob (setInterval 60 s, mesmo padrão do ReminderJob) + expireDue() preguiçoso antes de slots/book
```

### Decisões técnicas
1. **Origem = a coluna `appointments.source`, que já existe** (enum `agenda|whatsapp`), com o valor novo
   `link_publico`. Na UI, `agenda` aparece como "Painel". (assumido)
   - Não crio uma coluna `origin` nem renomeio o enum. Isso evita migrar `reminder.service`, `conversation` e o
     client por um nome.
   - Se o Stakeholder quiser o valor literal `painel` no banco, é um `ALTER TYPE … RENAME VALUE` + grep, pequeno.
2. **Status `aguardando_sinal`** entra no `appointments_status_enum`. A exclusion constraint já filtra só
   `status <> 'cancelado'`, então o horário fica preso sem mudar a constraint.
   - Os lembretes (`ACTIVE_STATUSES = agendado, confirmado`) ignoram esse status sozinhos.
   - Com sinal, o link cria `aguardando_sinal`; sem sinal, cria `confirmado` (REQUISITOS item 1). (assumido)
3. **Parâmetros de reserva self-service** ficam em `organizations.settings.booking`:
   - `{ publicEnabled, minNoticeMin=120, maxDays=14, bufferMin=0, cancelMinNoticeH=2, color, logoUrl, description }`.
   - Os padrões são os mesmos valores que o bot usa hoje, então o bot não muda de comportamento.
   - `BookingService.context()` passa a ler esses valores e repassa `leadMin` e `bufferMin` para
     `availableSlots`; `listDays` usa `maxDays`.
   - Um lugar só, que vale para o link e para o bot (AC35).
4. **Buffer:** `availableSlots` ganha `bufferMin`. Um candidato colide com um ocupado quando
   `t < b.end + buffer && t + dur + buffer > b.start`.
   - O banco garante só a sobreposição real. O buffer é verificado na revalidação do `book()`.
   - Duas reservas simultâneas "encostadas no buffer" podem passar as duas. Aceito e anotado com `shortcut:`.
5. **Visibilidade:**
   - `services.onlineVisible bool default true` e `services.hidePrice bool default false`;
   - `professionals.onlineVisible bool default true`;
   - `listServices`/`loadService` do `BookingService` filtram por `onlineVisible`, e isso vale para o link e
     para o bot.
6. **Token da reserva:**
   - `appointments.publicToken varchar(43) UNIQUE NULL`, com `randomBytes(32).toString('base64url')` (256 bits).
   - É `@Exclude()` na entidade e nunca volta pelas rotas do painel.
   - Guardado em claro porque os lembretes depois precisam montar o link de novo.
   - Rejeitado: o hash (impede reenviar o link) e o HMAC derivado (uma env nova e links irrevogáveis).
   - Risco anotado: um vazamento do banco expõe só o poder de cancelar/remarcar.
7. **Duplicado (AC9):** índice parcial
   `UNIQUE ("clientId","startDate") WHERE status <> 'cancelado' AND source = 'link_publico'`. Ele não afeta a
   Agenda nem o bot.
8. **Cliente pelo telefone:**
   - `BookingService.findOrCreateClientByPhone` é generalizado: `waId` é derivado com `toWaId`/`normalizePhoneBR`
     e o chamador passa a origem do consentimento.
   - O enum `clients_whatsappconsentsource_enum` ganha `link_publico`.
   - Um cliente que já existe **não** tem o nome sobrescrito, e a resposta pública nunca devolve dados do
     cadastro: só o que foi digitado.
   - Sem consentimento: o cliente é criado ou reaproveitado sem gravar `whatsappConsentAt`.
9. **Rate limit:**
   - `common/rate-limit.ts` é portado de `stock-control` (contador em memória por chave, 15 linhas).
     `express-rate-limit` está no `package.json` mas não é usado, e não chaveia pelo telefone que vem no corpo.
   - `main.ts` ganha `app.set('trust proxy', 1)` (um hop: Caddy). Sem isso, `req.ip` seria o IP do Caddy.
   - `shortcut:` por processo; com mais de uma réplica, trocar por um store compartilhado.
   - Ponto do captcha: comentário `// captcha: plug here` no POST de reserva.
10. **Sinal:** tabela `appointment_deposits`:
    - colunas: `id`, `organizationId`, `appointmentId UNIQUE`, `amountCents int`, `status enum`, `deadlineAt`,
      `brCode text`;
    - políticas gravadas no momento da reserva: `refundMinNoticeH`, `policyText`;
    - rastros: `customerReportedAt`, `confirmedAt`, `confirmedByUserId`, `confirmMethod 'manual'`,
      `resolvedAt`, `resolvedByUserId`, `resolutionReason`;
    - timestamps.
    - O BR Code é gravado na criação: trocar a chave depois não muda o QR de uma reserva aberta.
    - Config da empresa em `organizations.settings.deposit`:
      `{ enabled, kind: 'fixed'|'percent', value, deadlineMin=15, onlyNewClients, refundMinNoticeH=24, policyText }`.
    - Chave Pix em colunas próprias de `organizations`: `pixKeyType`, `pixKey`, `pixMerchantName`, `pixCity`.
      Nada disso aparece na resposta pública, a não ser dentro do BR Code.
    - Overrides:
      - `services.deposit jsonb NULL` (`{enabled, kind, value}`);
      - `professionals.depositMode enum('inherit','off') default 'inherit'`.
    - Regra em `deposit-rules.ts` (pura, AC18).
11. **Idempotência:**
    - abrir o sinal = INSERT com `UNIQUE(appointmentId)`;
    - confirmar = `UPDATE … SET status='pago' … WHERE id=$1 AND status='aguardando' RETURNING`, que com 0 linhas
      vira no-op idempotente;
    - "já paguei" = `UPDATE … WHERE customerReportedAt IS NULL`.
    - Tudo em transação com a mudança de status do agendamento.
12. **Expiração:**
    - `expireDue(now, organizationId?)` faz um UPDATE em CTE: sinais com `aguardando`, `deadlineAt < now` e
      `customerReportedAt IS NULL` → `expirado`, e o agendamento → `cancelado`, com auditoria `system`.
    - Roda no job de 60 s (`DepositExpiryJob`, mesmo padrão e flag de teste do `ReminderJob`) **e** no início de
      `listSlots`, `listDays` e `book` daquela empresa.
    - **"Já paguei" pausa a expiração** até o painel confirmar ou liberar. (assumido, ver as perguntas)
13. **Faltou e cancelado com sinal:** um hook no `AppointmentsService.updateStatus` chama
    `DepositService.onAppointmentStatus`, que aplica as regras dos AC26 e AC27. O cancelamento pelo token usa o
    mesmo caminho.
14. **Auditoria:** tabela `audit_log` (`organizationId`, `actorType user|customer|system`, `actorUserId NULL`,
    `action`, `entityType`, `entityId`, `data jsonb`, `createdAt`).
    - `AuditService.record()` com uma única função.
    - O cancelamento pelo painel (`PATCH /appointments/:id/status`) passa o `userId` do JWT.
15. **Mensagens:**
    - **E-mail:** `EmailService` ganha `sendPublicBookingConfirmation`, `sendDepositRequest`,
      `sendDepositConfirmed` e `sendDepositExpired`, que reaproveitam o layout e o `formatWhen` existentes.
      O aviso à recepção usa o `notifyReception` que já existe.
    - **Templates WhatsApp novos** em `TEMPLATE_DEFS`:
      - `agendamento_link`, com o link da reserva no corpo;
      - `sinal_cobranca`;
      - `sinal_confirmado`;
      - `sinal_expirado`.
    - Envio só se `isTemplateApproved`, mesmo padrão do `ReminderService`.
    - `ReminderService.runOrganization` passa a cobrir `source IN ('agenda','link_publico')`. Para
      `link_publico` usa o template `agendamento_link`, porque `confirmacao_agendamento` não tem o link.
    - As conexões que já existem não têm os templates novos: `refreshTemplates` passa a criar os que faltam.
      Isso é verificado na task D4.
    - URL base do link: env nova `PUBLIC_APP_URL`, padrão `https://agendador.softv.cloud`.
16. **Slug:** `organizations.slug` já é `UNIQUE`.
    - Validação em `common/slug.ts` (regex + `RESERVED_SLUGS`).
    - Unique violation vira 409.
    - O cadastro (`auth.register`) passa a gerar slugs válidos: normaliza acentos, sufixo `-2`… em caso de
      colisão.
    - A migration **não** mexe nos slugs atuais. Um slug inválido só impede ligar o link até o admin editar; o
      painel mostra isso.
17. **Logo:** `settings.booking.logoUrl`, que só aceita `https://`. O `og:image` usa essa URL. Sem upload na v1.
18. **Cor:** `settings.booking.color` em `#RRGGBB`. O client escolhe texto preto ou branco pela luminância
    WCAG (função pura com teste) para manter ≥ 4.5:1.
19. **Client:**
    - `app/agendar/[slug]/page.tsx` é um server component com `generateMetadata`, que faz um `fetch` ao perfil
      com `revalidate: 60` e cai no título padrão se der erro.
    - Os passos ficam num client component que usa um `publicBookingService.ts` com axios **sem** o interceptor
      de auth.
    - A página `app/agendar/[slug]/r/[token]/page.tsx` tem `robots: noindex`.
    - O QR é desenhado **sem dependência nova**: um encoder QR mínimo (byte mode, ECC M, versões 1–10, cerca de
      250 linhas portadas da referência pública de Nayuki) em `client/src/lib/qr.ts`, com teste.
      - O BR Code estático tem cerca de 150 a 200 bytes, o que cabe na versão 10-M.
      - Alternativa: a dependência `qrcode` (MIT, sem deps). Ver a pergunta 3.

### Rejeitado
- Um segundo cálculo de horário no controller público. A decisão 2 proíbe.
- Lock pessimista ou `SELECT FOR UPDATE`. A exclusion constraint já é atômica e testada (`booking.e2e-spec.ts`).
- `@nestjs/schedule`, BullMQ, PSP ou webhook bancário (decisão 8).
- Uma tabela de "bloqueios/folgas": o bloqueio pontual continua sendo um agendamento, como na PRD do WhatsApp.

## Impact map

**Banco** (uma migration por bloco, todas `up`/`down`, rodadas no `scheduler_agendar`):

| Migration | Conteúdo | ACs |
|---|---|---|
| `…PublicBooking` | enum `source` + `link_publico`; enum `status` + `aguardando_sinal`; `appointments.publicToken` UNIQUE; índice parcial de duplicado; `services.onlineVisible`, `services.hidePrice`; `professionals.onlineVisible`; enum de consentimento + `link_publico` | 3, 4, 7, 9, 12 |
| `…Deposits` | `appointment_deposits` + enum de status; `organizations.pixKeyType/pixKey/pixMerchantName/pixCity`; `services.deposit jsonb`; `professionals.depositMode` | 18–30 |
| `…AuditLog` | `audit_log` + índice `(organizationId, createdAt)` | 33 |

As configs novas vivem em `settings` (jsonb), que já existe. Sem coluna nova, e os padrões são aplicados em
código com um merge raso, de modo que as linhas antigas sem a chave funcionam.

Observação: adicionar um valor a um enum (`ALTER TYPE … ADD VALUE`) não roda dentro de transação em PG < 12. O
container é PG ≥ 12, conferir na task. O `down` de um enum com valor novo recria o tipo: converte
`link_publico`→`agenda` e `aguardando_sinal`→`cancelado`.

**API:**
- `api/src/booking/`:
  - `availability.ts` (+ `bufferMin`);
  - `booking.service.ts` (settings, visibilidade, `expireDue` preguiçoso, `source` parametrizado,
    `findOrCreateClientByPhone` generalizado);
  - novos: `public-booking.controller.ts`, `public-booking.service.ts` (perfil, reserva, token, cancelar,
    remarcar), `deposit.service.ts`, `deposit-rules.ts`, `pix-brcode.ts`, `pix-key.ts`, `cnpj.ts`,
    `deposit-expiry.job.ts`, `booking-settings.controller.ts` (GET/PATCH das configs, relatório, métricas),
    DTOs.
- `api/src/common/`: `rate-limit.ts`, `slug.ts`, `audit/audit.service.ts` + `audit-log.entity.ts`.
- `api/src/appointments/`:
  - entidade (`publicToken`, `deposit` one-to-one);
  - `updateStatus` com ator + hook do sinal;
  - os GETs devolvem `deposit` (`amountCents`, `status`, `customerReportedAt`);
  - rotas `POST /appointments/:id/deposit/confirm` e `/deposit/resolve` (só admin).
- `api/src/clients/`: `POST /clients/:id/anonymize` (só admin) + spec.
- `api/src/services/` e `api/src/professional/`: DTOs com os campos novos.
- `api/src/organizations/`: o slug é editado pela aba de configuração (`booking-settings`), não pelo controller
  de admin da plataforma.
- `api/src/notification/email.service.ts`: os 4 e-mails novos.
- `api/src/whatsapp/templates.ts` + `connection.service.ts`: os templates novos e a criação dos que faltam.
- `api/src/reminders/reminder.service.ts`: confirmação para `link_publico` com o template novo.
- `api/src/auth/auth.service.ts`: o slug do cadastro passa a ser válido e único.
- `api/src/main.ts`: `trust proxy`. `api/.env.example`: `PUBLIC_APP_URL`.

**Client:**
- `src/app/agendar/[slug]/page.tsx` + `components/BookingFlow.tsx` (passos) + `r/[token]/page.tsx`
  (reserva/sinal);
- `src/components/booking/` com o passo a passo, as máscaras e o bloco do Pix;
- `src/lib/qr.ts`, `src/lib/contrast.ts`, `src/lib/phone-br.ts`;
- `src/services/publicBookingService.ts`, `bookingSettingsService.ts`;
- `src/app/dashboard/agendamento-online/page.tsx`: config do link + sinal + Pix + relatório + métricas,
  com item no menu;
- Agenda (`CalendarPage`, `Timeline`, detalhe): selo "Link público", status `aguardando_sinal`, bloco do sinal
  com Confirmar/Resolver;
- serviços e profissionais: toggles de visibilidade, preço oculto e override do sinal;
- clientes: "Excluir dados (LGPD)";
- `locales/pt-BR.json` e `en-US.json`;
- `e2e/no-hardcoded-text.spec.ts`: `src/app/agendar` e `src/components/booking` entram nas ROOTS e na
  checagem de paleta.

**Docs:** este TECHPLAN (ponto de retomada), `STATUS.md` no fim e `docs/deploy/VPS.md` (`PUBLIC_APP_URL` e
`trust proxy`).

**Seed:** `api/scripts/seed-demo.ts` (`npm run seed:demo`), idempotente. Cria:
- "Barbearia Exemplo", com 3 profissionais com expediente, 5 serviços, alguns agendamentos e o link ligado;
- uma segunda empresa com sinal ligado e chave Pix EVP de teste;
- um usuário admin e um staff.

As senhas ficam no próprio arquivo de seed.

## Test strategy
- **Unit (jest):**
  - `availability.spec.ts`: buffer e janela máxima;
  - `deposit-rules.spec.ts`: matriz do AC18;
  - `pix-brcode.spec.ts` e `pix-key.spec.ts`: portados com os vetores;
  - `slug.spec.ts`, `rate-limit.spec.ts`;
  - `deposit.service.spec.ts`: idempotência, expiração com relógio injetado, faltou → retido, cancelamento
    dentro e fora da política;
  - `public-booking.service.spec.ts`: honeypot, duplicado, `TOO_LATE`, resposta sem PII.
- **E2E da API** (Postgres real, mesmo padrão de `whatsapp-booking.e2e-spec.ts`: `AppModule` + supertest, org
  própria e limpeza), em `test/public-booking.e2e-spec.ts`:
  - perfil 404 nos três casos;
  - fluxo completo sem sinal até aparecer em `GET /appointments` com `source=link_publico`;
  - **concorrência**: `Promise.all` de 2 POSTs → um 201 e um 409;
  - duplicado 409;
  - 429;
  - isolamento A×B;
  - fluxo com sinal: `aguardando_sinal` → "já paguei" → confirmar (2×, um registro) → `confirmado`;
  - expiração libera o horário;
  - remarcar e cancelar pelo token;
  - relatório e métricas batem com as linhas;
  - anonimizar.
- **Regressão:** `npm test` e `npm run test:e2e` inteiros (bot e lembretes verdes, AC35).
- **Client:**
  - `npm run lint`, `npm run build`;
  - Playwright com mocks (`e2e/public-booking.spec.ts`): passos, validação de telefone, 409 com a lista
    atualizada, 429, tela do sinal com o QR, 375 px sem rolagem horizontal, a11y (axe, como no `a11y.spec.ts`
    atual), no-hardcoded-text;
  - um teste `@live` contra a API :4010 com o seed confere o `og:title` no HTML do SSR;
  - galeria de capturas por estado.

## Task breakdown
| # | Task | Size | Owner | Acceptance test |
|---|---|---|---|---|
| B1 | Migrations `PublicBooking` + `Deposits` + `AuditLog`; entidades; `AuditService` | sr | backend | migrations up/down/up no `scheduler_agendar`; jest verde |
| B2 | Portar `pix-brcode`, `pix-key`, `cnpj` + specs; `slug.ts`; `rate-limit.ts`; `deposit-rules.ts` | jr | backend | specs portadas + novas verdes (vetor BCB, matriz AC18, slug reservado) |
| B3 | Motor: `bufferMin`, settings de reserva no `BookingService`, `onlineVisible`, `source` parametrizado, cliente por telefone generalizado | sr | backend | `availability.spec` (buffer), `booking.service.spec` e e2e do bot verdes |
| B4 | `PublicBookingController/Service`: perfil, dias, horários, reserva (honeypot, rate limit, duplicado, consentimento), token (ver/cancelar/remarcar, `TOO_LATE`) | sr | backend | e2e: fluxo sem sinal, concorrência 1×201/1×409, duplicado, 429, isolamento, sem PII |
| B5 | `DepositService`: abrir, BR Code, já paguei, confirmar idempotente, `expireDue` + job + preguiçoso, faltou/cancelar, resolver; rotas do painel; hook em `updateStatus` com auditoria | sr | backend | spec com relógio + e2e do fluxo com sinal e expiração liberando o horário |
| B6 | `booking-settings`: GET/PATCH (slug 400/409, Pix 400, staff 403), relatório, métricas; `clients/:id/anonymize`; slug no cadastro | jr | backend | specs + e2e do relatório/métricas batendo com as linhas |
| B7 | Mensagens: 4 e-mails, 4 templates, `refreshTemplates` cria os que faltam, `ReminderService` com `link_publico`, `PUBLIC_APP_URL`, `trust proxy` | jr | backend | specs: e-mail com o link e o fuso certo; template enviado só se aprovado; lembrete ignora `aguardando_sinal` |
| D1 | Contrato de UI (STATES.md + protótipo HTML): página pública (passos, vazio, erro, 409, 429, sucesso), reserva (sem sinal, aguardando, informado, pago, expirado, cancelado, tarde demais), painel Agendamento online, bloco do sinal na Agenda | sr | frontend | gate do Stakeholder (ver pergunta 1) |
| F1 | Página pública + reserva/sinal (`qr.ts`, `contrast.ts`, `phone-br.ts`, OG) | sr | frontend | lint + build + Playwright mocks 2× `--retries=0`; `@live` OG |
| F2 | Painel: Agendamento online, Agenda (selo, status, sinal), toggles em serviços/profissionais, LGPD em clientes | sr | frontend | Playwright: confirmar sinal 1 clique, staff sem botões, salvar config, 403 staff |
| S1 | Seed demo + revisão completa do diff (multi-tenant, entropia, rate limit, PII) + UMA passada de correção + bateria completa + `STATUS.md` | self | orchestrator | todos os testes executados e contados no `STATUS.md` |

Ordem: B1 → B2 ∥ B3 → B4 → B5 → B6 ∥ B7 → (D1 já pode rodar em paralelo desde B1) → F1 → F2 → S1.

## Risks / rollout
- **`ADD VALUE` em enum + `down`:** o `down` converte os valores novos antes de recriar o tipo. Testado
  up/down/up.
- **Buffer não é garantido pelo banco** (decisão 4): duas reservas simultâneas a menos que o buffer uma da outra
  podem passar. Raro, e não causa sobreposição real.
- **Rate limit em memória:** reinicia no deploy e não é compartilhado entre réplicas (hoje há uma).
  `shortcut:` anotado.
- **"Já paguei" sem PSP:** um cliente mal-intencionado pode segurar um horário tocando "já paguei" sem pagar. A
  mitigação v1 é o painel listar os "informados" e o admin liberar. Ver a pergunta 2.
- **Templates WhatsApp novos** dependem da aprovação da Meta. Até lá, só e-mail, e a tela de sucesso sempre
  mostra o link da reserva, então nenhum cliente fica sem acesso.
- **SSR do `generateMetadata`** chama a API pela `NEXT_PUBLIC_API_URL` (domínio público) de dentro do container
  do client. Deve funcionar via Caddy; com falha, cai no título padrão.
- **Slugs antigos inválidos** (ex.: com acento, vindos do cadastro antigo) não quebram nada: só pedem edição
  antes de ligar o link.
- Nada é deployado nem pushado por este time. O merge é decisão do Orquestrador.

## Resume point
- 2026-12-23: PRD + TECHPLAN escritos (fase A). Aguardando a aprovação do Stakeholder antes da fase B.
- 2026-12-23: fase B aprovada e implementada (backend + frontend + seed). Ver STATUS.md para o que foi verificado, como rodar e as lacunas sinalizadas.
