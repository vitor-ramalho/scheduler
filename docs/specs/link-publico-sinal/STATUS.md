# STATUS — Link público + Sinal Pix (itens 1 e 2)

Branch `feat/link-publico-sinal` (worktree `scheduler-agendar`), cortado de `origin/main` 858783d.
Nada foi pushado nem deployado. Item 3 (comissão) fora de escopo.

## Decisões do Stakeholder (fase B) aplicadas

1. Sem contrato HTML separado: as listas de estados do PRD/TECHPLAN são o contrato. Lacunas estão abaixo.
2. "Já paguei" **pausa** a expiração até `min(12 h depois do aviso, 1 h antes do horário)`, e um telefone só
   pode ter **um** "aguardando conferência" por empresa (`409 REPORT_PENDING`). O painel destaca esses itens
   (faixa no topo da Agenda e da página Agendamento online, e bloco laranja no detalhe).
3. QR com o pacote `qrcode` (única dependência nova, no client; mais `@types/qrcode` em dev).
4. Cancelamento pela equipe: sinal `devolvido`. Só o admin troca devolvido↔retido, e precisa informar o motivo.
   O cancelamento pelo cliente segue a política por horas (`refundMinNoticeH`).
5. Confirmar ou liberar o sinal: qualquer usuário do painel. Cada ação fica no `audit_log` (quem e quando).

## Como rodar localmente (portas API :4010 / client :4011)

Pré-requisitos: o container `softv-caixa-servicos-db` (Postgres em localhost:55432) e o `api/.env` já apontando
para o banco `scheduler_agendar`.

```bash
# API: migrations + seed + servidor
cd api
npm run migration:run
npm run seed:demo            # recria a Barbearia Exemplo: link + sinal e depois comissões (2 scripts)
npm run build
TZ=UTC PORT=4010 PUBLIC_APP_URL=http://localhost:4011 node dist/main.js

# Client (NEXT_PUBLIC_API_URL entra no build)
cd client
NEXT_PUBLIC_API_URL=http://localhost:4010 npm run build
NEXT_PUBLIC_API_URL=http://localhost:4010 npx next start -p 4011
```

- `TZ=UTC` é obrigatório: as colunas são `timestamp` sem fuso, e o seed (o `seed:demo` já força `TZ=UTC`)
  e a API precisam usar o mesmo relógio. Em produção, o `docker-compose.prod.yml` já define `TZ=UTC`.
- Link público: http://localhost:4011/agendar/barbearia-exemplo
- O seed imprime os links de duas páginas de agendamento: uma com sinal pago, outra com "já paguei"
  aguardando conferência.
- Logins (a senha está em `api/scripts/seed-demo.ts`): `dono@barbearia-exemplo.test` (admin) e
  `recepcao@barbearia-exemplo.test` (recepção/staff).
- Dados do seed:
  - "Barbearia Exemplo" com link ligado, sinal ligado (fixo de R$ 20) e chave Pix EVP de teste;
  - 3 profissionais: Bruno (seg–sex), Carla (ter–sáb) e Diego (todos os dias);
  - 5 serviços:
    - Corte + barba: sinal próprio de R$ 30;
    - Sobrancelha: sem sinal (mostra o link sem a etapa do Pix);
    - Platinado: preço oculto;
  - 6 agendamentos: painel, WhatsApp, link com sinal pago, link com "já paguei", link sem sinal e um realizado.
- **Pare a API :4010 antes de rodar o e2e da API**: os dois usam o mesmo banco, e os jobs da API (lembretes e
  expiração) podem mexer nos dados dos testes.

## Verificado (executado nesta sessão)

### API (Jest)
- Testes unitários: **45 suítes, 361/361 passando**.
- e2e (`test/jest-e2e.json`): **39/40 passando**. A falha é `AppController GET /` (espera "Hello World!"),
  que já falhava no `main`, sem relação com este trabalho.
  - Em 1 de 4 rodadas completas, mais um teste falhou: o mesmo comportamento intermitente que já existia
    (provavelmente o reminders "task 14", que compartilha `providerMessageId`). Esse teste passa sozinho.
  - Na rodada em que falhou, a API :4010 estava no ar com os jobs ativos no mesmo banco, o que pode ter
    contribuído.
