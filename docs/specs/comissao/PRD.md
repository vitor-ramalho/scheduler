# PRD — Comissão por profissional
Status: draft · Stakeholder: Vitor · Date: 2026-12-23 · Fonte: [REQUISITOS.md](./REQUISITOS.md) §3 + Transversais

## Problem / why
O dono de barbearia/salão calcula comissão em planilha: soma na mão os atendimentos de cada profissional,
aplica o % combinado e anota o que já pagou. Erra, demora e não tem histórico. AppBarber/Trinks/Booksy
fazem isso nativamente; é item de paridade para vender o Agendador. O sistema já sabe quem atendeu, qual
serviço e quando o atendimento foi marcado `realizado` — falta transformar isso em lançamento de comissão,
fechamento por período e registro de pagamento.

## Users & job-to-be-done
- **Dono / admin da organização (`orgRole=admin`):** configurar o % de cada profissional; no fim da semana,
  quinzena ou mês, ver quanto cada um gerou e deve receber, conferir a lista, exportar/imprimir, pagar e
  registrar o pagamento; lançar bônus/desconto com motivo.
- **Staff (`orgRole=staff`):** não vê nem altera comissão na v1.
- **Profissional:** visão própria fica para a v1.1 (fora).

## Fatos do código que moldam o escopo
- Status "concluído" no repositório é `realizado` (`agendado|confirmado|realizado|faltou|cancelado`).
- **O agendamento não guarda preço nem desconto.** O preço está em `services.price` (reais, opcional, mutável).
  Logo: **base = preço do serviço no momento em que o atendimento vira `realizado`**, congelado no lançamento.
  **Não há configuração "com/sem desconto"** — não existe desconto no modelo e não criaremos um (decisão 4).
- Status só muda por `PATCH /appointments/:id/status` (admin) e pelo cancelamento do cliente via WhatsApp
  (`BookingService`), ambos passando por `AppointmentsService.updateStatus`.
- O sinal Pix (item 2) não existe nesta branch.

## Scope
- In:
  - Regras: por profissional `ativo` + `% padrão`; `% por (profissional, serviço)` que sobrepõe o padrão.
    % de 0 a 100 com até 2 casas.
  - Lançamento automático e idempotente quando o agendamento vira `realizado`; estorno (lançamento negativo)
    quando sai de `realizado`; troca de profissional num agendamento `realizado` estorna e relança.
  - Snapshot: profissional, serviço (id + nome), base, % aplicado, valor da comissão, data do atendimento.
    Dinheiro em centavos inteiros; arredondamento half-up na comissão.
  - Ajuste manual (bônus/desconto) com motivo obrigatório, como lançamento separado.
  - Fechamento por período (semana / quinzena / mês / intervalo livre): total por profissional, lista de
    lançamentos, exportação CSV, página para impressão (`window.print`, sem biblioteca de PDF).
  - Marcar como pago (data + forma de pagamento) cria um fechamento pago que trava os lançamentos; histórico
    de fechamentos.
  - Configuração da organização "sinal retido entra na comissão" (padrão desligado) + gancho documentado para
    a branch do sinal chamar.
  - Auditoria: quem/quando ajustou, quem/quando marcou pago, quem/quando gerou cada estorno (quando houver usuário).
  - Isolamento multi-tenant em toda consulta e escrita.
- Out: visão do profissional (v1.1); desconto em agendamento; desfazer um fechamento pago; pagamento
  automático/integração bancária; comissão sobre produtos; PDF gerado no servidor; auditoria de "quem cancelou
  o agendamento" (é do módulo de agendamentos — ver Open questions); sinal Pix em si (outra branch).

## Acceptance criteria
Regras
1. Given um admin, when salva para o profissional P `ativo=true` e `% padrão=40`, then `GET` das regras devolve
   esses valores; % fora de 0–100 ou com mais de 2 casas é recusado (400).
2. Given P com padrão 40% e override 50% para o serviço S, when um atendimento de P com S vira `realizado`,
   then o lançamento usa 50%; com outro serviço usa 40%.
3. Given um usuário `staff`, when chama qualquer rota de comissão (ler, configurar, ajustar, fechar, pagar),
   then recebe 403.
4. Given P ou S de outra organização, when o admin tenta criar regra/override/ajuste/fechamento com esse id,
   then recebe 404 e nada é gravado.

Lançamento automático
5. Given P ativo e serviço com preço R$ 45,00, when o agendamento vira `realizado`, then existe exatamente um
   lançamento `servico` com base 4500, % e comissão snapshot, data = início do atendimento.
6. Given o mesmo agendamento, when é marcado `realizado` de novo (ou duas requisições concorrentes), then
   continua havendo um único lançamento ativo para ele.
7. Given um lançamento ativo, when o agendamento sai de `realizado` (cancelado, faltou, agendado, confirmado),
   then é criado um lançamento `estorno` com valores negativos ligado ao original; o original não é apagado
   nem tem valores alterados; a soma dos dois é zero.
8. Given um agendamento estornado, when volta a `realizado`, then nasce um novo lançamento `servico` com as
   regras e o preço vigentes nesse momento.
9. Given agendamentos `cancelado`, `faltou`, `agendado` ou `confirmado` que nunca foram `realizado`, then não
   existe lançamento para eles.
10. Given P com comissão desativada (ou sem regra), when o atendimento vira `realizado`, then nenhum
    lançamento é criado.
11. Given serviço sem preço ou agendamento sem serviço, when vira `realizado`, then o lançamento é criado com
    base 0 e comissão 0 e aparece marcado "sem preço" na lista.
12. Given um agendamento `realizado` de P, when o profissional é trocado para Q, then o lançamento de P é
    estornado e um novo é criado para Q com as regras de Q.
