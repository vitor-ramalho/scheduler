# PRD — Novo visual fora da área logada (landing, acesso, onboarding, backoffice)
Status: approved (2026-12-18) · Stakeholder: Vitor · Date: 2026-12-18

## Problem / why
A fase 1 (`ui-ux-overhaul`) redesenha só a área logada. Landing, login/cadastro, onboarding/checkout e
backoffice continuam no visual antigo (teal-600 com contraste reprovado, textos misturados em inglês,
sem estados padronizados). O primeiro contato do cliente com o produto é justamente aí.

## Users & job-to-be-done
- **Visitante:** entender em segundos o que o produto faz e começar o teste.
- **Novo cliente:** criar conta, configurar a clínica e pagar sem travar.
- **Admin da plataforma:** gerir organizações no backoffice com o mesmo conforto da área logada.

## Scope
- In: landing (`/`), entrar (`/sign-in`), cadastro (`/sign-up`), onboarding e checkout, página de
  organização desativada, backoffice (`/backoffice`) — tudo com os tokens e componentes da fase 1.
  Navegação do backoffice com o mesmo shell (sidebar/header) da área logada.
- Out: mudar planos/preços ou o fluxo de pagamento do Stripe; novas funções no backoffice; blog/SEO
  além do básico (título e descrição por página).

## Acceptance criteria
1. Given qualquer dessas páginas, then usam só os componentes `components/ui/*` e os tokens (nenhum
   `teal-600` restante; contraste de texto ≥ 4.5:1).
2. Given qualquer dessas páginas, then nenhum texto fixo em inglês (tudo via i18n, pt-BR padrão).
3. Given login/cadastro com erro (senha errada, e-mail já usado, rede), then a mensagem aparece junto
   do campo ou num aviso claro — nunca só no console.
4. Given o onboarding, then o usuário vê em que passo está e quantos faltam, e pode voltar sem perder
   o que digitou.
5. Given 375 px de largura, then nenhuma dessas páginas tem rolagem horizontal.
6. Given o backoffice, then lista de organizações tem busca, estados (carregando/vazio/erro) e
   confirmação antes de desativar uma organização.
7. Given o gate de design, then cada página tem os estados aprovados no protótipo antes do build.

## Success signal
Qualitativo: o Stakeholder aprova a landing e o fluxo de cadastro na galeria de capturas (sem medição nesta fase).

## Decisions (gate 2026-12-18)
1. Não há textos nem prints: **criar a landing a partir do estilo atual da fase 1** (tokens, Inter,
   teal), com copy escrita a partir do que o produto faz de verdade (sem números ou depoimentos
   inventados). Prints da landing = capturas reais do app com dados de exemplo.
2. **Sem medição** de conversão nesta fase; sinal de sucesso fica qualitativo (aprovação do Stakeholder).
3. Protótipo pelo agente frontend, aprovado via galeria de capturas antes do build final.

## Decisions (gate 2026-12-19)
4. Contrato `./contract/` **aprovado** com as recomendações (busca do backoffice no cliente).
5. **Sem onboarding automático nem pagamento** (igual ao stock-control): cadastro cria a clínica
   **desativada** e não loga; a tela mostra "cadastro recebido, aguardando liberação". Login de clínica
   não liberada é recusado com mensagem clara. O admin da plataforma libera no backoffice.
   Todo código de pagamento sai (Stripe, CheckoutPage, OnboardingPage, planStore, sobras de `plan` nos DTOs,
   `ABACATE_PAY_SECRET_KEY`).
6. E-mail de suporte ainda não existe: fica numa constante única, vazia por enquanto; as telas escondem o
   contato enquanto ela estiver vazia.
