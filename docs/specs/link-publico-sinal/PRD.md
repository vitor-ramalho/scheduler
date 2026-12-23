# PRD — Link público de agendamento + sinal Pix anti-falta
Status: draft · Stakeholder: Vitor (via Orquestrador) · Date: 2026-12-23
Fonte: `./REQUISITOS.md` itens 1 e 2 + transversais. Item 3 (comissão) é de outro time e está fora deste PRD.

## Problem / why
Hoje o cliente final só marca horário se alguém da empresa digitar na Agenda, ou pelo bot de WhatsApp. O bot
depende da aprovação da Meta, que ainda não saiu. AppBarber, Trinks e Booksy têm duas coisas que nós não temos:
- uma **página pública** de agendamento, que o negócio põe na bio do Instagram e no Google;
- um **sinal via Pix** para segurar o horário e reduzir faltas.

O link público não depende de terceiros e destrava a venda já.

## Users & job-to-be-done
- **Cliente final (sem conta):** marcar em menos de 1 minuto no celular, pagar o sinal quando for pedido, e
  cancelar ou remarcar sem ter que ligar.
- **Dono / admin da empresa:**
  - ligar o link e escolher o que aparece nele;
  - configurar o sinal e a chave Pix;
  - confirmar com 1 toque que o sinal caiu;
  - ver quanto entrou de sinal, quanto foi retido e quanto foi devolvido.
- **Recepção (staff):** ver na Agenda, na hora, o que entrou pelo link, com a origem e a situação do sinal.
- **softV (produto):** medir agendamentos por origem e a taxa de falta com e sem sinal, para ter argumento de venda.

## Decisões do Stakeholder (fixas, 2026-12-23)
1. URL `agendador.softv.cloud/agendar/{slug}`. O redirect a partir de `softv.cloud` fica fora do escopo.
   - Reaproveita o `organizations.slug` que já existe.
   - O slug pode ser editado e é único.
   - Validação: minúsculas, `a-z0-9-`, de 3 a 40 caracteres, palavras reservadas bloqueadas.
2. **Um motor só** de horários livres e reserva: `api/src/booking`, estendido com antecedência mínima, janela
   máxima, intervalo entre atendimentos (buffer) e serviços/profissionais visíveis. Nenhum segundo cálculo de
   horário.
   - A concorrência é garantida **no banco**.
   - Teste e2e: duas reservas simultâneas no mesmo horário dão exatamente um sucesso.
3. O agendamento tem uma **origem** (`painel | link_publico | whatsapp`), que aparece na Agenda.
   - O status novo `aguardando_sinal` segura o horário até o prazo do sinal.
4. Anti-abuso v1:
   - rate limit por IP e por telefone;
   - campo honeypot;
   - bloqueio de duplicado (mesmo telefone + mesmo início);
   - **sem captcha de terceiro**. Fica anotado no código onde ele entraria.
5. As mensagens reaproveitam o fluxo de notificação e lembretes que já existe: WhatsApp onde houver (aprovação
   da Meta pendente) e e-mail.
   - O cliente recebe um link tokenizado para cancelar ou remarcar. O token é imprevisível, com ≥ 128 bits.
   - O link respeita uma antecedência mínima configurável.
6. Open Graph por empresa (nome, descrição, logo), via `generateMetadata` na rota pública.
7. LGPD:
   - coletar só nome + WhatsApp, com e-mail opcional;
   - checkbox explícito de consentimento para lembretes;
   - ação do admin para excluir os dados de um cliente.
8. Sinal:
   - **Ativação:** opcional por empresa, com override por serviço e por profissional, e a regra "só cliente
     novo" (telefone que nunca foi atendido).
   - **Valor:** fixo em R$ ou % do serviço, sempre em **centavos inteiros**.
   - **Pix:** BR Code estático gerado a partir da chave Pix da empresa. A implementação de `stock-control` é
     portada, com os testes.
   - **Confirmação:** sem PSP e sem webhook na v1. O cliente toca em "já paguei" e o painel confirma com 1
     toque, registrando quem confirmou e quando.
   - **Prazo:** quando o prazo vence, o horário é liberado sozinho.
   - **Status do sinal:** `aguardando`, `pago`, `expirado`, `devolvido`, `retido`. Nunca cobra duas vezes.
   - **Painel:** mostra "sinal pago R$ X / falta R$ Y" e um relatório do período (recebido, retido, devolvido).
   - **Política:** a política de cancelamento aparece antes de pagar.
9. Métricas: guardar o suficiente para contar agendamentos por origem e a taxa de falta com e sem sinal. Uma
   visão mínima no painel basta.