- `test/public-booking.e2e-spec.ts`: **12/12** contra o Postgres real. Cobre:
  - 404 para slug desligado ou inexistente;
  - fluxo completo sem sinal;
  - concorrência: 2 clientes no mesmo horário, só um recebe 201 (o outro, 409);
  - agendamento duplicado, rate limit, honeypot e validação de celular BR;
  - isolamento entre empresas;
  - sinal: idempotência do "já paguei" e da confirmação, e expiração lazy;
  - "já paguei": teto e `REPORT_PENDING`, liberação, e a lista `pending-deposits`;
  - políticas de cancelamento do cliente e da equipe, falta, resolve (somente admin) e relatório;
  - remarcação e `TOO_LATE`;
  - validações das configurações, exclusão LGPD e métricas.
- Migrations: up/down/up executado no `scheduler_agendar`.
- Lint: os arquivos de API alterados estão limpos, exceto:
  - `scripts/seed-demo.ts`: `bcrypt` sem tipos, o mesmo caso do `auth.service.ts`;
  - erros que já existiam no `auth.service.ts` e no `clients.controller.ts` (import `Client` não usado).

### Client
- `npm run build` e `npm run lint` passam.
- Playwright (desktop + mobile), rodada completa: **584 passando, 6 falhando, 48 pulados**. As 6 falhas são
  3 testes que já falhavam × 2 viewports (lista abaixo).
  - Specs novos: `e2e/public-booking.spec.ts` (8 testes × 2 viewports) e `e2e/deposit-panel.spec.ts`.
  - Specs existentes ajustados por causa do item novo no menu ("Agendamento online" contém "Agenda") e dos
    campos novos dos formulários.
  - Falhas que já existiam no `main` (confirmado rodando o commit base): `clients.spec` QA#8 e QA#5, e
    `professional-hours.spec` "saving sends the weekly ranges" (o teste espera PUT, o app usa PATCH).

### Smoke contra os servidores reais (:4010/:4011)
- Pela API:
  - perfil → dias → horários → agendar (`aguardando_sinal`) → mesmo horário de novo (409);
  - página do agendamento: sem dados do cliente, com os headers `no-referrer`, `noindex` e `no-store`;
  - "já paguei" → a recepção vê em `pending-deposits` → confirma (e confirmar de novo é idempotente);
  - a recepção recebe 403 ao tentar `resolve` e ao alterar as configurações;
  - cancelamento pelo cliente a menos de 24 h → `retido`.
- SSR: `<title>`/`og:*` com o nome da empresa e a descrição; a página do token tem `robots noindex,nofollow`
  e `referrer no-referrer`.
- Endpoints do painel não expõem o `publicToken`.
- Capturas de tela conferidas (375 px e 1280 px): serviços, horários, Pix, configurações, Agenda e detalhe.
  Correções que saíram dessa conferência:
  - a faixa de dias estourava a largura no mobile (`fieldset` com `min-width`);
  - a capitalização das datas estava errada;
  - o "tempo até pagar" ficava negativo, porque misturava o relógio do banco com o do app.

## Não verificado

- Envio real por WhatsApp: os 4 templates novos (`agendamento_link`, `sinal_cobranca`, `sinal_confirmado`,
  `sinal_expirado`) dependem da aprovação da Meta. O e-mail segue o caminho que já existe (sem SMTP real
  aqui).
- Leitura do QR/BR Code em um app de banco real. O CRC e o formato seguem os vetores portados do softV
  Caixa, mas a chave do seed é de teste e não recebe dinheiro.
- Prévia Open Graph no WhatsApp/Instagram: só o HTML foi conferido, falta testar com um link público real.
- Critério "agendar em menos de 1 minuto no celular": o fluxo tem 4 passos, mas ninguém cronometrou com uma
  pessoa real.
- Os GIFs ficam com o Stakeholder.

## Lacunas sinalizadas e desvios (não improvisados)

- **PRD AC12 — desvio deliberado:** a página do agendamento **não** mostra o nome que o cliente digitou nem
  nenhum outro dado pessoal. Quem tem o token pode ter digitado o telefone de outra pessoa (LGPD).
- **"Qualquer um" + mesmo horário já ocupado pelo próprio cliente** retorna `SLOT_TAKEN`, não
  `DUPLICATE_BOOKING`: o horário some da lista de livres antes da checagem de duplicidade. O agendamento
  continua bloqueado, só a mensagem é genérica.
- **Buffer só na aplicação** (risco aceito): a constraint do banco não conhece o buffer.
- **Rate limit em memória**: vale para uma instância só e zera quando a API reinicia (`shortcut:` no código).
  Não há captcha, só o honeypot. Fica o ponto de extensão.
- **Sinal por serviço** no painel: só "seguir a empresa / não cobrar / valor fixo próprio". O percentual por
  serviço existe na API, mas não tem tela. Por profissional: só "seguir / não cobrar".
