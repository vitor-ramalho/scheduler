# PRD — Agendamento completo: remarcar, cancelar, status e observações
Status: approved (2026-12-18) · Stakeholder: Vitor · Date: 2026-12-18

## Problem / why
Hoje um agendamento só pode ser criado: a API tem `POST` e `GET`, sem rota para editar, remarcar ou
cancelar, e a entidade só guarda início e fim. A recepção não consegue remarcar quando o cliente liga,
nem registrar se ele veio ou faltou. A meta do PRD de UI/UX ("remarcar em < 30 s") depende disto.

## Users & job-to-be-done
- **Recepção:** remarcar ou cancelar um horário em poucos cliques enquanto fala com o cliente.
- **Profissional / dono:** saber quem confirmou, quem veio e quem faltou; anotar algo sobre o atendimento.

## Scope
- In:
  - API: editar agendamento (data/hora, duração, profissional, observações), cancelar, mudar status.
    Tudo restrito à organização do usuário (mesma regra de `organizationId` das rotas atuais).
  - Entidade `Appointment`: `status` (`agendado` padrão · `confirmado` · `realizado` · `faltou` ·
    `cancelado`) e `notes` (texto opcional), com migration que preserva os dados atuais (todos viram
    `agendado`).
  - Conflito de horário: a API recusa criar/remarcar sobre outro agendamento ativo do mesmo
    profissional (o modal já mostra esse erro no contrato de UI).
  - UI: na Agenda, clicar num agendamento abre o detalhe com Remarcar, Cancelar, mudar status e
    observações; cancelados somem da grade (filtro "mostrar cancelados" opcional); cor/ícone por status.
  - Visão geral: KPIs passam a contar só agendamentos não cancelados; "faltas no mês" entra como KPI.
- Out: arrastar e soltar na grade (fase seguinte, se pedirem); recorrência; pagamentos; histórico de
  alterações (auditoria).

## Acceptance criteria
1. Given um agendamento, when a recepção muda data/hora e salva, then ele aparece no novo horário na
   Agenda e some do antigo, sem recarregar a página.
2. Given o novo horário colide com outro agendamento ativo do mesmo profissional, then a API responde
   409 e o modal mostra "<profissional> já tem um atendimento às HH:MM", sem salvar.
3. Given cancelar, then pede confirmação; confirmado, o status vira `cancelado`, o horário fica livre
   para novo agendamento e um toast confirma.
4. Given um agendamento, then dá para marcar `confirmado`, `realizado` ou `faltou` em 1 clique a partir
   do detalhe, e o status aparece na grade (cor ou ícone + texto, não só cor).
5. Given observações, then o texto salvo reaparece ao reabrir o agendamento.
6. Given uma organização A, when um usuário de A tenta editar/cancelar agendamento de B (id direto na
   API), then recebe 404/403 e nada muda.
7. Given os agendamentos existentes antes da migration, then todos continuam visíveis com status
   `agendado`.
8. Testes de API cobrem: editar, conflito 409, cancelar, isolamento entre organizações, migration.

## Success signal
Remarcar um agendamento leva < 30 s; a clínica passa a ver a taxa de faltas do mês.

## Decisions (gate 2026-12-18)
1. Remarcar **envia e-mail novo** ao cliente com o novo horário.
2. Cancelar e mudar status: **só admin da clínica**. Usuário comum vê o status mas não altera.
   → critério extra: Given um usuário sem papel admin, when tenta cancelar/mudar status, then a API
   responde 403 e a UI não mostra esses botões.
3. (2026-12-19) Contrato `./contract/` **aprovado** com: cancelar não envia e-mail; admin pode **Reativar**
   um cancelado (volta para `agendado`); barras curtas = ícone + nome (rótulo no tooltip/aria), ≥45 min
   mostram o texto; card de faltas só com o número; cores de status viram tokens.
   `orgRole`: dono = admin, demais = staff (decisão do TL, não contestada).
