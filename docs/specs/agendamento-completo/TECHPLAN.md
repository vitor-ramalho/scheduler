# Tech plan — Agendamento completo   (← PRD: ./PRD.md)
Status: draft 2026-12-19 · branch `feat/agendamento-completo` (from main `cf53011`)

## Approach
- **Entidade** `Appointment` ganha `status` (enum `agendado|confirmado|realizado|faltou|cancelado`,
  default `agendado`) e `notes` (text, null). Uma migration adiciona as colunas; as linhas existentes
  ficam com `agendado` (AC7).
- **"Admin da clínica" não existe hoje.** `users.role` é `user` (clínica) ou `admin` (plataforma,
  backoffice), e `POST /users` já permite mais de um usuário por organização. Nova coluna
  `users.orgRole` (`admin|staff`, default `staff`):
  - o cadastro (`auth.register`) cria o dono como `admin`;
  - a migration marca como `admin` o usuário mais antigo de cada organização.
  O `orgRole` vai no JWT e no `user` da resposta de login, para a UI esconder os botões.
  Rejeitado: reaproveitar `role='admin'`, porque isso daria acesso ao backoffice da plataforma.
- **Rotas** (mesmo `JwtAuthGuard` + `OrganizationEnabledGuard`; tudo filtrado por `organizationId`.
  Um id de outra organização dá 404, nunca 403, para não revelar que existe):
  - `PATCH /appointments/:id/details`: `startDate`, `endDate`, `professionalId`, `notes`. Qualquer
    usuário da clínica. Se mudar horário ou profissional, envia o e-mail de remarcação.
    Usar `/:id/details` evita colisão com o `POST/GET /:professionalId` que já existe.
  - `PATCH /appointments/:id/status`: `{ status }`. Só `orgRole=admin` (403 para os outros). Cancelar
    é `status=cancelado`, sem rota separada.
- **Conflito (409)** no create e no PATCH de detalhes: outro agendamento do mesmo profissional, com
  status diferente de `cancelado`, onde `start < outro.end && end > outro.start`, excluindo o próprio.
  O corpo traz `{ code: 'APPOINTMENT_CONFLICT', conflictStart }` para a UI montar a frase.
- **GETs** passam a devolver `status` e `notes`. A Agenda filtra os cancelados no front; o toggle
  "mostrar cancelados" é opcional no contrato.
- **Dashboard:**
  - `todayAppointments` e `totalAppointments` excluem `cancelado`;
  - novo `noShowsThisMonth`, que conta `faltou` no mês corrente.
- **E-mail:** `EmailService.sendAppointmentRescheduled`, no mesmo padrão de
  `sendAppointmentConfirmation`, fire-and-forget.
- **UI (após o gate do contrato):** clicar num evento abre um painel de detalhe com status em 1
  clique (admin), observações, Remarcar e Cancelar.
  - Remarcar reabre o modal "Novo agendamento" (T12) em modo edição.
  - Cancelar pede confirmação num AlertDialog.
  - Na grade, o status aparece com ícone + texto, não só cor.
  - Visão geral ganha o KPI "Faltas no mês".

## Impact map
- `api/src/appointments/*`: entidade, DTOs novos (`UpdateAppointmentDto`, `UpdateStatusDto`),
  serviço, controller e specs.
- `api/src/users/entities/user.entity.ts` (`orgRole`); `auth.service.ts` (register, payload, resposta);
  `jwt.strategy.ts`; `auth-response.interface.ts`.
- `api/src/dashboard/dashboard.service.ts` (+ spec); `api/src/notification/email.service.ts`.
- `api/src/migrations/<ts>-AppointmentStatusNotesAndOrgRole.ts`.
- `client/`: CalendarPage/Timeline/MonthGrid, EventActionsModal → painel de detalhe,
  CreateAppointmentModal (modo edição), `appointmentService`, `appointmentStore`, `userStore`
  (`orgRole`), overview KPIs, locales, e2e.
- Contrato: o UPDATE devolve o agendamento com `clientName`/`professionalName`, igual ao GET.

## Test strategy
- API (jest, `cd api && npm test`):
  - editar;
  - 409 em create e update (encosta ≠ colide: 10:00–10:30 e 10:30–11:00 não conflitam);
  - cancelado não bloqueia;
  - status 403 para staff;
  - 404 para outra organização;
  - dashboard sem cancelados e com faltas;
  - register cria admin.
- Migration: rodar `up` num Postgres com dados (container de dev), checar que as linhas existentes ficam
  `agendado` e o dono da organização fica `admin`; depois `down`.
- Client: Playwright com mocks:
  - remarcar move o evento;
  - 409 mostra a frase;
  - cancelar pede confirmação e some da grade;
  - status em 1 clique;
  - staff não vê os botões;
  - observações persistem;
  - capturas para a galeria.

## Task breakdown
| # | Task | Size | Owner | Acceptance test |
|---|---|---|---|---|
| B1 | Migration + entidade + `orgRole` + rotas details/status + conflito 409 + e-mail de remarcação + dashboard | sr | backend | jest verde (casos acima); migration up/down num Postgres de dev |
| D1 | Contrato de UI: painel de detalhe (admin / staff), remarcar (modal em edição + 409), cancelar (confirmação), status na grade (5 status), KPI de faltas, toggle de cancelados | sr | frontend (protótipo) | Stakeholder aprova as capturas (gate) |
| F1 | Build da UI conforme o contrato aprovado, sobre a API do B1 | sr | frontend | lint + build + Playwright `--retries=0` verde 2x; galeria |

Ordem: B1 e D1 em paralelo (diretórios diferentes) → gate D1 → F1.

## Risks / rollout
- Migration em produção: só adiciona colunas com default. Seguro e reversível.
- Fuso: as colunas são `timestamp` sem fuso. O conflito compara valores do mesmo tipo. Sem mudança.
- O deploy roda as migrations no boot (`main.ts`). Backup antes (`deploy.sh` já faz).

## Resume point
- 2026-12-19: plano escrito. B1 (backend) e D1 (contrato) disparados em paralelo.
- 2026-12-19 (2): B1 feito: jest 18 suites / 114 testes, tsc e build ok. A migration CONVERTE o `status` varchar que já existia no InitialSchema (SCHEDULED→agendado etc.); up/down/up testado no Postgres de dev. Orquestrador: upcoming e gráfico mensal também excluem cancelados. Aguarda gate D1 + D3.
- 2026-12-19 (3): F1 (client) feito: painel de detalhe (admin/staff, status 1 clique otimista, notas com autosave, Remarcar = modal em edição, Cancelar com confirmação, Reativar), toggle "Mostrar cancelados", status na grade/mês, KPI "Faltas no mês", tokens `--color-status-*`. Desvios: ver relatório F1 (sem % no KPI; limite de notas 2000 sem contador; ícones lucide).
