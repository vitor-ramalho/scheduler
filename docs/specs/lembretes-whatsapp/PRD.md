# PRD — Lembretes automáticos por e-mail e WhatsApp
Status: draft · Stakeholder: Vitor · Date: 2026-12-18

## Problem / why
Faltas custam horário vago e dinheiro. Hoje o sistema só manda um e-mail de confirmação ao criar o
agendamento (`EmailService.sendAppointmentConfirmation`); não existe lembrete antes do horário, e
WhatsApp — o canal que o cliente brasileiro realmente lê — não é usado. A tela "Lembretes" era um
placeholder e foi escondida.

## Users & job-to-be-done
- **Cliente final:** ser lembrado do horário no canal que usa, e poder confirmar ou avisar que não vem.
- **Dono / recepção:** reduzir faltas sem ligar para cada cliente; ver o que foi enviado.

## Scope
- In:
  - Lembrete automático por **e-mail** e por **WhatsApp** X horas antes do agendamento (padrão 24 h;
    configurável por organização: ex. 24 h e/ou 2 h).
  - Mensagem de **confirmação na criação** também por WhatsApp (o e-mail já existe).
  - Cliente pode responder pelo WhatsApp com botões "Confirmar" / "Não poderei ir"; a resposta muda o
    status do agendamento (depende do PRD `agendamento-completo`).
  - Tela **Lembretes** volta ao menu: liga/desliga canais, antecedência, prévia da mensagem e um
    histórico (enviado / entregue / falhou / respondido) por agendamento.
  - Opt-in: telefone do cliente só recebe WhatsApp se houver consentimento registrado (LGPD); opção de
    parar de receber.
  - Envio feito por job agendado na API; falha de envio não derruba o agendamento e fica no histórico.
- Out: campanhas/marketing; chatbot conversacional; SMS; mensagens em massa manuais.

## Acceptance criteria
1. Given um agendamento a 24 h de distância e lembretes ligados, when o job roda, then o cliente recebe
   e-mail e WhatsApp uma única vez (sem duplicar se o job rodar de novo).
2. Given o cliente toca "Confirmar" no WhatsApp, then o agendamento vira `confirmado` e a Agenda mostra
   isso; "Não poderei ir" vira `cancelado` e libera o horário (e avisa a recepção).
3. Given o agendamento foi cancelado ou remarcado antes do envio, then o lembrete antigo não é enviado
   (e o remarcado gera novo lembrete).
4. Given um cliente sem consentimento de WhatsApp, then só recebe e-mail.
5. Given o provedor falha, then o histórico mostra "falhou" com o motivo, e há nova tentativa limitada.
6. Given a tela Lembretes, then o dono liga/desliga cada canal, escolhe a antecedência e vê a prévia
   com os dados reais (nome, data, profissional).
7. Credenciais do provedor ficam só em variáveis de ambiente do servidor, nunca no front nem no repo.

## Success signal
Taxa de faltas (KPI do PRD `agendamento-completo`) cai após 1 mês com lembretes ligados.

## Open questions (bloqueiam o plano técnico)
1. **Provedor de WhatsApp:** API oficial da Meta (WhatsApp Cloud API — exige conta Business
   verificada e modelos de mensagem aprovados; cobra por conversa) ou um intermediário (ex. Twilio)?
   Provedores não oficiais arriscam banimento do número — não recomendo.
2. **Número remetente:** um número da plataforma para todas as clínicas, ou cada clínica conecta o seu?
3. **Custo:** quem paga as mensagens — incluído no plano, ou cobrado da clínica?
4. **Consentimento:** como coletar o opt-in hoje — checkbox no cadastro do cliente pela recepção basta?
