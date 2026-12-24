# TECHPLAN — Pendências da auditoria de lançamento

| # | Tarefa | Onde | Teste |
|---|--------|------|-------|
| 1 | Server page busca o perfil (`no-store`); 404 da API → `notFound()`; `not-found.tsx` do segmento reutiliza `NotFound` do `BookingFlow`, agora com orientação + botão "Ir para o início". Erro de rede/5xx segue para o client (estado "error"). | `client/src/app/agendar/[slug]/{page,not-found}.tsx`, `BookingFlow.tsx` | `curl -o /dev/null -w %{http_code}` = 404 local e prod |
| 2 | `isValidTaxId` (CPF 11 / CNPJ 14, dígitos verificadores, rejeita repetidos) + decorator `@IsTaxId` no `RegisterDto`. Cópia do algoritmo no client (`lib/tax-id.ts`), usada no `validate()` do cadastro. | `api/src/common/tax-id.ts` (+spec), `register.dto.ts`, `client/src/lib/tax-id.ts`, `sign-up/page.tsx` | jest `tax-id.spec.ts`; POST register com "123" → 400 |
| 3 | Depois do submit com erro, `document.getElementById(primeiro campo)?.focus()` (ordem = ordem do formulário). | sign-up, sign-in, `BookingFlow` | manual: `document.activeElement.id` |
| 4 | `Field` e botões de formulário `h-12`; header da landing `min-h-12`; links de texto (rodapés) `inline-flex min-h-12 items-center`; voltar do `/agendar` `size-12`. | `form-bits.tsx`, `auth-shell.tsx`, `page.tsx`, sign-in/up, not-found, `BookingFlow` | script de medição em 390 px |
| 5 | `config/support.ts`: `SALES_WHATSAPP_URL`, `PRIVACY_URL`, `TERMS_URL`. Rodapé da landing, "Cadastro recebido", rodapé do cadastro, passo de dados do `/agendar`. | `support.ts`, `page.tsx`, `sign-up/page.tsx`, `BookingFlow.tsx`, `locales/*.json` | links no HTML |

Validação: `api` jest; `client` `tsc --noEmit`, `next lint`, `next build`; navegação local em 390 px.
