# Tech plan — Telas públicas   (← PRD: ./PRD.md, contrato: ./contract/)

## Tasks
| # | Task | Size | Owner | Acceptance test |
|---|---|---|---|---|
| P1 | API: cadastro sem login (clínica desativada, resposta `status: 'pending_activation'`, sem tokens); login de clínica não liberada → 403 `code: 'ORGANIZATION_INACTIVE'` (admin da plataforma passa); erro de e-mail já usado → `code: 'EMAIL_IN_USE'`, nome de clínica → `ORGANIZATION_NAME_IN_USE`; tirar `plan/planId` dos DTOs/interfaces e `ABACATE_PAY_SECRET_KEY` de compose/env | jr | backend | jest verde com os casos novos |
| F3 | Client: landing, Entrar, Criar conta (+ tela "cadastro recebido"), organização desativada, backoffice conforme contrato; remover Stripe/Checkout/Onboarding/planStore e deps; constante de suporte | sr | frontend | lint + build + Playwright `--retries=0` 2x; galeria |

Ordem: P1 em paralelo com F1 (agendamento-completo); F3 depois de F1 (um escritor em `client/`).

## Resume point
- 2026-12-19: gate aprovado; P1 disparado.
