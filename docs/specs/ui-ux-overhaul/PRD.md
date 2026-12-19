# PRD — Revisão de UI/UX do app (área logada)
Status: approved (2026-12-18) · Stakeholder: Vitor · Date: 2026-12-18

## Problem / why
A interface atual é "primitiva": a navegação lateral é uma lista crua de links sem indicação de página ativa
(e Clientes/Profissionais usam o mesmo ícone), o header não leva a lugar nenhum útil, telas como Lembretes
são placeholders ("View and manage appointment reminders."), e não há padrão consistente de estados
(carregando / vazio / erro), busca ou atalhos. O resultado: achar as coisas exige esforço e usar o produto
não dá prazer. Objetivo: um app que seja **fácil, agradável e onde tudo se encontra rápido**.

## Users & job-to-be-done
- **Dono / recepção da clínica (usuário principal):** abrir o app e, em segundos, ver o dia, marcar /
  remarcar um agendamento, achar um cliente ou profissional.
- **Profissional:** ver a própria agenda do dia/semana sem ruído.
- **Admin (backoffice):** gerir organizações — fora do foco desta fase (ver Non-goals).

## Scope
- In (fase 1 — área logada `/dashboard/*`):
  - **Shell do app:** sidebar com página ativa destacada, ícones distintos, recolhível no desktop e
    drawer acessível no mobile; header com título da página, busca global e menu do usuário.
  - **Busca global / command palette** (`Ctrl/⌘+K`): achar cliente, profissional e navegar para qualquer
    página.
  - **Ação primária sempre à mão:** "Novo agendamento" acessível de qualquer tela do dashboard.
  - **Telas redesenhadas:** Visão geral (dashboard), Agenda (dia/semana/mês), Clientes, Profissionais,
    modais de criar/editar agendamento.
  - **Estados padronizados** em toda tela de dados: carregando (skeleton), vazio (com CTA), erro (com
    "tentar novamente"), sucesso via toast.
  - **Design system leve** sobre o que já existe (`components/ui/*`, Tailwind v4, Radix, lucide): tokens de
    cor/tipografia/espaçamento, uma única forma de botão, input, card, tabela, modal.
  - **Lembretes:** remover da navegação o placeholder ou transformá-lo em tela real — decisão do Stakeholder.
- Out (non-goals):
  - Mudanças de backend/API ou de regras de negócio (só consome o que já existe).
  - Landing page, sign-in/sign-up, onboarding/checkout e backoffice (candidatos à fase 2).
  - Dark mode, novos idiomas, app mobile nativo.
  - Funcionalidades novas além de busca/atalhos (ex.: relatórios novos, integrações).
  - Trocar de stack/lib de UI ou adicionar uma biblioteca de componentes inteira.

## Acceptance criteria
1. Given qualquer página do dashboard, when ela carrega, then o item correspondente da sidebar aparece
   destacado e o header mostra o título da página.
2. Given a sidebar, then cada item tem ícone distinto e rótulo traduzido (sem textos hardcoded em inglês
   na área logada).
3. Given tela ≥ 1024px, when o usuário recolhe a sidebar, then ela vira só ícones (com tooltip) e a
   preferência persiste após recarregar.
4. Given tela < 768px, when o usuário abre o menu, then a navegação abre como drawer, fecha com Esc /
   clique fora / ao navegar, e nenhuma tela do dashboard tem scroll horizontal em 375px de largura.
5. Given qualquer tela do dashboard, when o usuário pressiona `Ctrl/⌘+K`, then abre a busca; ao digitar
   parte do nome de um cliente ou profissional existente, ele aparece na lista e Enter leva até ele;
   digitar o nome de uma página (ex. "Agenda") navega até ela.
6. Given qualquer tela do dashboard, then "Novo agendamento" é acionável em no máximo 1 clique.
7. Given uma tela de dados (Visão geral, Agenda, Clientes, Profissionais), when os dados estão
   carregando / a lista está vazia / a requisição falha, then aparece respectivamente skeleton / estado
   vazio com CTA / mensagem de erro com botão "tentar novamente" — nunca tela em branco ou spinner solto.
8. Given criar, editar ou excluir um agendamento, cliente ou profissional, then o resultado aparece em um
   toast, e excluir sempre pede confirmação.
9. Given a Agenda, when o usuário alterna entre dia/semana/mês e navega datas, then há botão "Hoje", o
   dia atual é destacado e clicar num horário vazio abre "Novo agendamento" com data/hora preenchidas.
10. Given a lista de Clientes, then há busca por nome/telefone/identificador que filtra enquanto digita.
11. Given toda a área logada, then todo controle interativo é alcançável por teclado com foco visível, e
    textos/ícones têm contraste ≥ WCAG AA (4.5:1 para texto).
12. Given os componentes em `components/ui/*`, then toda tela redesenhada usa esses componentes (nada de
    `<button>`/`<input>` estilizados à mão por tela).
13. Given o Stakeholder no gate de design, then cada tela acima tem seus estados aprovados (capturas)
    antes de ser construída, e as capturas finais batem com o aprovado.

## Success signal
- O Stakeholder (e 1–2 usuários reais, se possível) consegue, sem ajuda: achar um cliente, criar um
  agendamento e remarcar outro — cada tarefa em < 30 s.
- Feedback qualitativo: "fácil" e "bonito" em vez de "primitivo".

## Decisions (gate 2026-12-18)
1. Direção visual: **manter teal** como cor da marca.
2. Lembretes: **esconder** (remover a rota placeholder).
3. Fase 2: não respondido — assumido **só área logada agora**.
4. Ferramenta de design: Figma pedido; sem conector Figma → **protótipo HTML (artifact)**, ver TECHPLAN.
