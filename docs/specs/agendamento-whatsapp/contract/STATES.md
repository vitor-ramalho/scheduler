# Contrato de UI — WhatsApp: serviços, expediente, lembretes e agendamento (Fase 6)
- **Fonte visual:** `index.html`, servido localmente ou aberto direto no navegador.
- **Gate:** o Stakeholder aprova antes das tarefas 19–22.
- Estado fora desta lista = lacuna de design. Não improvisar.
- **Cores:** só tokens existentes (`globals.css`). Os selos verde, âmbar, azul e vermelho reaproveitam os
  pares `--color-status-*` e `--color-danger*` já aprovados, todos com contraste ≥ 6:1.

## Matriz de estados
| # | Tela / estado | Gatilho | O que renderiza | Copy |
|---|---|---|---|---|
| 0a | Menu | sempre | itens novos "Serviços" (após Profissionais) e "Lembretes" (último) | "Serviços", "Lembretes" |
| 1a | Serviços: lista | abrir a página | tabela Nome · Duração · Profissionais · No WhatsApp · menu ⋯ (Editar, Desativar/Ativar, Excluir); inativos esmaecidos com selo | "No WhatsApp": "Disponível" / "Profissional sem expediente" / "Sem profissional" / "Inativo" |
| 1b | Serviços: vazio | nenhum serviço | EmptyState com ação | "Nenhum serviço cadastrado" + texto + "+ Novo serviço" |
| 1c | Serviços: carregando | GET pendente | skeletons de linha | — |
| 1d | Serviços: erro | GET falha | ErrorState com retry | "Não foi possível carregar os serviços." / "Tentar de novo" |
| 1e | Serviço: criar/editar | "+ Novo serviço" ou Editar | Dialog: Nome, Duração (select 5 min–10 h, passo 5), Profissionais (checkbox; quem não tem expediente leva o aviso "sem expediente"), interruptor Ativo | título "Novo serviço" / "Editar serviço"; "Cancelar" / "Salvar" |
| 1f | Serviço: validação | Salvar com campos vazios | borda danger + mensagem sob o campo; nada enviado | "Informe o nome do serviço." / "Escolha a duração." |
| 1g | Serviço: excluir | menu ⋯ → Excluir | AlertDialog, foco inicial em "Manter" | "Excluir o serviço "X"?" + texto + "Manter" / "Excluir serviço" (danger) |
| 1h | Serviço: salvando / salvo / erro | Salvar | botão com spinner "Salvando…"; sucesso fecha e dá toast "Serviço salvo"; erro mantém o dialog e dá toast "Não foi possível salvar." | (copy de toast sugerida, não desenhada) |
| 2a | Profissional: expediente | modal de profissional | seção "Expediente": 7 linhas (Seg…Dom), cada uma com interruptor + faixas (chip HH:MM–HH:MM com ✕) + "+ faixa"; link "Copiar segunda para os dias úteis" | "Expediente", "Usado para oferecer horários no WhatsApp.", "Não atende" |
| 2b | Profissional sem expediente | todos os dias desligados | nota informativa acima da seção | "Sem expediente, este profissional não aparece no agendamento pelo WhatsApp. Na Agenda tudo continua igual." |
| 2c | Expediente inválido | sobreposição ou fim ≤ início (validação local + 400 da API) | chips em danger + mensagem sob o dia; Salvar não envia | "As faixas de <dia> se sobrepõem." / "O fim precisa ser depois do início." |
| 3a | Cliente: consentimento padrão | criar cliente | e-mail "(opcional)"; checkbox desmarcado + ajuda | "Aceita receber lembretes por WhatsApp" / "Marque só se o cliente concordou. Sem isso ele recebe só e-mail." |
| 3b | Cliente: consentido pela recepção | `whatsappConsentSource=recepcao` | checkbox marcado + linha de auditoria | "Registrado por <usuário> em <data> às <hora>." |
| 3c | Cliente: consentido pelo WhatsApp | `whatsappConsentSource=whatsapp` | checkbox marcado + linha | "O cliente iniciou uma conversa pelo WhatsApp em <data> às <hora>." |
| 3d | Cliente: pediu SAIR | `whatsappOptOutAt` preenchido | nota âmbar sob o checkbox | "O cliente respondeu SAIR em <data> às <hora> e não recebe mensagens automáticas. Marque de novo só se ele pedir para voltar." (ver questão 2) |
| 3e | Cliente: telefone/e-mail repetido | API 409 `CLIENT_DUPLICATE` | erro sob o campo do `field`; dialog aberto | "Já existe um cliente com este telefone: <nome>." + "Abrir cadastro" (ver questão 3) |
| 4a | Novo agendamento com serviço | escolher Serviço | o select Serviço (opcional) filtra Profissional; o resumo mostra o fim calculado; a duração manual some enquanto há serviço | "Serviço (opcional)", "Só quem faz este serviço.", "… (1 h 30 min, pela duração do serviço)" |
| 4b | Evento na grade | `source=whatsapp` | selo "WhatsApp" após o nome; linha 2 = serviço · status | "WhatsApp" |
| 4c | Painel de detalhe | abrir evento | linhas novas: Serviço, Origem (se WhatsApp) e Lembretes (resumo do histórico) | "Marcado pelo cliente em <data> às <hora>", "Cliente confirmou pelo WhatsApp" |
| 5a | Lembretes: admin, conectado | abrir a página | 2 colunas no desktop (configuração à esquerda; prévia, conversas e histórico à direita) | ver quadro |
| 5b | Lembretes: não conectado | sem conexão ativa | card WhatsApp "Não conectado" + texto de suporte; interruptores de WhatsApp e de agendamento desabilitados, com motivo | "Por enquanto a conexão é feita pelo suporte." (vira botão "Conectar WhatsApp" na Fase 7) |
| 5c | Modelos pendentes / recusados / erro | `templates[*].status` | selos "Em análise pela Meta" (âmbar), "Recusado: <motivo>" (vermelho), "Erro ao criar" (vermelho) + texto; o interruptor WhatsApp continua ligado, com aviso | "Enquanto o modelo não for aprovado, os lembretes saem só por e-mail." |
| 5d | Agendamento ligado sem serviço oferecível | `whatsappBooking` + `listServices` vazio | nota âmbar com link | "Nenhum serviço pode ser oferecido ainda…" + "Ir para Serviços" |
| 5e | Staff | `orgRole=staff` | controles desabilitados (só leitura) + texto | "Somente administradores da clínica alteram estas configurações." |
| 5f | Erro ao salvar | PATCH falha | o controle volta ao valor anterior + toast escuro | "Não foi possível salvar. A configuração voltou ao que era." |
| 5g | Histórico vazio | sem linhas | texto no card | "Nenhuma mensagem enviada ainda…" |
| 5h | Sem conversas com a recepção | lista vazia | texto | "Nenhum cliente esperando a recepção." |
| 5i | Mobile | < 768 px | uma coluna, histórico em linhas (sem tabela) | idem |
| 5j | Devolver ao robô | botão na conversa | POST release; a linha some + toast | "Conversa devolvida ao robô" (sugerida) |
| 5k | Histórico: ver tudo | "Ver tudo" | a mesma tabela em página cheia, paginada de 20 em 20, filtro por canal | (layout não desenhado: lacuna menor, segue a tabela de Clientes) |

