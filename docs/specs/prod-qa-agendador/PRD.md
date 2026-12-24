# PRD — Correções dos testes em produção do Agendador (2026-12-24)

Origem: testes em produção na empresa de demonstração "Studio Bella (demo)" (relatório em `RELATORIO.md`, ao lado).
Status: **aguardando aprovação** (gate do PRD). Itens 1–3 e 9 já estão implementados na branch `fix/prod-qa`, com
testes, **sem push**.

## Problema

Os testes em produção acharam uma falha de segurança entre empresas, dois bugs que travam a operação do dono e um
problema de configuração que deixa todos os e-mails sem sair. O resto é polimento.

## Usuários afetados

- Dono/recepção da empresa (painel).
- Cliente final (link `/agendar/<slug>`), que pode ver o status errado do sinal.
- Profissionais de outras empresas (recebem e-mail de agendamento que não é deles, no caso do IDOR).

## Critérios de aceite

| # | Critério | Como testar | Estado |
|---|----------|-------------|--------|
| 1 | `POST /api/appointments/:professionalId` com um profissional de outra empresa responde 404 e não grava nada. | Unitário `appointments.service.spec` + chamada local com duas empresas. | Feito na branch (local 404; profissional da própria empresa continua 201) |
| 2 | Salvar profissional sem telefone ou sem e-mail funciona (campos `''` viram `null`); dois profissionais sem telefone na mesma empresa não colidem no índice único. | Unitários do DTO e do service + PATCH local igual ao da tela → 200. | Feito na branch |
| 3 | Desfazer uma falta (Faltou → Confirmado/Agendado/Realizado) volta o sinal para `pago`; um cancelamento posterior segue a regra normal de devolução. | e2e `public-booking` (novo passo). | Feito na branch |
| 4 | E-mails (lembretes e confirmações) saem em produção. | Histórico de Lembretes sem "Falhou"; e-mail de teste chega. | **Config do dono**: credenciais SMTP no servidor. Sem código. |
| 5 | O painel não mostra erro técnico de envio ("Missing credentials for "PLAIN"") ao dono; mostra algo como "E-mail não configurado no servidor". | Histórico de Lembretes. | Pendente (P) |
| 6 | Não é possível marcar "Realizado" ou "Faltou" antes do horário de início do atendimento (ou, se o dono preferir, pede confirmação). | Unitário no `updateStatus` + tela. | Pendente — **decisão do dono**: bloquear ou só confirmar (P) |
| 7 | Em "Agendamento online", ao salvar com erro, a mensagem fica visível e o foco vai até ela (hoje ela aparece 1.352 px acima, fora da tela). | Tela. | Pendente (P) |
| 8 | Ligar o link público sem nenhum serviço visível ou sem profissional com expediente mostra um aviso ("seus clientes vão ver uma lista vazia"). | Tela. | Pendente (P) |
| 9 | Mensagem da API "Já existe um cliente…" com acento correto. | Unitários de clientes. | Feito na branch |
| 10 | CPF do cliente valida dígito verificador (como o cadastro da empresa já faz com `@IsTaxId`). | Unitário do `ClientDto`. | Pendente (P) |
| 11 | Integração Caixa: aceitar só `https` e recusar hosts internos (localhost, IPs privados, link-local) e não devolver o erro bruto de rede ao usuário. | Unitário do DTO/serviço. | Pendente (M) |
| 12 | Swagger (`/api/docs`, `/api/docs-json`) desligado em produção. | `curl` → 404. | Pendente (P) — **decisão do dono** (pode ser usado por integrador) |
| 13 | Chave Pix pode ser removida no painel (hoje só pode ser trocada). | Tela + API. | Pendente (P) |

Fora do escopo (registrado, baixa prioridade): o agendamento público com um telefone já cadastrado usa o cadastro
antigo e descarta o nome digitado (sugestão: guardar o nome digitado nas observações quando for diferente); erro de
hidratação React #418 no painel; link "Entrar" do cadastro com 41 px de largura; o cabeçalho da tela do cliente
continua "falta o sinal" depois de "Já paguei".

## Riscos

- Item 3 segue o critério que já existia para "Realizado": uma retenção manual (`deposit/resolve`) num agendamento
  não cancelado também volta para `pago` se o status mudar. Hoje isso já acontecia com "Realizado".
- Itens 1–3 mudam a API; o deploy é o push na `main` (o CI faz backup e migrações). Nenhum dos três tem migração.
