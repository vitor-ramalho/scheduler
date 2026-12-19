# Contrato de UI — Agendamento completo (D1)
Fonte visual: `index.html` (+ `contract.png`). Gate: Stakeholder aprova antes do F1. Todo estado fora desta lista = lacuna de design, não improvisar.

## Vocabulário de status
| Status | Ícone | Rótulo | Texto / fundo | Contraste |
|---|---|---|---|---|
| agendado (padrão) | relógio | Agendado | `#115e59` / `#ccfbf1` | 6,73:1 |
| confirmado | círculo + check | Confirmado | `#1e40af` / `#dbeafe` | 7,15:1 |
| realizado | check duplo | Realizado | `#166534` / `#dcfce7` | 6,49:1 |
| faltou | pessoa + x | Faltou | `#92400e` / `#fef3c7` | 6,37:1 |
| cancelado | círculo cortado | Cancelado | `#4b5563` / `#f3f4f6` | 6,87:1 |

Outros pares: danger `#b91c1c`/branco 6,47:1; muted `#4b5563`/ground `#f6f8f8` 7,09:1; branco/primary 5,47:1. Razões calculadas por script (WCAG 2.x). Cores novas (azul, verde, âmbar, cinza) não existem em `globals.css`: F1 deve criá-las como tokens (`--color-status-*`), não literais soltos.

## Matriz de estados
| # | Estado | Gatilho | O que renderiza | Copy |
|---|---|---|---|---|
| 1a/1b | Detalhe, admin | clique/Enter num evento da grade | Sheet à direita 440 px (desktop) / bottom sheet (mobile). Cliente (nome, telefone, “Ver cliente →”), profissional com ponto de cor, data/hora/duração, status (4 opções), Observações, rodapé Remarcar + Cancelar agendamento | “Cliente”, “Profissional”, “Data e horário”, “Status”, “Observações”, “Remarcar”, “Cancelar agendamento” |
| 1c | Observações: ocioso | painel aberto/editando | dica | “Salvo automaticamente ao sair do campo” |
| 1c | Observações: salvando | blur ou 1 s sem digitar, com texto alterado | spinner | “Salvando…” |
| 1c | Observações: salvo | PATCH ok | check verde, some após 3 s | “Salvo” |
| 1c | Observações: erro | PATCH falha | borda danger + aviso + botão; texto digitado é mantido | “Não foi possível salvar.” + “Tentar de novo” |
| 2a/2b | Detalhe, staff | idem, orgRole=staff | Status como selo só leitura; sem controle de status; sem Cancelar; Remarcar (largura total no mobile) e Observações ativos | “Somente administradores da clínica alteram o status.” (ver questão 6) |
| 3a | Remarcar | botão Remarcar | Modal “Novo agendamento” em edição (ver regras) | Título “Remarcar agendamento”; rodapé “De Sex, 18 de dez · 09:00 → Seg, 21 de dez · 10:30”; “Cancelar” / “Salvar” |
| 3b | Remarcar 409 | API 409 `APPOINTMENT_CONFLICT` | erro vermelho sob Horário, chips livres; modal fica aberto; nada salvo | “Rafael Costa já tem um atendimento às 10:30. Escolha um horário livre abaixo.” (hora = `conflictStart`) |
| 3c | Remarcar salvando | clique em Salvar | campos esmaecidos e desabilitados; botão com spinner | “Salvando…” |
| 3d/3e | Mobile | idem | modal quase tela cheia, mesma estrutura do “Novo agendamento” mobile | idem |
| 4a | Confirmar cancelamento | “Cancelar agendamento” | AlertDialog por cima do painel | Título “Cancelar o agendamento de Ana Souza?”; “Sex, 18 de dez · 09:00–09:30 com Dra. Carla Mendes.”; “O horário fica livre para novos agendamentos e o agendamento sai da grade (use “Mostrar cancelados” para vê-lo). O cliente não é avisado.”; “Manter” / “Cancelar agendamento” (danger) |
| 4b | Cancelando | confirma | botões desabilitados, spinner | “Cancelando…” |
| 4c | Cancelado | API ok | AlertDialog e painel fecham; evento sai da grade; toast | “Agendamento cancelado” |
| 5a | Semana, padrão | abrir Agenda | eventos com ícone; confirmado/realizado/faltou com borda esquerda colorida; ≥ 45 min mostra rótulo escrito; cancelados ocultos | — |
| 5b | “Mostrar cancelados” ligado | interruptor | cancelados: borda tracejada cinza, nome riscado, 75% opacidade, ícone “cancelado” | “Mostrar cancelados” |
| 5c | Mês | idem | chip de contagem exclui cancelados; com interruptor ligado, chip cinza riscado “+1 cancelado”; chip âmbar “1 falta” | “4 agendamentos”, “+1 cancelado”, “1 falta” |
| 5d | Mobile dia | idem | barra de 30 min = hora + ícone + nome; interruptor em linha própria | — |
| 6a/6b | Visão geral | abrir Visão geral | 5º KPI | “Faltas no mês” · valor · “4,2% dos atendimentos de dez” (valor 7; % = faltas ÷ atendimentos do mês corrente; ver questão 4) |
| 7a/7b | Erro ao trocar status | PATCH status falha | controle volta ao status anterior; toast de erro (fundo `#111827`) | “Não foi possível alterar o status. Tente de novo.” |