13. Arredondamento: base 3333 × 33,33% = 1110,8889 → 1111; base 1000 × 12,35% = 123,5 → 124 (half-up).
14. Given um lançamento já criado, when o % de P ou o preço do serviço mudam, then o lançamento antigo não
    muda (snapshot).

Ajustes
15. Given um admin, when lança ajuste para P com valor ≠ 0 e motivo (≥ 3 caracteres), then é criado um
    lançamento `ajuste` com autor e data/hora; sem motivo ou valor 0 → 400.

Fechamento e pagamento
16. Given um período (semana seg–dom, quinzena 1–15 / 16–fim, mês, ou intervalo livre, no fuso da clínica),
    when o admin abre o fechamento, then vê por profissional: nº de atendimentos, soma das bases, soma das
    comissões, ajustes, total a pagar e status (aberto/pago), e a lista de lançamentos de cada um.
17. O total a pagar de P no período = soma dos `valor da comissão` dos lançamentos abertos de P com data
    anterior ao fim do período (inclui atrasados de períodos anteriores ainda não pagos, sinalizados como
    tal) — e bate com a soma dos atendimentos `realizado` com comissão menos estornos mais ajustes.
18. When o admin marca P como pago informando data e forma (pix, dinheiro, transferência, outro), then é
    criado um fechamento pago com autor, data/hora do registro, data do pagamento, forma e total; os
    lançamentos incluídos ficam travados e aparecem no histórico.
19. Given lançamentos travados por um fechamento pago, when um desses atendimentos é estornado ou recebe
    ajuste, then o fechamento pago não muda; o estorno/ajuste entra como lançamento aberto no próximo
    fechamento.
20. Given dois "marcar pago" concorrentes para o mesmo P, then nenhum lançamento entra em dois fechamentos.
    Marcar pago sem lançamentos abertos → 409.
21. Exportar CSV baixa um arquivo com uma linha por lançamento (data, profissional, serviço, cliente, tipo,
    base, %, comissão, motivo) e uma linha de total, que bate com o total da tela; "Imprimir" abre uma versão
    limpa para impressão do mesmo conteúdo.
22. Fechar o mês de um profissional na tela (escolher mês → conferir → marcar pago) leva menos de 1 minuto.

Sinal retido (gancho)
23. A organização tem a configuração "sinal retido entra na comissão", padrão desligado, editável pelo admin.
24. Nesta branch nada chama o gancho; com a configuração ligada e sem sinais, nenhum lançamento é criado
    (teste de no-op). O contrato do gancho está documentado no TECHPLAN.

Transversais
25. Multi-tenant: um admin da org A nunca lê nem altera regras, lançamentos, ajustes, fechamentos ou
    configuração da org B (teste e2e com duas organizações em todas as rotas).
26. LGPD: o lançamento não copia dados do cliente; excluir o agendamento/cliente não é bloqueado pelo
    lançamento (o snapshot financeiro permanece, sem nome do cliente).

## Success signal
Organizações-piloto fecham o mês sem planilha; o total do fechamento confere com a contagem manual dos
atendimentos `realizado`.

## Open questions
Ver resposta do squad (não cobertas pelas decisões 1–8).

## Amendment A1 — comissão opcional + "Atendimentos por profissional" (2026-12-23)
Stakeholder: *"A estrutura de comissão deve ser opcional. O que ela deve medir sempre é apenas dados dos atendimentos
de cada profissional."*

- **A1.1 Switch "Usar comissão"** (`commission_settings.enabled`, por empresa, **desligado por padrão** para todas as
  empresas, inclusive as existentes; sem linha = desligado). Desligado: nenhum lançamento é criado nem estornado
  (`reconcile`, sinal retido e sinal devolvido são no-ops; o razão fica congelado), e as rotas
  rules/statement/adjustments/closings respondem **409 `COMMISSION_DISABLED`** com mensagem em pt-BR. `GET/PUT
  /commissions/settings` continuam abertos ao admin. A agenda e os fluxos de agendamento não mudam.
- **A1.2 Histórico:** desligar não apaga nada; religar **não** recalcula o passado. Um atendimento que mudou de status
  enquanto estava desligado só é reconciliado se mudar de status de novo com o switch ligado (o reconcile é por estado).
- **A1.3 Relatório "Atendimentos por profissional"** (`GET /api/performance?from&to`, só admin, sempre disponível,
  independe do switch e do liga/desliga por profissional; **não lê o razão de comissão**). Por profissional:
  realizados, faltas, cancelados, faturamento (soma do preço snapshot dos realizados), ticket médio (faturamento ÷
  realizados com preço), contagem "sem preço", lista de atendimentos; linha de total; períodos semana/quinzena/mês/
  intervalo no calendário America/Sao_Paulo (pelo início do atendimento); CSV e impressão.
- **A1.4 Snapshot de preço:** `appointments.priceCents` (centavos, nullable) é gravado ao **entrar** em `realizado`
  (a partir do preço atual do serviço) e zerado (null) ao sair. Serviço sem preço → conta como atendimento, faturamento
  0, marcado "sem preço".
- **A1.5 Backfill (aproximação documentada):** a migração `1768400000000-PerformanceReport` preenche os `realizado`
  existentes com o preço **atual** do serviço — não havia histórico de preço antes; se o preço mudou desde o
  atendimento, o faturamento antigo reflete o preço de hoje.
- **A1.6 UI:** o item do menu "Comissões" passa a se chamar **"Desempenho"** (mesma rota `/dashboard/comissoes`, só
  admin; staff continua sem acesso e sem chamada à API). A aba "Atendimentos" é sempre exibida e é a inicial;
  Fechamento/Regras/Histórico só aparecem com o switch ligado. O switch fica no topo da página com uma linha de
  explicação (fica visível mesmo desligado, já que a aba Regras some).