10. Auditoria: quem confirmou o sinal e quem cancelou, com data e hora.

## Scope
### In
**Link público:**
- A página `/agendar/{slug}`, mobile-first, com nome, logo, cor, endereço e WhatsApp da empresa.
- Fluxo serviço → profissional (ou "qualquer um") → dia → horário → dados → confirmar → tela de sucesso.
- A página da reserva, `/agendar/{slug}/r/{token}`, mostra:
  - a reserva;
  - o Pix do sinal (QR + copia e cola + "já paguei");
  - cancelar e remarcar.

**Painel (aba "Agendamento online", só admin):**
- liga/desliga do link e edição do slug;
- identidade da página: logo por URL, cor, descrição;
- antecedência mínima, janela máxima, buffer e antecedência para cancelar;
- serviços e profissionais visíveis, preço oculto por serviço;
- sinal e chave Pix;
- relatório de sinais e métricas.

**Agenda:**
- selo de origem e status `aguardando_sinal`;
- no detalhe do agendamento:
  - o sinal ("pago R$ X / falta R$ Y");
  - "Confirmar sinal", que só o admin vê;
  - marcar como devolvido ou retido.

**Mensagens (e-mail sempre que houver e-mail; WhatsApp quando o template estiver aprovado):**
- confirmação com o link da reserva;
- cobrança do sinal com o prazo;
- sinal confirmado;
- sinal expirado / horário liberado;
- o lembrete que já existe.

**LGPD:**
- consentimento gravado com a origem `link_publico`;
- ação "Excluir dados do cliente" (anonimiza, porque o histórico de agendamentos fica para as métricas).

**Auditoria:** tabela append-only com o ator, a ação, a entidade e a data/hora.

### Out (v1)
- comissão (item 3);
- PSP, webhook bancário, split, taxa da softV, estorno automático, cartão;
- captcha de terceiro;
- redirect a partir de `softv.cloud`;
- upload de logo (a v1 usa uma URL https);
- sinal "só em horário de pico";
- folgas e feriados por data (bloqueio pontual continua sendo um agendamento na Agenda, como já é hoje);
- crédito do sinal para um próximo agendamento (a v1 marca como `devolvido` e o reembolso é feito fora do
  sistema);
- visão por profissional;
- canal WhatsApp-bot com sinal (o bot passa a respeitar as mesmas regras de horário; o sinal no bot entra com o
  bot).

## Acceptance criteria
### A. Link público
1. **Página por slug.** Given uma empresa ativa com o link ligado, when alguém abre `/agendar/{slug}` sem login,
   then vê nome, logo, cor, endereço e botão de WhatsApp da empresa, e a lista de serviços visíveis com nome,
   duração e preço (ou sem preço, se o serviço estiver com o preço oculto).
2. **Página indisponível.** Given um slug inexistente, uma empresa desativada ou o link desligado, then a página
   mostra "página não encontrada" (HTTP 404 na API) e não revela qual dos três casos é.
3. **Slug.** Given o admin edita o slug, then:
   - um valor fora de `^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$` dá 400;
   - uma palavra reservada (lista em código: `admin`, `api`, `agendar`, `dashboard`, `sign-in`, …) dá 400;
   - um slug já em uso dá 409;
   - o slug antigo deixa de responder.
4. **Profissional.** Given um serviço, then só aparecem os profissionais visíveis que fazem aquele serviço e têm
   expediente. "Qualquer um" aparece quando houver mais de um.
5. **Horários livres = o mesmo motor.** Given expediente, duração, agendamentos existentes, antecedência mínima M,
   janela máxima D dias e buffer B configurados, then os horários oferecidos são exatamente os de
   `BookingService.listSlots`:
   - nenhum começa antes de agora + M nem depois de D dias;
   - nenhum colide com um agendamento ativo, incluindo `aguardando_sinal`, alargado em B minutos de cada lado.
   - Um agendamento criado na Agenda some da lista na próxima consulta.
6. **Dados do cliente.** Given o passo de dados, then:
   - nome e WhatsApp são obrigatórios;
   - o telefone tem máscara `(DD) 9XXXX-XXXX` e é validado como celular BR (DDD válido, 11 dígitos);
   - o e-mail é opcional e validado se preenchido;
   - o checkbox "Aceito receber lembretes" vem desmarcado e é opcional. Marcado, grava o consentimento com data e
     origem `link_publico`; desmarcado, o cliente só recebe a confirmação na tela.
7. **Confirmar.** Given o cliente confirma, then:
   - nasce um agendamento com origem `link_publico`;
   - o status é `confirmado` sem sinal, ou `aguardando_sinal` com sinal;
   - o fim é o início + a duração do serviço;
   - o agendamento aparece na Agenda do painel no próximo carregamento, com o selo "Link público";
   - a tela de sucesso mostra o resumo e o link da reserva.
