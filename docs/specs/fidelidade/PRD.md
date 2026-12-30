# PRD — Agendador envia pontos de fidelidade ao Caixa

Squad Agendador (Iara) · 30/12/2026 · Contrato: `softv-admin/docs/specs/fidelidade/CONTRACT.md` §2 (v1).

## Problema
O cartão fidelidade mora no softV Caixa. Atendimentos concluídos no Agendador precisam virar pontos lá,
e desfazer um atendimento concluído precisa tirar os pontos. Sem isso a empresa lança tudo à mão.

## Usuário
Admin da empresa (configura) e o cliente final (ganha pontos sem fazer nada).

## Critérios de aceite
1. Em Integrações → softV Caixa há o toggle **"Enviar pontos de fidelidade"**, desligado por padrão,
   usando a mesma URL e chave já salvas para o Caixa.
2. Toggle ligado + atendimento passa para `realizado` → um evento `credit` é enfileirado e enviado a
   `POST {caixaBaseUrl}/integrations/inbound/loyalty-events`, assinado como a integração de OS.
3. Atendimento `realizado` volta para qualquer outro status → evento `reversal`.
4. `faltou` / `cancelado` sem ter passado por `realizado` → nada é enviado.
5. Corpo: `externalRef = agendador:appointment:<id>`, `customer.phone` em E.164 BR, `amountCents` quando
   o atendimento tem preço; sem telefone BR válido, nada é enviado (o Caixa responderia NO_CARD).
6. Entrega por outbox persistente: 5xx/rede/429 tentam de novo com backoff; outros 4xx (ex.: 403
   `MODULE_DISABLED`) ficam `failed` com o motivo, sem nova tentativa; 200 `credited|reversed|duplicate|ignored`
   conta como entregue e guarda o `status`/`reason` da resposta.
7. Nada disso bloqueia ou falha a mudança de status do atendimento.
8. Um mesmo atendimento gera no máximo um `credit` e um `reversal` (idempotência local + a do Caixa).

## Fora do escopo
Tela de histórico de eventos de fidelidade (fica no Caixa/softv-admin), resgate, ver saldo no Agendador.