## Regras de comportamento
**Abrir:** clique ou Enter/Espaço em um evento (hoje `EventActionsModal`, que é substituído). Foco vai ao botão Fechar do painel; Esc fecha; ao fechar, foco volta ao evento. Mês: clique na célula continua indo ao dia (inalterado); o painel só abre a partir de eventos de Dia/Semana.
**Status (admin):** grupo de rádio (`role=radiogroup`), setas movem, Enter/Espaço escolhe. Otimista: o controle e o selo do cabeçalho mudam na hora; a grade e o KPI só mudam quando a API responde (invalidação do cache). Falha: reverte + toast (7). Enquanto aguarda: `aria-busy`, cliques ignorados. “Cancelado” não é opção do controle (só pelo botão + confirmação).
**Cancelar:** nunca otimista; espera a API. Foco inicial do AlertDialog em “Manter” (ação segura). Sucesso fecha dialog e painel e mostra toast.
**Observações:** autosave no blur ou 1 s de inatividade, só se o texto mudou; sem botão Salvar. Fechar o painel com salvamento pendente dispara o salvamento antes de fechar. Erro mantém o texto e oferece retry. Reabrir mostra o texto salvo (AC5).
**Remarcar:** reabre `CreateAppointmentModal` com agendamento: título e botão mudam, cliente fixo (sem “Trocar”, sem “+ Cliente novo”), profissional/data/horário/duração pré-preenchidos, rodapé “De … → …” (sem profissional; só aparece “com X” se o profissional mudou). Chips de horário livre ignoram o próprio agendamento (senão o horário atual apareceria ocupado). Salvar só habilita se algo mudou. 409: modal permanece aberto e mostra a frase. Sucesso: modal fecha, evento aparece no novo horário e some do antigo sem recarregar (AC1), toast “Agendamento remarcado” (copy proposta, não desenhada). Remarcar não muda o status.
**Staff não vê:** controle de status (só selo), botão “Cancelar agendamento”, qualquer caminho a “cancelado”. A API devolve 403 mesmo assim. O interruptor “Mostrar cancelados” é visível para todos (só leitura).
**Interruptor:** estado local da página, desligado por padrão, não persiste entre sessões.
**Grade:** sem cor: ícone de forma própria em toda barra; ≥ 45 min também o rótulo. Barras de 30 min no desktop semanal: ícone + nome (rótulo só em tooltip/aria-label `HH:MM Nome — Status`). Nome truncado em coluna estreita da semana (como hoje).
**Acessibilidade:** alvos ≥ 44 px no mobile (controle de status 44 px), texto ≥ 12 px, rótulo de status sempre em texto para leitor de tela.

## Questões abertas (decisão do Stakeholder / ambiguidades)
1. **Cancelar envia e-mail?** O PRD só manda e-mail na remarcação. O texto do diálogo diz “O cliente não é avisado”. Confirmar; se avisar, a copy muda.
2. **Cancelado reversível?** O PRD não diz se dá para reabrir um cancelado. O contrato não tem “Reativar”: um cancelado só aparece com o interruptor ligado e, ao abrir, o painel mostraria o selo Cancelado sem controle de status (estado **não desenhado**; lacuna). Decidir se reativar existe.
3. **Rótulo em barras de 30 min:** o PRD exige “ícone + texto, não só cor”. Em 30 min na semana o texto não cabe; proposta = ícone de forma única + nome, rótulo por tooltip/aria. Aceita? Alternativa: aumentar altura mínima da barra.
4. **“Faltas no mês”:** a linha de contexto “4,2% dos atendimentos” assume denominador = atendimentos não cancelados do mês. O PRD pede só a contagem; a API (`noShowsThisMonth`) hoje não devolve o total. Trocar por texto fixo (“neste mês”) se o denominador não entrar.
5. **Visão Mês:** o PRD não fala do mês. Proposta: contagem sem cancelados + chip “N falta(s)” + chip de cancelado só com o interruptor. O chip de falta exige que o GET traga status (traz). Aprovar ou manter só a contagem.
6. **Texto de ajuda para staff** (“Somente administradores da clínica alteram o status.”): não consta no PRD; sugerido para evitar dúvida. Remover se preferirem silêncio.
7. **Limite de Observações:** `notes` é texto livre; sugerido máx. 1000 caracteres com contador a partir de 900. Sem decisão do PRD.
8. **Cliente com 409 ao remarcar para outro profissional:** o rodapé acrescenta “com <profissional>” só nesse caso; o PRD não especifica.
9. **Salvar habilitado no 409:** como no modal atual, o botão fica habilitado e o usuário pode escolher outro horário.
10. **Cores de status novas** (azul/verde/âmbar) não existem nos tokens atuais; aprovar a paleta.
11. **Toast de remarcar** e o aviso de e-mail enviado: copy não desenhada, sugerida acima.
12. **Fixtures:** “Faltas no mês = 7” e “Pedro Santos 11:30 cancelado” são dados de exemplo do protótipo; o F1 precisa de fixtures próprios (fora do caminho vivo).