- **A faixa "aguardando conferência"** recarrega quando a Agenda muda e ao abrir a página. Não há push nem
  polling próprio.
- **Logo:** só por URL https, sem upload.
- **Relatório:** aparece na tela e não exporta CSV (não foi pedido para o item 2).
- **`timestamp` sem fuso:** a correção exige `TZ=UTC` no processo. Em produção já está assim; em dev local
  sem `TZ=UTC`, os horários do seed aparecem com 3 h de diferença.
- **Lint:** existem erros antigos no `auth.service.ts` e em specs. Não foram mexidos (fora de escopo).

## Integração com a comissão (branch `feat/agendador-paridade`, merge de `feat/comissao`)

- **Merge:** conflitos resolvidos mantendo os dois lados.
  - `AppointmentsService.updateStatus` mantém a transação status + sinal + auditoria. Depois dela, chama
    `commissions.reconcile(org, id, actor.userId)` (state-based e idempotente).
  - Todas as mudanças de status deste branch passam por esse ponto: painel, `faltou`, cancelamento pelo link
    público e cancelamento pelo WhatsApp.
  - A expiração e a liberação do sinal cancelam por SQL direto, mas só atingem agendamentos em
    `aguardando_sinal`. Esses nunca foram `realizado`, então não têm lançamento de serviço a acertar.
  - A remarcação pelo link usa `updateDetails`, que já reconcilia quando o profissional muda.
  - Migrations aplicadas em ordem no `scheduler_agendar`: `1766400000000..02`, depois `1768300000000-Commissions`.
- **Gancho do sinal retido:** `DepositService` chama o ledger na mesma transação do sinal.
  - O sinal vira `retido` (falta, cancelamento tardio do cliente ou troca pelo admin) →
    `onDepositRetained({organizationId, appointmentId, amountCents, actorUserId}, em)`. É no-op quando a
    configuração "sinal retido entra na comissão" está desligada.
  - O admin troca `retido`→`devolvido` → `onDepositRefunded` (novo, mínimo, no `CommissionLedgerService`)
    estorna o lançamento `sinal_retido` vivo. O `reconcile` do outro branch só cuida de `servico`, então não
    cobria esse caso.
  - Os dois são idempotentes (índice único dos lançamentos vivos e o `orIgnore`).
- **Teste e2e novo** em `test/public-booking.e2e-spec.ts` ("integration: retained deposit…"):
  - configuração desligada → `retido` sem lançamento;
  - configuração ligada → 1 lançamento de 50% de R$ 20, e repetir `faltou` não duplica;
  - `devolvido` → estorno de −R$ 10;
  - `retido` de novo → um novo lançamento vivo, com soma líquida de R$ 10.
- **Seed único:** `npm run seed:demo` roda `scripts/seed-demo.ts --reset` e depois
  `scripts/seed-comissao-demo.ts`.
  - O segundo script agora **enriquece** a mesma org, com os mesmos usuários, profissionais e serviços: regras de
    comissão (Bruno 40% + Barba 50%; Diego 35% + Sobrancelha 45,5%; Carla 30%), "sinal retido entra na comissão"
    **ligado** para a demo, 30 agendamentos no mês atual e no anterior, um fechamento pago e ajustes.
  - Logins unificados em `@barbearia-exemplo.test` (as senhas ficam só em `scripts/seed-demo.ts`).
  - O script `seed:comissao` foi removido. Os dois scripts recusam um `DATABASE_URL` que não seja localhost.
- **Falta corrigida para `realizado`** (decisão do Stakeholder): o cliente veio, então o sinal `retido` volta a
  `pago` e abate o total normalmente ("Sinal pago R$ X · Falta R$ Y").
  - O lançamento `sinal_retido` é estornado pelo `onDepositRefunded`, na mesma transação. Depois disso, o
    `reconcile` cria o lançamento normal do serviço.
  - A auditoria registra `deposit.pago` com o ator e `reason: "corrigido para realizado"`. É idempotente.
  - Teste e2e: `faltou` (+R$ 10 de sinal) → `realizado` ×2 → o sinal fica `pago`, o lançamento do sinal é
    estornado e o serviço entra com R$ 25. O total líquido fica só com a comissão do serviço.
- **Bateria depois da integração e da correção:**
  - API unit: 48 suítes, 375/375.
  - API e2e: 52/53. A falha é a do `AppController GET /`, que já existia.
  - `public-booking`: 14/14.
