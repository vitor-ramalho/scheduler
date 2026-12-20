# PRD — Agendamento de consultas pelo WhatsApp
Status: draft · Stakeholder: Vitor · Date: 2026-12-19

## Problem / why
Hoje só a recepção cria agendamentos, pela área logada. O cliente que quer marcar precisa ligar ou
mandar mensagem e esperar alguém responder e digitar na Agenda, e esses pedidos já chegam pelo
WhatsApp da clínica. A ideia é que o próprio número da clínica (o mesmo conectado em
`lembretes-whatsapp`) ofereça os horários livres e marque sozinho. Assim a recepção trabalha menos e o
cliente marca a qualquer hora.

Hoje o sistema **não sabe o que é um horário livre**. Não existe expediente por profissional nem
serviço com duração, só agendamentos com início e fim. Sem isso não dá para oferecer horários, então
este PRD inclui o catálogo de serviços e o expediente.

## Users & job-to-be-done
- **Cliente final:** mandar mensagem para a clínica, escolher serviço, profissional, dia e horário, e
  sair com a consulta marcada sem esperar alguém responder.
- **Dono / recepção:** cadastrar uma vez os serviços e o expediente de cada profissional, e ver na
  Agenda o que foi marcado pelo WhatsApp sem retrabalho.

## Scope
- In:
  - **Catálogo de serviços por clínica:** nome, duração (ex.: limpeza 30 min, canal 90 min) e
    ativo/inativo. Cada serviço indica quais profissionais o realizam. Tela própria na área logada.
  - **Expediente por profissional:** dias da semana e faixas de horário (ex.: seg–sex 08–12 e 14–18),
    cadastrados na tela do profissional.
  - **Horários livres** para um serviço + profissional + dia: inícios a cada 15 min em que a duração
    inteira do serviço cabe numa faixa do expediente e não colide com nenhum agendamento que ocupa o
    horário (todos, menos `cancelado`). Horários no passado não aparecem, e a antecedência mínima
    padrão é de 2 h.
  - **Conversa guiada no WhatsApp**, só com listas e botões, sem interpretar texto livre. O cliente
    manda qualquer mensagem e recebe o menu "Agendar consulta / Meus agendamentos / Falar com a
    recepção". Depois escolhe o **serviço**, o **profissional** (só quem faz aquele serviço, com a
    opção "Qualquer um"), o **dia** (próximos 14 dias com horário livre) e o **horário**, e confirma.
  - **Identificação pelo número:** se o telefone já é de um cliente da clínica, usa esse cadastro.
    Senão, pede só o nome e cria o cliente com e-mail em branco.
  - **Cliente único por clínica:** telefone e e-mail passam a ser únicos **dentro de cada clínica**, e
    o e-mail fica opcional. A mesma pessoa pode ser cliente de duas clínicas.
  - O agendamento é criado como `agendado`, guarda o **serviço**, aparece na Agenda marcado como
    **origem: WhatsApp**, e a confirmação vai na mesma conversa. Os lembretes do PRD
    `lembretes-whatsapp` passam a valer para ele.
  - A Agenda passa a mostrar o serviço e oferece escolher um ao criar um agendamento, preenchendo o
    fim pela duração. O serviço continua opcional na Agenda, então os agendamentos antigos seguem
    válidos.
  - **Meus agendamentos:** o cliente vê os próximos e pode cancelar, o que libera o horário.
  - **Falar com a recepção:** pausa o fluxo automático naquela conversa e avisa a recepção.
  - Começar a conversa pelo WhatsApp conta como consentimento para receber mensagens daquela clínica.
    "SAIR" funciona como no PRD de lembretes.
  - Liga/desliga do agendamento pelo WhatsApp por clínica, na tela de configuração do WhatsApp.
- Out:
  - IA ou entendimento de texto livre (fase futura, com PRD próprio)
  - preço, pagamento ou sinal
  - remarcar pelo WhatsApp (o cliente cancela e marca de novo)
  - fila de espera
  - página web pública de agendamento
  - caixa de entrada para a recepção conversar pelo sistema (ela responde pelo app do WhatsApp da
    clínica)
  - pausas, folgas e feriados por data (o expediente é só semanal; um bloqueio pontual é feito criando
    um agendamento na Agenda)