## Regras de comportamento
- **Salvar em Lembretes:**
  - Cada controle salva sozinho com `PATCH /reminders/settings`, de forma otimista: volta ao valor anterior e mostra toast se der erro.
  - Antecedência: chips de seleção múltipla (1, 2, 12, 24 e 48 h), entre 1 e 3 escolhidos. O 4º clique fica bloqueado com a dica "Máximo de 3"; desmarcar o último fica bloqueado com "Escolha ao menos 1".
- **Prévia:** usa `GET /reminders/preview`, com abas WhatsApp / E-mail. O título mostra qual consulta foi usada, ou "Exemplo" quando não há próxima consulta.
- **Status dos modelos:** chamar `GET /whatsapp/connection` ao abrir a página. A API já limita a consulta à Meta a uma vez a cada 10 min.
- **Histórico:** `GET /reminders/history`. Os status "Enviado", "Entregue", "Lido", "Respondido: <resposta>" e "Falhou · <motivo curto>" levam o motivo inteiro em tooltip/aria. Cada linha leva o tipo: "Lembrete 24 h", "Confirmação", "Saiu (SAIR)".
- **Conversas com a recepção:**
  - `GET /whatsapp/conversations?handoff=true`;
  - "Devolver ao robô" chama `POST …/:waId/release`;
  - texto relativo com hora de volta automática;
  - sem polling: atualiza ao abrir a página e no foco da janela.
- **Serviços:**
  - O selo "No WhatsApp" é derivado no front: inativo, sem profissional, nenhum profissional com expediente ou disponível.
  - Excluir é definitivo, e o texto deixa isso claro e sugere desativar.
- **Expediente:**
  - Faixas em passos de 15 min (select HH:MM).
  - Desligar um dia apaga as faixas desse dia só ao salvar.
  - "Copiar segunda" sobrescreve de terça a sexta.
- **Agenda:**
  - Escolher um serviço filtra a lista de profissionais. Se o profissional escolhido não faz o serviço, ele é limpo com o aviso "Escolha um profissional que faça este serviço".
  - Sem serviço, o modal fica exatamente como hoje.
- **Acessibilidade:**
  - Chips e interruptores são `button`/`switch` com `aria-pressed`/`aria-checked`.
  - Alvos ≥ 44 px no mobile.
  - Selos sempre com texto; cor nunca sozinha.

## Questões abertas (decisão do Stakeholder)
1. **Bot com agendamento desligado.** O PRD (A-AC9) diz que, com o agendamento pelo WhatsApp desligado, o menu do robô continua aparecendo, só sem "Agendar consulta". Numa clínica que só quer lembretes, o robô responderia a toda mensagem com o menu ("Meus agendamentos / Falar com a recepção").
   - **Proposta:** desligado = robô em silêncio; só lembretes, SAIR e os botões dos lembretes funcionam.
   - Hoje está implementado como o PRD diz.
   - Decidir.
2. **Voltar a receber após SAIR (3d).** A recepção pode remarcar o consentimento, o que limpa o opt-out? Hoje a API não limpa `whatsappOptOutAt` ao marcar de novo.
   - **Proposta:** marcar de novo limpa o opt-out e registra quem fez.
   - Exige um ajuste pequeno na API.
3. **"Abrir cadastro" no 409 (3e).** A API devolve `field`, mas não o cliente existente. Para mostrar o nome e o link, a API precisa devolver o id e o nome do outro cliente. Alternativa sem mudar a API: só "Já existe um cliente com este telefone nesta clínica."
4. **Valor do custo (5a).** "Cerca de R$ 0,04 por mensagem" vem de fontes terceiras (≈ US$ 0,008 / R$ 0,035, categoria utility). Confirmar na tabela da Meta antes de publicar, ou trocar por um link para a tabela oficial sem citar valor.
5. **Conexão "pelo suporte" (5b)** até existir o Embedded Signup (Fase 7). O canal de suporte (e-mail?) precisa ser definido para a copy.
6. **Opções de antecedência:** 1, 2, 12, 24 e 48 h é uma proposta. A API aceita qualquer valor de 1 a 72.
