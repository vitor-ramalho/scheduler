# PRD — Lembretes automáticos por e-mail e WhatsApp
Status: approved (2026-12-18) · Stakeholder: Vitor · Date: 2026-12-18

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
- Out: campanhas/marketing; chatbot conversacional; SMS; mensagens em massa manuais. (Agendamento
  pelo WhatsApp é tratado em `../agendamento-whatsapp/PRD.md`, que reutiliza a mesma conexão.)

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
7. Segredos do app Meta da plataforma ficam em variáveis de ambiente do servidor; o token de cada
   clínica fica criptografado no banco. Nenhum dos dois vai para o front, para logs ou para o repo.

## Success signal
Taxa de faltas (KPI do PRD `agendamento-completo`) cai após 1 mês com lembretes ligados.

## Decisions (gate 2026-12-18)
1. Provedor: **WhatsApp Cloud API oficial da Meta**.
2. Número: **cada clínica conecta o próprio número** (conta WhatsApp Business da clínica, cadastro
   embutido da Meta na tela Lembretes). Tokens por clínica guardados criptografados no servidor.
3. Custo: **a plataforma não cobra** pelas mensagens. ⚠️ Atenção: a Meta cobra por mensagem de modelo
   (template) que a empresa inicia fora da janela de 24 h de atendimento — um lembrete normalmente é
   isso. Como cada clínica conecta a própria conta, essa cobrança cai na conta Meta **da clínica**,
   não na plataforma. A tela Lembretes precisa deixar isso claro ao conectar. Confirmar os preços
   atuais da Meta no plano técnico.
4. Consentimento (decisão delegada ao PO):
   - Checkbox "Aceita receber lembretes por WhatsApp" no cadastro/edição do cliente, desmarcado por
     padrão; a recepção marca quando o cliente concorda (verbalmente ou por escrito).
   - Guardar quando e por quem foi registrado (data/hora + usuário).
   - Toda mensagem termina com "Responda SAIR para não receber mais"; a resposta SAIR desliga o
     consentimento automaticamente e entra no histórico.
   - Clientes existentes começam **sem** consentimento (só e-mail) até alguém marcar.