8. **Concorrência.** Given dois POSTs simultâneos de reserva no mesmo profissional e horário, then exatamente um
   responde 201 e o outro 409 `SLOT_TAKEN`, e a tela oferece os horários atualizados. Teste e2e na API, com o
   Postgres de verdade.
9. **Duplicado.** Given o mesmo telefone já tem uma reserva ativa pelo link no mesmo início, then uma nova
   tentativa responde 409 `DUPLICATE_BOOKING`. A garantia é um índice no banco.
10. **Rate limit.**
    - Given mais de 5 reservas por IP em 10 min, ou mais de 3 por telefone em 1 h, then a API responde 429 e a
      página mostra "muitas tentativas, tente em alguns minutos".
    - As leituras (perfil, dias, horários) têm limite por IP de 60/min.
11. **Honeypot.** Given o campo oculto `website` preenchido, then a API responde 400 e não cria nada.
12. **Link da reserva.**
    - O token tem ≥ 128 bits de `crypto.randomBytes` e é base64url.
    - Um token inválido dá 404.
    - A página tem `noindex` e `Referrer-Policy: no-referrer`.
    - A página mostra só os dados daquela reserva: serviço, profissional, data/hora, o nome que o cliente digitou
      e o sinal. Nunca mostra o telefone completo ou o e-mail.
13. **Cancelar / remarcar pelo link.**
    - Given faltam mais que a antecedência de cancelamento configurada (padrão 2 h), then o cliente cancela (o
      horário é liberado) ou remarca, escolhendo um horário pelo mesmo motor (o sinal acompanha a reserva).
    - Given faltam menos, then os botões somem e a API responde 409 `TOO_LATE` se chamada.
    - A recepção recebe um e-mail nos dois casos.
14. **Mensagens.**
    - Given o cliente informou e-mail, then recebe a confirmação com o link da reserva.
    - Given o cliente consentiu e o template WhatsApp da empresa está aprovado, then recebe também pelo WhatsApp.
    - Os lembretes que já existem valem para os agendamentos do link, mas não para os `aguardando_sinal`.
15. **Open Graph.** Given `/agendar/{slug}`, then o HTML renderizado no servidor tem `og:title` (nome da
    empresa), `og:description` e `og:image` (logo, se houver). Para um slug inválido, vale o título padrão.
16. **Acessibilidade e celular.** Em 375 px:
    - não há rolagem horizontal;
    - os alvos de toque têm ≥ 44 px;
    - o contraste do texto é ≥ 4.5:1, testado com a cor da empresa (se a cor reprovar, o texto sobre ela usa
      preto ou branco, o que passar);
    - os campos têm rótulo.
    - O fluxo inteiro é feito em ≤ 6 toques mais a digitação de nome e telefone.
17. **Painel.**
    - Given o admin, then liga/desliga o link, edita o slug, a identidade e os parâmetros (antecedência mínima
      0–10080 min, janela 1–90 dias, buffer 0–120 min, antecedência para cancelar 0–168 h), e marca serviços e
      profissionais visíveis e preço oculto.
    - Given um usuário staff, then vê a configuração mas não salva (API 403).
    - O link copiável aparece com o botão "Copiar".

