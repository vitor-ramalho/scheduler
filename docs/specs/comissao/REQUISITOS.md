# Requisitos — Agendador: link público, sinal Pix e comissão (Stakeholder, 2026-12-23)

Contexto: análise crítica de 23/12/2026 apontou três peças de paridade que faltam no softV Agendador para competir com
AppBarber/Trinks/Booksy: link público de agendamento, sinal Pix anti-falta e comissão por profissional. O bot de
WhatsApp vem depois (autorização Meta). Ordem: 1 → 2 → 3.

## 1. Link público de agendamento
Objetivo: o cliente final agenda sozinho por uma página pública, sem login. O negócio põe o link na bio do Instagram/Google.
- URL pública por empresa /agendar/{slug} (slug editável, único, validado). Mobile-first, rápida, identidade da empresa
  (logo, cor, nome, endereço, WhatsApp).
- Fluxo sem cadastro: serviço (nome, duração, preço — preço ocultável por serviço) → profissional (ou "qualquer um") →
  dia/horário só realmente livres (jornada, duração, bloqueios/folgas, antecedência mínima e janela máxima
  configuráveis) → nome + WhatsApp (máscara/validação BR), e-mail opcional → confirmar → agendamento `confirmado`
  (ou `aguardando_sinal` se o sinal estiver ativo).
- Anti-abuso: rate limit por IP/telefone, desafio leve se houver abuso, bloqueio de duplicado (mesmo telefone+horário).
- Confirmação e lembretes pelo fluxo existente. Link de cancelar/remarcar na mensagem, com prazo mínimo configurável.
- Painel: ligar/desligar o link, editar slug, escolher serviços/profissionais visíveis, antecedência mín/máx, buffer.
- SEO/compartilhamento: título, descrição e imagem Open Graph por empresa.
- Acessibilidade básica: contraste, fonte legível, botões grandes.
Aceite: agenda em < 1 min no celular sem conta; horário ocupado/bloqueado nunca aparece livre (concorrência: dois
clientes no mesmo horário, só um confirma); aparece na agenda do painel na hora, com origem "link público".

## 2. Sinal Pix anti-falta
Objetivo: reduzir falta cobrando sinal no agendamento, que abate no valor do atendimento.
- Config por empresa (sempre opcional; Agendador funciona completo sem ele) e opcionalmente por serviço e profissional.
  Empresa pode ligar só para cliente novo, só serviço caro ou só horário de pico.
- Tipo: valor fixo ou % do serviço. Chave Pix da empresa (dinheiro cai direto nela; softV não intermedia).
  Prazo para pagar (ex.: 15 min); sem pagamento, horário liberado. Política de cancelamento (até X h antes
  devolve/credita; depois retido), exibida antes de pagar.
- Fluxo: horário → tela do sinal com QR Pix + copia-e-cola da chave da empresa → paga → confirmação → confirmado + lembrete.
- Confirmação: (a) webhook de PSP se houver; (b) sem gateway: botão "já paguei" + confirmação manual com 1 toque no
  painel — não bloquear a v1 esperando integração bancária. Registrar valor, status (aguardando, pago, expirado,
  devolvido, retido), forma de confirmação e quem confirmou.
- No atendimento o sinal abate do total; painel mostra "sinal pago: R$ X / falta: R$ Y". Falta com sinal pago →
  `faltou` + sinal retido conforme política. Cancelamento no prazo → sinal para devolução/crédito, registrado.
- Mensagens WhatsApp: cobrança do sinal com prazo, confirmação, aviso de expiração/liberação.
- Relatório: sinais recebidos, retidos por falta e devolvidos no período.
Aceite: horário sem sinal no prazo volta a ficar livre sozinho; nunca cobrar duas vezes o mesmo agendamento; por
agendamento, quanto entrou de sinal e quanto falta no balcão; nenhum dado bancário do cliente armazenado.
Fora de escopo v1: split, taxa da softV, estorno automático via API bancária, cartão.

## 3. Comissão por profissional
Objetivo: dono saber quanto cada profissional gerou e quanto deve de comissão, sem planilha.
- Por profissional: % padrão e opcional % por serviço; ligado/desligado por profissional.
- Base configurável: valor do serviço (com ou sem desconto), só atendimentos concluídos (`atendido`). Sinal retido por
  falta: configurável se entra na comissão.
- Lançamento automático a cada atendimento concluído (profissional, serviço, valor, %, comissão, data) com snapshot do
  % — mudar a regra não altera o passado.
- Fechamento por período (semana/quinzena/mês): total por profissional, lista, exportação CSV/PDF simples.
- Marcar comissão paga (data e forma) com histórico. Ajuste manual com motivo (bônus/desconto) sem apagar o original.
- Visão do profissional (opcional v1.1). Permissões: só dono/admin configura % e marca pagamento.
Aceite: fechar o mês de um profissional < 1 min e bate com a soma dos concluídos; cancelado/falta não gera comissão
(salvo regra do sinal retido); alterar % hoje não muda fechamentos passados.

## Transversais
Multi-tenant (slug, chave Pix e regras nunca vazam); LGPD mínima (só nome+WhatsApp, consentimento para lembretes,
exclusão a pedido da empresa); auditoria (quem confirmou sinal, marcou comissão paga, cancelou — data/hora);
métricas de produto (agendamentos por origem painel/link/bot, taxa de falta com/sem sinal, tempo até pagar o sinal);
o bot de WhatsApp futuro entra como mais um canal de origem usando as mesmas regras — nenhuma regra duplicada por canal.
