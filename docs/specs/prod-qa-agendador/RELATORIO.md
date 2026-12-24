# Testes em produção — softV Agendador (2026-12-24)

Ambiente: https://agendador.softv.cloud e https://api.agendador.softv.cloud, Chrome deste Mac ("Browser 1"), sessão já
logada como admin da empresa de demonstração **Studio Bella (demo)** (`studio-bella-demo`). Nenhuma senha digitada
em produção, nenhum pagamento real, telefone de teste só o do dono, (31) 92002-5047. Tudo o que foi criado leva
"TESTE QA" no nome.

GIFs (no `~/Downloads` **deste Mac**):

| Fluxo | Arquivo |
|---|---|
| Varredura do painel (todas as páginas) | `softv-prod-agendador-painel-varredura.gif` |
| Ligar link público + sinal Pix (inclui o erro escondido da chave Pix) | `softv-prod-agendador-ligar-link-e-sinal.gif` |
| Criar serviço + editar profissional (bug do telefone) | `softv-prod-agendador-servico-e-profissional-bug-telefone.gif` |
| Cliente final, desktop: serviço → horário → dados → Pix → Já paguei → remarcar | `softv-prod-agendador-link-publico-desktop.gif` |
| Cliente final, 390 px (quadro dentro da página) | `softv-prod-agendador-link-publico-mobile-390.gif` |
| Dono: confirmar sinal, status, cancelamento pelo cliente | `softv-prod-agendador-dono-sinal-status-cancelamento.gif` |
| Clientes, Lembretes, Integrações, expiração do sinal | `softv-prod-agendador-clientes-lembretes-expiracao-sinal.gif` |

## Achados

Severidade: bloqueante / alto / médio / baixo. Segurança separada.

### Segurança

| # | Achado | Evidência | Sev. | Status |
|---|---|---|---|---|
| S1 | **IDOR entre empresas na criação de agendamento.** `POST /api/appointments/:professionalId` não confere se o profissional é da empresa. A empresa A agenda com o profissional da empresa B. Com isso, A lê nome, e-mail e telefone desse profissional em `GET /api/appointments/:professionalId`, e o profissional de B recebe um e-mail do agendamento de A. O UUID do profissional fica exposto no link público de qualquer empresa (`/api/public/booking/<slug>`). | Código `appointments.service.ts` `createAppointment`. Provado **no local** com duas empresas: 201 e os dados do profissional de B devolvidos para A. Em produção não explorei (só GETs). | Alto | **Corrigido na branch `fix/prod-qa`** (404 para profissional de outra empresa; unitário + teste local). Não publicado. |
| S2 | SSRF cego na Integração softV Caixa: a URL aceita `http` e hosts internos (`require_tld: false`), o job de OS faz POST nela e o painel mostra o `lastError` (que revela porta/host interno aberto ou fechado). | `caixa-integration.dto.ts`, `os-delivery.job.ts`, `recentDeliveries`. Não explorado em produção. | Médio | Pendente (PRD item 11) |
| S3 | Swagger público em produção: `/api/docs` e `/api/docs-json` respondem 200 sem login e mostram a API inteira. | `curl` anônimo → 200. | Baixo | Pendente (PRD item 12, decisão do dono) |
| S4 | Tokens no `localStorage` + CORS `*` na API. Como não há cookie, o CORS aberto não permite CSRF; o risco é só se houver XSS. | Headers da API; `localStorage.accessToken`. | Baixo/info | Registrado |
| ok | Controle de acesso: rotas de admin da plataforma (`/api/organizations`, `/api/backoffice/*`) → 403 para admin de empresa; sem login → 401; `/backoffice` no front volta para o painel. `/api/users` e `/api/clients` sem senha/refresh token. XSS: `<img src=x onerror=…>` no nome do serviço aparece como texto no painel, no link público e na tela do cliente (console sem `XSSQA`). Headers: HSTS, `nosniff`, `X-Frame-Options`, `Referrer-Policy`. Limite de taxa: 409 `SLOT_TAKEN` para horário ocupado e 429 `RATE_LIMITED` depois de 5 agendamentos por IP / 3 por telefone. | — | — | ✅ |

### Operação e bugs