## Acceptance criteria
1. **Horários livres.** Given um profissional com expediente seg–sex 08–12 e o serviço "Limpeza" de
   30 min, when o cliente escolhe uma segunda, then vê inícios de 15 em 15 min entre 08:00 e 11:30.
   Não aparecem os que colidem com um agendamento ativo nem os que estão a menos de 2 h de agora.
   Para o serviço "Canal" de 90 min, o último início do mesmo período é 10:30.
2. **Escolha do profissional.** Given um serviço que só a Dra. Ana realiza, then só ela aparece na
   lista de profissionais. Given o cliente escolhe "Qualquer um", then vê a união dos horários livres
   de quem faz o serviço, e o agendamento cai num profissional livre naquele horário.
3. **Confirmação.** Given o cliente confirma um horário, then um agendamento `agendado` com o
   serviço, origem WhatsApp e fim = início + duração aparece na Agenda daquele profissional. Na mesma
   conversa, o cliente recebe a confirmação com serviço, data, hora, profissional e endereço da
   clínica.
4. **Disputa pelo mesmo horário.** Given dois clientes escolhem o mesmo horário quase ao mesmo tempo,
   then só um agendamento é criado. O outro recebe "esse horário acabou de ser ocupado" e a lista
   atualizada.
5. **Cliente novo ou existente.** Given um número que não é cliente da clínica, then o fluxo pede o
   nome, cria o cliente com aquele telefone e segue. Given um número já cadastrado naquela clínica,
   then não pede nada e usa o cadastro existente.
6. **Mesma pessoa em duas clínicas.** Given o mesmo telefone ou e-mail já cadastrado em outra
   clínica, then o cadastro nesta clínica funciona. Given um telefone repetido dentro da mesma
   clínica, then o cadastro é recusado, tanto pelo WhatsApp quanto pela tela de clientes.
7. **Cancelamento pelo cliente.** Given o cliente cancela uma consulta em "Meus agendamentos", then ela
   vira `cancelado`, o horário volta a aparecer como livre e a recepção é avisada.
8. **Falar com a recepção.** Given o cliente escolhe "Falar com a recepção", then o robô para de
   responder naquela conversa até a recepção liberar, ou por 24 h, e a recepção é avisada.
9. **O que não aparece no WhatsApp.**
   - Given um serviço inativo, sem profissional ou cujos profissionais não têm expediente, then ele
     não aparece.
   - Given a clínica sem nenhum serviço oferecível, then o menu não oferece "Agendar consulta".
   - Given o agendamento pelo WhatsApp desligado, then o robô não responde (sem menu). Só lembretes, respostas a eles e SAIR funcionam. (Gate de UI 2026-12-19, decisão 1.)
10. **Mesma regra nos dois lados.** Given a recepção cria um agendamento pela Agenda num horário livre,
    then esse horário deixa de ser oferecido no WhatsApp.
11. **Conversa parada.** Given uma conversa parada no meio do fluxo por 30 min, then a próxima mensagem
    do cliente recomeça do menu, sem marcar nada pela metade.
12. **Segurança.** Mensagens recebidas só são aceitas se vierem da Meta com assinatura válida. Um
    número de uma clínica nunca vê nem marca horários de outra clínica.

## Success signal
Uma parte relevante dos agendamentos novos chega com origem WhatsApp no primeiro mês, e as clínicas
que ligarem o recurso passam a criar menos agendamentos à mão pela recepção.

## Decisions (gate 2026-12-19)
1. **Fluxo: conversa guiada com botões/listas.** O **chatbot com IA** fica para uma fase futura, com
   PRD próprio. Para isso não exigir reescrita, a lógica de agendamento (listar serviços e horários
   livres, reservar, cancelar) fica separada da camada de conversa. Os botões de agora e a IA de
   depois chamam as mesmas operações.
2. **Marca direto** como `agendado`. O WhatsApp sempre consulta os horários livres do profissional
   naquele momento e só deixa o cliente escolher entre eles. Nunca aceita um horário fora dessa lista.
3. **Disponibilidade: catálogo de serviços** com duração própria, mais o expediente semanal de cada
   profissional.
4. **Cadastro:** telefone e e-mail do cliente passam a ser únicos por clínica, e o e-mail fica
   opcional.

## Defaults assumidos (mudar no gate se não servir)
- Os inícios ficam numa grade de 15 min, com 2 h de antecedência mínima e janela de 14 dias.
- O serviço é opcional nos agendamentos feitos pela Agenda.
- "Qualquer um" aparece quando o serviço tem mais de um profissional.