### B. Sinal Pix
18. **Regra de cobrança** (função pura, testada). Sinal exigido = empresa com sinal ligado **e** override do
    serviço (se houver) ligado **e** override do profissional (se houver) diferente de "desligado" **e** (sem "só
    cliente novo" **ou** o telefone nunca teve um agendamento `realizado` na empresa).
    - Valor = o valor do override do serviço, senão o padrão da empresa.
    - Fixo: em centavos. Percentual: `round(preço_centavos × % / 100)`.
    - Percentual com serviço sem preço, ou valor ≤ 0: sem sinal.
    - O valor nunca passa do preço do serviço.
19. **Chave Pix.** Given o admin salva a chave, then ela é validada por tipo (CPF com dígito, CNPJ com dígito,
    e-mail, telefone `+55…`, EVP), pela lógica portada de `pix-key.ts`. Inválida dá 400. Sinal ligado exige
    chave, nome do recebedor e cidade válidos.
20. **Tela do sinal.** Given uma reserva `aguardando_sinal`, then a página da reserva mostra:
    - o valor;
    - o prazo em contagem regressiva;
    - a política de cancelamento, **antes** do QR;
    - o QR Code e o copia e cola de um BR Code estático (CRC16 válido, valor exato, txid derivado da reserva);
    - o botão "Já paguei".
21. **BR Code correto.** O gerador portado passa os vetores de teste de `stock-control` (exemplo do BCB) e o
    payload decodifica com chave, valor, nome, cidade e txid. Testes unitários.
22. **Já paguei.**
    - Given o cliente toca "Já paguei", then o sinal guarda `informadoEm` e a recepção recebe um e-mail; o status
      continua `aguardando` até o painel confirmar.
    - O toque é idempotente: repetir não muda nada nem manda outro e-mail.
23. **Confirmar no painel.**
    - Given um admin toca "Confirmar sinal", then o sinal vira `pago` (com quem e quando, e uma linha de
      auditoria) e o agendamento vira `confirmado`. O cliente recebe a mensagem "sinal confirmado".
    - Dois toques ou duas abas resultam em uma só confirmação (UPDATE condicional): nunca há dois registros de
      pagamento para o mesmo agendamento.
24. **Expiração.**
    - Given o prazo (padrão 15 min, configurável de 5 a 1440) passou sem confirmação e sem "já paguei", then o
      sinal vira `expirado`, o agendamento vira `cancelado` e o horário volta a ser oferecido. Isso acontece por
      um job de 1 min **e** de forma preguiçosa antes de calcular os horários e antes de reservar, para não
      depender do job.
    - O cliente recebe o aviso de expiração.
    - Teste com relógio controlado.
25. **Um sinal por agendamento.** `UNIQUE(appointmentId)` na tabela de sinais. Remarcar não cria outro sinal.
26. **Faltou.** Given um agendamento com sinal `pago` vira `faltou`, then o sinal vira `retido`.
27. **Cancelou.** Given um agendamento com sinal `pago` é cancelado:
    - pelo cliente ou pelo painel, com antecedência ≥ a da política (padrão 24 h): o sinal vira `devolvido` ("a
      devolver", reembolso feito fora do sistema);
    - com menos antecedência: vira `retido`.
    - O admin pode trocar `retido`↔`devolvido` com motivo, com auditoria.
28. **Saldo no balcão.** Given um agendamento com sinal, then o detalhe na Agenda mostra "Sinal pago R$ X · Falta
    R$ Y". Y = preço do serviço − X, nunca negativo; sem preço, mostra só o sinal.
29. **Relatório.** Given um período, then o painel mostra a soma e a quantidade de sinais recebidos (`pago` no
    período, pela data de confirmação), retidos e devolvidos. Os valores batem com a soma das linhas (teste da
    API).
30. **Sem dado bancário do cliente.** Nenhuma coluna guarda dado de pagamento do cliente final; só a chave Pix
    **da empresa**. Revisão de schema no QA.

### C. Transversais
31. **Multi-tenant.** Todo endpoint público resolve a empresa pelo slug, ou pelo token que aponta para um
    agendamento, e filtra cada consulta por `organizationId`. Testes e2e:
    - serviço ou profissional de outra empresa no POST dá 404;
    - token de A nunca mostra dado de B;
    - a chave Pix só sai no BR Code da reserva daquela empresa.
32. **LGPD.**
    - O link só coleta nome, telefone, e-mail opcional e o consentimento.
    - Given um admin aciona "Excluir dados" de um cliente, then nome, telefone, e-mail e `waId` são anonimizados,
      o consentimento é apagado e os agendamentos ficam (sem PII) para as métricas.
    - Staff recebe 403.
33. **Auditoria.** Ficam registrados, com ator (usuário, cliente via token, ou sistema), ação, entidade e
    data/hora, sem PII no payload:
    - confirmar sinal;
    - trocar `retido`/`devolvido`;
    - cancelar (painel, cliente ou expiração);
    - remarcar pelo link;
    - excluir dados.
34. **Métricas.** Given um período, then o painel mostra:
    - agendamentos por origem (`painel`, `link_publico`, `whatsapp`);
    - taxa de falta = `faltou` / (`realizado` + `faltou`), com e sem sinal;
    - tempo mediano entre a reserva e a confirmação do sinal.
35. **Mesma regra para o bot.** Os parâmetros de antecedência, janela, buffer e visibilidade valem para todo
    agendamento self-service (link e bot de WhatsApp), lidos no mesmo `BookingService`. Os testes do bot
    continuam verdes.

## Success signal
- Agendamentos com origem `link_publico` aparecem nas empresas que ligarem o link no primeiro mês.
- A taxa de falta com sinal fica menor que sem sinal (métrica 34).

## Open questions
Ver a resposta ao Orquestrador. As decisões assumidas pelo TL estão marcadas "(assumido)" no TECHPLAN.