| # | Achado | Evidência | Sev. | Status |
|---|---|---|---|---|
| B1 | **Nenhum e-mail sai em produção.** O histórico de Lembretes mostra todos os envios como "Falhou · Missing credentials for "PLAIN"": o SMTP do servidor está sem credenciais. Lembretes e confirmações por e-mail não chegam a ninguém. | `/dashboard/lembretes`, histórico de 21/12 a 23/12. | **Bloqueante** (lembretes) | Pendente: **configuração do dono** (credenciais SMTP no servidor). PRD item 4. |
| B2 | O painel mostra ao dono o erro técnico bruto do envio ("Missing credentials for "PLAIN""). | Mesma tela. | Baixo | Pendente (PRD item 5) |
| B3 | **Não dá para salvar profissional sem telefone**, embora o campo diga "(opcional)". A API responde `400 phone should not be empty` e a tela só diz "Não foi possível salvar o profissional". Na prática, quem não tem telefone de profissional não consegue configurar expediente, nem link público nem WhatsApp. | Editar "Rafael Demo" → erro; `PATCH` com `phone: ""` → 400; só com `workingHours` → 200. | Alto | **Corrigido na branch** (`''` vira `null`; também no e-mail). |
| B4 | **Sinal fica preso em "retido"** depois de desfazer uma falta (Faltou → Confirmado). O cliente vê "Agendamento confirmado · Sinal R$ 10,00 · retido"; cancelando com mais de 24 h, o sinal continua retido em vez de devolvido. | API: `deposit.status = retido` com o agendamento `confirmado`, depois `cancelado`. `deposit.service.ts:311` só revertia com "Realizado". | Alto (dinheiro e confiança do cliente) | **Corrigido na branch** (+ e2e). O dado de teste foi corrigido para `devolvido` pela ação de admin, com o motivo registrado. |
| B5 | "Realizado" e "Faltou" são aceitos antes do horário do atendimento (testado 4 dias antes). "Faltou" adiantado retém o sinal. | Status alterado no painel em 24/12 para um atendimento de 28/12. | Médio | Pendente (PRD item 6, decisão do dono) |
| B6 | Em "Agendamento online", ligar o sinal sem chave Pix e clicar em Salvar não mostra nada: a mensagem "Cadastre uma chave Pix antes de ligar o sinal." fica 1.352 px acima, fora da tela, e o foco não vai até ela. | `role=alert` com `top: -1352`. | Médio | Pendente (PRD item 7) |
| B7 | O painel deixa ligar o link público sem nenhum serviço e sem profissional com expediente; o cliente vê "Nenhum serviço disponível" e o dono não é avisado. | Studio Bella tinha 0 serviços e expediente vazio. | Médio | Pendente (PRD item 8) |
| B8 | A chave Pix não pode ser removida, só trocada (a API ignora `pix` ausente; não há como zerar). | `booking-settings.service.ts`. | Baixo | Pendente (PRD item 13) |
| B9 | O CPF do cliente só confere se tem 11 dígitos; "11111111111" passa. O cadastro da empresa já valida o dígito verificador. | `ClientDto.identifier`. | Baixo | Pendente (PRD item 10) |
| B10 | Mensagem da API "J� existe um cliente com este telefone": caractere quebrado no código-fonte. | `clients.service.ts:81`. | Baixo | **Corrigido na branch** |
| B11 | O agendamento público com um telefone já cadastrado usa o cadastro existente e descarta o nome digitado (agendei como "TESTE QA Cliente" e o painel mostra "Bruna Costa (demo)"). | Banner de sinais e cadastro de clientes. | Baixo | Registrado (fora do escopo do PRD) |
| B12 | Erro de hidratação React #418 no painel, em produção. | Console da varredura. | Baixo | Registrado |
| B13 | Link "Entrar" do cadastro com 41 px de largura em 390 px (altura ok, 48 px). | Medição no quadro de 390 px. | Baixo | Registrado |
| B14 | Excluir um serviço tira o serviço dos agendamentos antigos ("sem serviço" no histórico). | Depois de excluir "TESTE QA Corte", os 2 agendamentos ficaram sem serviço. | Baixo | Registrado |

### O que passou (✅)

- Correções da auditoria em produção: 404 em pt-BR; slug inexistente com HTTP 404 e "Ir para o início"; foco no primeiro campo com erro (nome e depois telefone); "Voltar" e demais alvos do fluxo `/agendar` ≥ 48 px em 390 px; links de privacidade e termos no `/agendar`; máscara de telefone.
- Link público, desktop e 390 px: antecedência mínima (2 h) respeitada; passo do profissional pulado quando só há um; Pix copia e cola válido (CRC16 ok, `br.gov.bcb.pix`, chave CNPJ, valor 10.00); "Código copiado"; "Já paguei" → "aguardando conferência"; remarcar libera o horário antigo e bloqueia o novo; horários ocupados somem da lista; **expiração do sinal** em 15 min libera o horário ("O prazo do sinal acabou · Agendar de novo"); cancelamento pelo cliente com confirmação.
- Painel: banner "sinais aguardando conferência", "Confirmar sinal" com saldo "Falta R$ 40,00 no balcão", Desempenho conta o cancelamento, duplicidade de telefone no cadastro de cliente com link "Abrir cadastro", nenhum vazamento horizontal em 390 px.

## Limpeza feita

- Link público e sinal **desligados** (`/api/public/booking/studio-bella-demo` → 404 de novo).
- Serviço "TESTE QA Corte" (com o payload de XSS) **excluído**; expediente do Rafael Demo de volta a vazio.
- Os 2 agendamentos "TESTE QA" **cancelados** (um expirou sozinho). Não há rota para excluir agendamento; eles ficam no histórico como cancelados, ligados ao cliente "Bruna Costa (demo)".
- Sinal do teste corrigido de `retido` para `devolvido` (resolução de admin, motivo "TESTE QA…").

**Resíduos que não consegui desfazer:**
- Chave Pix da demo: ficou o CNPJ da softV (57.411.441/0001-01), recebedor "STUDIO BELLA DEMO", cidade "DEMO" (B8: não há como remover).
- Valor do sinal guardado como R$ 10,00, com o sinal desligado (a API não aceita 0).

## Não testado

- Outros papéis (recepção/profissional): a empresa demo só tem o usuário admin, e testar outro papel exige outro login.
- Backoffice/superadmin: precisa de login do dono.
- WhatsApp: número de teste da Meta (+1 555 641 7227) e modelos "Em análise pela Meta"; não enviei nada.
- Landing deslogada em produção: eu estava logado e não saí da sessão do dono.
- Validações de agendamento público fora da grade / no passado / fora do expediente / além da janela / campos extras: o limite de 3 por telefone por hora bloqueou, e só posso usar o telefone do dono. Ficam para o teste local.
- Comissão ligada: a empresa demo está com comissão desligada e não mexi nisso.
