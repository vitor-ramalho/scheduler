# Tech plan — Revisão de UI/UX da área logada   (← PRD: ./PRD.md)

## Approach
Evoluir o que existe, não reescrever. Stack fica: Next 15 + Tailwind v4 + Radix + lucide + next-intl +
zustand. **Nenhuma lib nova de runtime.** Ordem: contrato de design aprovado → fundação (tokens, toast,
componentes de estado) → shell (sidebar/header/ação global) → busca → telas → varredura de i18n/a11y.

Decisões:
- **Design-gate por protótipo HTML** (artifact privado, link no navegador), não Figma — não há conector
  Figma nesta sessão. O HTML aprovado vira o contrato que o frontend reproduz (HTML-to-HTML).
- **Cor da marca: teal**, mas texto/botão primário em `teal-700` (#0f766e, ~5.5:1 no branco). O `teal-600`
  atual dá ~3.7:1 e **reprova WCAG AA** para texto (PRD #11).
- **Toast: padronizar em `react-hot-toast`** (já montado em `app/layout.tsx`). Achado: o toast Radix
  (`components/ui/use-toast.ts`) é chamado em Clientes e no modal de agendamento, mas o `<Toaster>` dele
  **nunca é montado** → esses toasts hoje não aparecem. Migrar 2 chamadores e apagar o Radix toast.
- **Busca Ctrl/⌘+K** sobre o `Dialog` Radix existente + `Input`, filtrando em memória páginas, clientes
  (`fetchClients`) e profissionais (`professionalStore`) carregados ao abrir. Rejeitado: `cmdk` (dep nova
  para ~100 linhas). `shortcut:` filtro no cliente — trocar por endpoint de busca quando a base passar de
  alguns milhares de clientes.
- **"Novo agendamento" global:** estado de abertura num store zustand pequeno (padrão do projeto);
  `CreateAppointmentModal` ganha props opcionais `initialStart` / `initialProfessionalId`.
- **Lembretes:** já não aparece na sidebar; apagar a rota placeholder `app/dashboard/reminders`.
- **Verificação:** o client não tem testes. Adicionar **Playwright só como devDependency** (harness de
  capturas + checks de comportamento), com a API mockada via `page.route` — não depende de backend nem
  dados reais. Aprovado pelo Stakeholder em 2026-12-18.

## Impact map
- Files/modules touched:
  - Fundação: `src/app/globals.css` (tokens; hoje força Arial e tem dark-mode pela metade),
    `src/app/layout.tsx`, `src/components/ui/*` (button/input/card/skeleton ajustes; apagar
    `toast.tsx`, `toaster.tsx`, `use-toast.ts`), novos `src/components/ui/{page-header,empty-state,error-state}.tsx`.
  - Shell: `src/app/dashboard/layout.tsx`, `src/components/ui/sidebar.tsx`, `src/components/ui/header.tsx`
    (trocar dropdown caseiro pelo `dropdown-menu` Radix), novo `src/components/command-palette.tsx`,
    novo `src/store/uiStore.ts` (sidebar recolhida + modal de agendamento).
  - Telas: `src/app/dashboard/page.tsx` + `src/components/dashboard/*`, `src/app/dashboard/calendar/components/*`,
    `src/components/modals/{CreateAppointmentModal,EventActionsModal}.tsx`,
    `src/app/dashboard/clients/page.tsx`, `src/components/list/List.tsx`,
    `src/app/dashboard/professionals/components/*`.
  - Remover: `src/app/dashboard/reminders/`. Código morto a checar: `components/dashboard-navbar.tsx`.
  - i18n: `locales/pt-BR.json`, `locales/en-US.json`.
- Data / contract changes: nenhuma. Zero mudança de API.
- Architecture note: registrar em `CLAUDE.md` (bloco project-specific) os helpers de reuso:
  `PageHeader`, `EmptyState`, `ErrorState`, `Skeleton`, `uiStore`, `toast` de `react-hot-toast`.

## Test strategy
- Gate de qualidade por task: `cd client && npm run lint && npm run build` verdes.
- Playwright (`client/e2e/`), API mockada, viewports 1280 e 375:
  - **Comportamento** (asserts): página ativa na sidebar, colapso persiste após reload, drawer mobile,
    Ctrl+K acha cliente/profissional/página, "Novo agendamento" 1 clique, estados loading/vazio/erro,
    `scrollWidth <= clientWidth` em 375px.
  - **Capturas** por tela × estado → Stakeholder compara com o protótipo aprovado → viram baselines
    (`toHaveScreenshot`) para guardar contra regressão.
- Contraste: garantido pelos tokens (verificado na T1); foco visível checado manualmente no QA via teclado.

## Task breakdown
| # | Task | Size | Owner | Acceptance test |
|---|---|---|---|---|
| 0 | Protótipo HTML do contrato: shell (desktop/recolhido/mobile), busca, Visão geral, Agenda (dia/semana/mês), Clientes, Profissionais, modal de agendamento — cada um com loading/vazio/erro/preenchido | self | orchestrator (design) | **Gate humano:** Stakeholder aprova o artifact |
| 1 | Tokens em `globals.css` (teal-700 primário, neutros, raio, sombra, fonte Geist), remover dark-mode parcial e Arial; ajustar variantes de `Button`/`Input`/`Card` | jr | frontend | build verde; primário ≥ 4.5:1 (calculado e anotado no PR) |
| 2 | Padronizar toast em `react-hot-toast`: migrar Clientes + CreateAppointmentModal, apagar Radix toast | jr | frontend | `grep use-toast src` vazio; e2e: criar cliente mostra toast (PRD #8) |
| 3 | `PageHeader`, `EmptyState` (com CTA), `ErrorState` (com retry) usando `Skeleton` existente | jr | frontend | renderizados numa tela; e2e de estados na T7 |
| 4 | Shell: sidebar (ativo, ícones distintos, recolher com persistência, drawer via `sheet.tsx`), header (título da página + `DropdownMenu` Radix + botão "Novo agendamento"), `uiStore`, modal de agendamento global; apagar `reminders/` | sr | frontend | e2e PRD #1, #3, #4, #6 |
| 5 | Busca Ctrl/⌘+K (`command-palette.tsx`): páginas + clientes + profissionais, setas/Enter/Esc | sr | frontend | e2e PRD #5 |
| 6 | Visão geral redesenhada ao contrato, com estados por bloco (não mais tela inteira em spinner) | jr | frontend | e2e PRD #7 (Visão geral) + capturas |
| 7 | Agenda: botão "Hoje", destaque do dia, clicar horário vazio abre modal preenchido (`initialStart`/`initialProfessionalId`), horários em pt-BR, estados, tirar `console.log` | sr | frontend | e2e PRD #9 + #7 (Agenda) |
| 8 | Clientes: busca nome/telefone/identificador ao digitar, estados, confirmação de exclusão, i18n; corrigir reset do form que perde `identifier` | jr | frontend | e2e PRD #10, #8 + #7 (Clientes) |
| 9 | Profissionais: estados, componentes `ui/*`, confirmação de exclusão | jr | frontend | e2e PRD #7, #8 (Profissionais) |
| 10 | Varredura i18n + a11y da área logada: textos fixos ("Logout", "Dashboard", "Failed to fetch…"), `aria-label` em botões só-ícone, foco visível, `<button>`/`<input>` soltos → `ui/*` | jr | frontend | `grep` de strings EN vazio na área logada; navegação só teclado OK (PRD #2, #11, #12) |
| 11 | Harness Playwright: config, mocks de API, specs de comportamento, capturas por estado | sr | frontend | `npx playwright test` verde; galeria de capturas para o gate final (PRD #13) |
| 12 | Modal "Novo agendamento" no contrato: formulário único (busca de cliente por nome/telefone/CPF + "Cliente novo" inline), chips de profissional com cor, data/hora, "horários livres" calculados no front, duração segmentada, resumo + Agendar; estados erro de validação/conflito e salvando. EventActionsModal ganha DialogTitle. (lacuna do plano original, adicionada 2026-12-18) | sr | frontend | e2e: criar com cliente existente e com cliente novo; prefill vindo da Agenda visível; horários livres excluem ocupados |

Ordem: 0 → (1, 2, 3, 11 em paralelo) → 4 → 5 → (6, 7, 8, 9) → 10. A T11 começa cedo e cada task de tela
adiciona seus specs.

## Risks / rollout
- **Calendário é o ponto mais frágil** (3 views + modal de 400 linhas, sem testes). T7 não reescreve as
  views; só adiciona interação e estilo.
- **Mocks divergirem da API real** → fazer um smoke manual com backend local antes do sign-off.
- **Escopo visual escorrega** ("já que estamos aqui…" na landing/backoffice): fora do PRD, vai pra fase 2.
- Branch `feat/ui-ux-overhaul`, 1 commit por task, merge único após o sign-off final. O
  `client/src/services/clientService.ts` modificado e não commitado na `main` precisa ser resolvido
  (commit ou stash) antes de criar a branch.

## Resume point
- 2026-12-18: PRD aprovado; Playwright aprovado; `clientService.ts` guardado em `git stash` na `main`;
  branch `feat/ui-ux-overhaul` criada.
- T0 entregue para o gate: https://claude.ai/artifact/KY93zkCDk5s1cmkEChz9yL (canvas privado).
  Próximo passo: Stakeholder aprova (ou faz uma rodada consolidada de correções) → T1/T2/T3/T11.
- Pontos em aberto do protótipo: "horários livres" no modal são calculados no front a partir da agenda
  carregada (sem endpoint novo); bloco "Recentes" da Visão geral foi substituído por "Próximos de hoje".
- 2026-12-18 (cont.): T1–T4 built and reviewed (lint + build green), **not committed**: the commit hook runs
  `npm test` at the repo root (no package.json there) and needs `SDLC_TEST_CMD` in `.claude/settings.json`;
  writing that file awaits the Stakeholder. Fixed during review: `bg-muted`/`bg-background` tokens
  (table hover, transparent sheet/alert-dialog), `html lang`, dark overlays. Not yet seen in a browser —
  T11 (Playwright with mocked API) is next and also covers the visual check of T1–T4.
- New PRDs in draft, awaiting gate: `../agendamento-completo/`, `../lembretes-whatsapp/`, `../ui-publico/`.
  First backend task before any of them: make the API jest suite green (10/17 suites fail in module setup today).
- 2026-12-18 (cont.): T1–T9 + T11 committed (HEAD a4c409b); suíte e2e 171 verde, 2x sem retries, contra build de produção. API jest 98/98. Gap found: no task covered the approved appointment modal → added T12. Order now: T12 → T10.
- 2026-12-19: T12 done — single-form appointment modal (client search/new client, pro chips, free slots computed client-side, duration, conflict check), EventActionsModal titled. e2e 199 passed / 0 failed --retries=0. Next: T10.
- 2026-12-19: T10 done — i18n/a11y sweep (dialog focus restore fix, store errors as codes, dead files removed, a11y + hard-coded-text e2e). e2e 208 passed / 0 failed. Phase 1 build complete → awaiting manual smoke vs real backend + Stakeholder sign-off.
