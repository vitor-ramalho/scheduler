# STATUS — Comissão por profissional   (← [PRD](./PRD.md) · [TECHPLAN](./TECHPLAN.md))
Branch `feat/comissao` (worktree `scheduler-comissao`, from main `858783d`) · 2026-12-23 · not pushed, not deployed.

## Amendment A1 (2026-12-23, branch `feat/agendador-paridade`) — comissão opcional + relatório de atendimentos
See [PRD § Amendment A1](./PRD.md#amendment-a1--comissão-opcional--atendimentos-por-profissional-2026-12-23).
- Migration `1768400000000-PerformanceReport`: `commission_settings.enabled` (default false) + `appointments.priceCents`
  + backfill of existing `realizado` rows from the **current** service price (approximation, see A1.5).
- API: `CommissionsService.assertEnabled` (409 `COMMISSION_DISABLED`) on every commission route except settings;
  ledger hooks no-op while off; `GET /api/performance` (`performance.ts` pure aggregation + `PerformanceService` SQL
  over appointments only). Price snapshot in `AppointmentsService.updateStatus`.
- Client: "Desempenho" page — default tab "Atendimentos" (`PerformanceTab`, `PerformanceTable`, CSV
  `buildPerformanceCsv`, print `imprimir?report=atendimentos`), switch card on top, commission tabs only when on.
- Demo seed turns the switch on (before setting rules) and the base seed's `realizado` row carries its price.
- Executed 2026-12-23: API unit **50 suites, 380/380**; API e2e **55/56** (only the known `AppController GET /`);
  new `performance.e2e-spec.ts` 3/3 (OFF: no entry + 409s + report counts with price; OFF→ON no backfill, ON creates
  entries, OFF again freezes the ledger; tenant isolation); client lint clean; Playwright **614 passed, 6 failed (the
  known clients.spec ×2 + professional-hours ×1, each ×2 viewports), 50 skipped**; `comissoes.spec` 13×2 green.
- Flaky hunt: public-booking + commissions looped 10× → 4 failing runs. Root causes: (1) the anonymize test asserted
  `phone` had no 8 consecutive digits, but the anonymized phone is `removido-<uuid>` and a uuid has 8 digits in a row
  ~5% of the time → now asserts the exact value; (2) the last 3 runs had 22 failures in `commissions.e2e` — they ran
  while I had already added the `enabled` entity column but not yet run its migration (ts-jest reads live sources), so
  every settings query failed; self-inflicted, not reproduced afterwards. After the fix: 37 runs of the suites (plus the
  new one) → 36 green, 1 isolated `404` on the first status PATCH in `performance.e2e` that did not reproduce in 27
  more runs; the helper now prints the response body if it happens again.

## Resume point
Built: API, migration, seed, client UI. Waiting for the Stakeholder to sign off. Next step: merge after the link/sinal
branch. Expect conflicts only in `appointments.service.ts` (one `reconcile` call in `updateStatus`, one in
`updateDetails`), the sidebar `NAV` and the `Shell.nav` locale keys.

## Verified (executed on 2026-12-23)
| What | Result |
|---|---|
| API unit (`cd api && npx jest`) | 44 suites, **345 passed** (baseline main: 331). New: commission logic 6, DTO/roles 4, module wiring 1, appointments hooks 3 |
| API e2e, real Postgres `scheduler_comissao` (`npx jest --config ./test/jest-e2e.json`) | **38/39 passed**. The 1 failure is `app.e2e-spec.ts` `GET /` → 404. Pre-existing: there is no `GET /` route on main and this branch does not touch it. `commissions.e2e-spec.ts`: **11/11** |
| Migration `1768300000000-Commissions` | run → revert → run on `scheduler_comissao`, all clean |
| API build (`npm run build`) | OK; `dist/main.js` layout unchanged (`scripts/` excluded from the build) |
| Client lint / build | `next lint`: no warnings. `next build`: OK |
| Client Playwright (mocked API, desktop + mobile) | **394 passed, 6 failed, 46 skipped**. All 6 failures are 3 pre-existing tests × 2 projects: `clients.spec.ts:128`, `clients.spec.ts:143`, `professional-hours.spec.ts:58`. They fail the same way on a clean `origin/main` checkout (I checked in a temporary worktree). `comissoes.spec.ts`: 11 tests × 2 projects, all green. `shell.spec.ts` was updated for the new menu entry |
| Real-stack smoke (API :4020 + client :4021 + seeded DB) | Checked with curl: admin statement totals; staff gets 403 on statement/rules/settings/closings; unauthenticated 401; bad date 400; percent 101 → 400; unknown professional 404; adjustment reason too short → 400; `PATCH status realizado` twice gives +1 entry; `cancelado` gives a reversal. A Playwright run against the real servers: admin logs in → Comissões → previous month → Diego → Marcar pago → "Pago" took **426 ms** of automated clicks (AC22). Staff has no menu entry and sees the admin-only notice. Screenshots looked correct |
| Seed check | For each professional and month, statement totals match an independent SQL recomputation from the `realizado` appointments (the one difference is the post-payment reversal, as designed). Running the seed twice does not duplicate data |

### Acceptance criteria → evidence
AC1 DTO spec + e2e rules · AC2 logic + e2e snapshot · AC3 roles metadata spec + smoke 403 · AC4/AC25 e2e
isolation (every service entry point, org A × org B) · AC5/6 e2e (5 concurrent `realizado` → 1 entry) · AC7/8/14 e2e
reversal/re-creation/snapshot · AC9/10 e2e · AC11 e2e + UI "Sem preço" · AC12 unit + e2e · AC13 logic spec · AC15
DTO + e2e + UI dialog · AC16 Playwright (periods, statuses, totals) · AC17 e2e statement totals + seed SQL check · AC18/19
e2e closing lock + reversal after payment · AC20 e2e (2 concurrent "mark paid" → 1 closing, 409) · AC21 Playwright CSV +
print page · AC22 real-stack run, 426 ms · AC23/24 e2e (setting off = no-op; on + no deposits = nothing; hook makes
1 idempotent entry; another org's appointment = no-op) · AC26 e2e (deleting the appointment keeps the snapshot).

## Not verified / known gaps
- **CSV opened in Excel/Google Sheets**: not checked. The format is `;`-separated with a UTF-8 BOM and decimal comma,
  and is only checked by parsing it in Playwright. **PDF**: only the print-media render was checked; I did not
  print to paper or save a PDF.
- **A human completing AC22 in under a minute**: only the automated flow was timed.
- **Gaps against the TECHPLAN state matrix** (flagged here, not improvised further):
  1. The "Sinal retido" settings card has no loading or error state. It stays hidden until its GET succeeds.
  2. The print page has loading and error states; neither is in the matrix.
  3. Closing a period does not show the closing's own late entries separately; they are only flagged in the
     statement before payment.
- **Commission write is not atomic with the status save** (deliberate, see TECHPLAN "As built"). If the ledger write
  fails, the status stays saved and the request returns 500. Re-sending the same status heals it.
- **Narrow race**: a reversal committing *during* a concurrent "mark paid" can lock the original but leave its reversal
  open, dated in the paid period. It then shows as a late entry and is deducted in the next closing. The money stays
  correct overall; this is not covered by a test.
- **Counts across periods**: the statement's "Atendimentos" is servico − estorno within the window, so a reversal
  dated in a later period lowers the later period's count.
- **Lint**: the new files are clean. `api/scripts/seed-comissao-demo.ts` keeps the repo-wide `bcrypt` no-types lint
  error (`@types/bcrypt` is not installed; I did not add a dependency). The repo already has lint errors in
  untouched files (e.g. `src/appointments`, `src/auth`).
- **Flaky**: the parallel API e2e run failed once in `reminders.e2e-spec.ts`. Separately, the first parallel run
  (before the fix commits) had 3 failed suites. I did not capture the details of either, and neither reproduced in
  6 later full runs. Reminders alone: 9/9.
- **History**: commit `f0f7d93` does not compile on its own (it imports `CommissionsModule`, added in the next
  commit). The branch head is fine.
- `int` cents cap a single amount at about R$ 21 million.

## Incident during development (resolved)
`npm run migration:*` uses `src/config/typeorm.config.ts`, which reads **`DB_HOST/DB_PORT/DB_NAME…`, not
`DATABASE_URL`**. Its defaults are localhost:5432 / `scheduler` (the `scheduler-db` container). My first runs went
there by mistake and applied `ServicePrice`, `OsIntegration` and `Commissions`. I restored that DB right away: the
three migrations were reverted, the `migrations` table ends at `WhatsappConversations1766200000006` again, and the
`services`, `os_deliveries` and `organization_integrations` tables were empty before the revert, so no data was lost.
After that I only used `scheduler_comissao` (localhost:55432).

## How to run locally
Postgres: container `softv-caixa-servicos-db` (localhost:55432). `api/.env` `DATABASE_URL` → `scheduler_comissao`.
```sh
# API on :4020 (runs pending migrations itself at startup, via DATABASE_URL)
cd api && npm ci && npm run build && PORT=4020 REMINDERS_DISABLED=true node dist/main.js
#   (dev alternative: PORT=4020 npm run start:dev)
# Demo data: recreates "Barbearia Exemplo" (localhost-only guard), safe to repeat
cd api && npm run seed:demo   # after the merge: link/deposit seed + this commission seed, one org
# Client on :4021 (the API URL is baked in at build time)
cd client && npm ci && NEXT_PUBLIC_API_URL=http://localhost:4020 npm run build && npx next start -p 4021
```
Open http://localhost:4021/sign-in → menu **Comissões**.
- Admin: `dono@barbearia-exemplo.test`. Staff: `recepcao@barbearia-exemplo.test`. The local passwords are in
  `api/scripts/seed-demo.ts` (unified after the merge with the link/deposit branch).
- To run the TypeORM CLI against this DB, export `DB_HOST=localhost DB_PORT=55432 DB_NAME=scheduler_comissao`
  (plus user and password) first. Without them it targets `scheduler` on :5432.
- Client Playwright expects the API at `:3020` (mocked). Build with `NEXT_PUBLIC_API_URL=http://localhost:3020`,
  then `npx playwright test --grep-invert @gallery`. If the webServer build times out (300 s), build first and run
  `npx next start -p 3001` yourself; the config reuses it.

Seed contents:
- 3 professionals: Carlos 40% (Barba 50%), Diego 35% (Corte degradê 45.5%), Rafael 30%.
- 5 services, one of them unpriced.
- 8 clients and 30 appointments over last month and this month with mixed statuses.
- Carlos's last month is already paid; one of his paid appointments was later marked `faltou`, so there is a reversal
  this month.
- Two adjustments: Diego +R$ 50, Rafael −R$ 15.
