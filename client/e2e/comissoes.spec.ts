import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";
import { commissionClosings, commissionStatement, performanceReport } from "./mocks";

const API = (p: string) => new RegExp(`localhost:3020/api/commissions/${p}`);
// The page opens on "Atendimentos"; the commission tabs exist because the filled mock has the switch on.
const openClosing = async (page: Page) => {
  await page.goto("/dashboard/comissoes");
  await page.getByRole("tab", { name: "Fechamento" }).click();
};

test("report (default tab): counts, revenue, unpriced flag and drill-down, no ledger call", async ({ page, hits }) => {
  await page.goto("/dashboard/comissoes");
  await expect(page.getByRole("tab", { name: "Atendimentos" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("switch", { name: "Usar comissão" })).toHaveAttribute("aria-checked", "true");
  const carla = page.locator('tr[data-professional="Dra. Carla Mendes"]');
  await expect(carla).toContainText("R$ 301,00");
  await expect(carla).toContainText("R$ 150,50");
  await expect(carla).toContainText("1 sem preço");
  await expect(page.getByTestId("revenue-total")).toContainText("R$ 381,00");
  await page.getByRole("button", { name: "Ver atendimentos de Dra. Carla Mendes" }).click();
  await expect(page.locator("tr[data-status]")).toHaveCount(5);
  await expect(page.locator('tr[data-status="realizado"]').nth(2)).toContainText("Sem preço");
  await expect(page.locator('tr[data-status="faltou"]')).toContainText("Faltou");
  expect(hits["commissions/statement"]).toBeUndefined();
});

test("report CSV + print: one row per appointment, totals that match the screen", async ({ page }) => {
  const queries: string[] = [];
  await page.route(/localhost:3020\/api\/performance/, (r) => { queries.push(new URL(r.request().url()).search); return r.fallback(); });
  await page.goto("/dashboard/comissoes");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Exportar CSV" }).click()]);
  expect(download.suggestedFilename()).toBe("atendimentos_2026-12-01_2026-12-31.csv");
  const csv = readFileSync((await download.path())!, "utf8").replace(/^\uFEFF/, "").trim().split("\r\n");
  const appts = performanceReport.professionals.flatMap((p) => p.appointments);
  expect(csv).toHaveLength(1 + appts.length + 2 + 1);
  expect(csv[0]).toBe("Data;Profissional;Serviço;Cliente;Situação;Preço (R$)");
  expect(csv).toContain("TOTAL;Dra. Carla Mendes;;;3 realizados · 1 faltas · 1 cancelados;301,00");
  expect(csv.at(-1)).toBe("TOTAL;;;;4 realizados · 1 faltas · 1 cancelados;381,00");
  expect(csv.filter((l) => l.endsWith(";Realizado;"))).toHaveLength(1); // the unpriced one
  expect(queries[0]).toBe("?from=2026-12-01&to=2026-12-31");
  await expect(page.getByRole("link", { name: "Imprimir" })).toHaveAttribute("href", "/dashboard/comissoes/imprimir?report=atendimentos&from=2026-12-01&to=2026-12-31");

  await page.goto("/dashboard/comissoes/imprimir?report=atendimentos&from=2026-12-01&to=2026-12-31");
  await expect(page.getByRole("heading", { name: "Atendimentos por profissional" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rafael Costa" })).toBeVisible();
  await expect(page.locator("tr[data-status]")).toHaveCount(6);
});

test("closing: totals per professional, statuses, late flag and expanded entries", async ({ page }) => {
  await openClosing(page);
  await expect(page.getByRole("heading", { name: "Desempenho", level: 2 })).toBeVisible();
  await expect(page.getByText("01/12/2026 a 31/12/2026")).toBeVisible();

  const carla = page.locator('tr[data-professional="Dra. Carla Mendes"]');
  const rafael = page.locator('tr[data-professional="Rafael Costa"]');
  await expect(carla).toContainText("Pago");
  await expect(carla.getByRole("button", { name: "Marcar pago" })).toBeDisabled();
  await expect(rafael).toContainText("Aberto");
  await expect(rafael).toContainText("1 atrasado");
  await expect(rafael.getByTestId("to-pay")).toHaveText("R$ 40,15");
  await expect(rafael).toContainText("-R$ 5,00");
  await expect(page.getByTestId("to-pay-total")).toHaveText("R$ 40,15");

  await page.getByRole("button", { name: "Ver lançamentos de Rafael Costa" }).click();
  const lines = page.locator("tr[data-kind]");
  await expect(lines).toHaveCount(5);
  await expect(page.locator('tr[data-kind="estorno"]')).toContainText("-R$ 45,15");
  await expect(lines.nth(1)).toContainText("Estornado");
  await expect(lines.nth(0)).toContainText("Atrasado");
  await expect(lines.nth(3)).toContainText("Sem preço");
  await expect(page.locator('tr[data-kind="ajuste"]')).toContainText('Desconto; produto "X" · por Marina Alves');
});

test("period presets: week Mon–Sun, fortnight 16–end, arrows, request params", async ({ page }) => {
  const queries: string[] = [];
  await page.route(API("statement"), (r) => { queries.push(new URL(r.request().url()).search); return r.fallback(); });
  await openClosing(page);
  await page.getByRole("button", { name: "Semana", exact: true }).click();
  await expect(page.getByText("14/12/2026 a 20/12/2026")).toBeVisible();
  await page.getByRole("button", { name: "Próximo período" }).click();
  await expect(page.getByText("21/12/2026 a 27/12/2026")).toBeVisible();
  await page.getByRole("button", { name: "Quinzena" }).click();
  await expect(page.getByText("16/12/2026 a 31/12/2026")).toBeVisible();
  await page.getByRole("button", { name: "Período anterior" }).click();
  await expect(page.getByText("01/12/2026 a 15/12/2026")).toBeVisible();
  await expect.poll(() => queries.at(-1)).toBe("?from=2026-12-01&to=2026-12-15");
  expect(queries[0]).toBe("?from=2026-12-01&to=2026-12-31");
});

test("mark paid: sends the period, date and method; a 409 refreshes with a notice", async ({ page }) => {
  const bodies: unknown[] = [];
  let status = 201;
  await page.route(API("closings$"), (r) => {
    if (r.request().method() !== "POST") return r.fallback();
    bodies.push(r.request().postDataJSON());
    return r.fulfill({ status, json: status === 409 ? { code: "NOTHING_TO_CLOSE" } : { id: "cl2" } });
  });
  await openClosing(page);
  const rafael = page.locator('tr[data-professional="Rafael Costa"]');
  await rafael.getByRole("button", { name: "Marcar pago" }).click();
  const dialog = page.getByRole("dialog", { name: "Marcar Rafael Costa como pago" });
  await expect(dialog).toContainText("5 lançamentos em aberto até 31/12/2026. Total: R$ 40,15.");
  await dialog.getByLabel("Forma de pagamento").selectOption("dinheiro");
  await dialog.getByRole("button", { name: "Confirmar pagamento" }).click();
  await expect(page.getByText("Pagamento registrado")).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(bodies).toEqual([{ professionalId: "p2", from: "2026-12-01", to: "2026-12-31", paidAt: "2026-12-18", paymentMethod: "dinheiro" }]);

  status = 409;
  await rafael.getByRole("button", { name: "Marcar pago" }).click();
  await page.getByRole("button", { name: "Confirmar pagamento" }).click();
  await expect(page.getByText(/Não há mais lançamentos em aberto/)).toBeVisible();
});

test("adjustment: validates amount and reason, then posts a signed amount", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route(API("adjustments"), (r) => { bodies.push(r.request().postDataJSON()); return r.fulfill({ json: { id: "adj" } }); });
  await openClosing(page);
  await page.locator('tr[data-professional="Rafael Costa"]').getByRole("button", { name: "Ajuste" }).click();
  const dialog = page.getByRole("dialog", { name: "Ajuste para Rafael Costa" });
  await dialog.getByRole("button", { name: "Lançar ajuste" }).click();
  await expect(dialog.getByText("Informe um valor maior que zero, com até 2 casas.")).toBeVisible();
  await expect(dialog.getByText("Descreva o motivo (pelo menos 3 letras).")).toBeVisible();
  expect(bodies).toHaveLength(0);

  await dialog.getByLabel("Desconto (subtrai)").check();
  await dialog.getByLabel("Valor (R$)").fill("25,50");
  await dialog.getByLabel("Motivo").fill("  Produto retirado  ");
  await dialog.getByRole("button", { name: "Lançar ajuste" }).click();
  await expect(page.getByText("Ajuste lançado")).toBeVisible();
  expect(bodies).toEqual([{ professionalId: "p2", amountCents: -2550, reason: "Produto retirado" }]);
});

test("closing CSV export: one row per entry, totals that match the screen", async ({ page }) => {
  await openClosing(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Exportar CSV" }).click()]);
  expect(download.suggestedFilename()).toBe("comissoes_2026-12-01_2026-12-31.csv");
  const csv = readFileSync((await download.path())!, "utf8").replace(/^\uFEFF/, "").trim().split("\r\n");
  const entries = commissionStatement.professionals.flatMap((p) => p.entries);
  expect(csv).toHaveLength(1 + entries.length + 2 + 1); // header, entries, a total per professional, grand total
  expect(csv[0]).toBe("Data;Profissional;Tipo;Serviço;Cliente;Base (R$);%;Comissão (R$);Situação;Motivo");
  expect(csv).toContain("TOTAL;Dra. Carla Mendes;;;;;;60,20;;");
  expect(csv).toContain("TOTAL;Rafael Costa;;;;;;40,15;;");
  expect(csv.at(-1)).toBe("TOTAL;;;;;;;100,35;;");
  expect(csv.find((l) => l.includes(";Ajuste;"))).toContain(';"Desconto; produto ""X"""');
});

test("rules: validates percents and saves default + per-service override", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route(API("rules/p2"), (r) => {
    const body = r.request().postDataJSON();
    bodies.push(body);
    return r.fulfill({ json: { professionalId: "p2", professionalName: "Rafael Costa", ...body } });
  });
  await page.goto("/dashboard/comissoes");
  await page.getByRole("tab", { name: "Regras" }).click();
  const card = page.locator("form", { has: page.getByRole("heading", { name: "Rafael Costa" }) });
  await expect(card.getByText("Sem exceções: todos os serviços usam o percentual padrão.")).toBeVisible();
  await card.getByLabel("Percentual padrão (%)").fill("100,5");
  await card.getByRole("button", { name: "Salvar" }).click();
  await expect(card.getByText("Use um número de 0 a 100, com até 2 casas.")).toBeVisible();
  expect(bodies).toHaveLength(0);

  await card.getByLabel("Percentual padrão (%)").fill("33,33");
  await card.getByRole("button", { name: "Adicionar exceção" }).click();
  await card.getByRole("button", { name: "Salvar" }).click();
  await expect(card.getByText("Escolha o serviço.")).toBeVisible();
  await card.getByLabel("Serviço", { exact: true }).selectOption({ label: "Canal" });
  await card.getByLabel("Percentual (%)", { exact: true }).fill("45");
  await card.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Regras de Rafael Costa salvas")).toBeVisible();
  expect(bodies).toEqual([{ enabled: true, defaultPercent: 33.33, overrides: [{ serviceId: "s2", percent: 45 }] }]);
  await expect(page.getByRole("switch", { name: "Sinal retido entra na comissão" })).toHaveAttribute("aria-checked", "false");
});

test("history lists paid closings and the print page renders a closing", async ({ page }) => {
  await page.route(API("closings/cl1"), (r) =>
    r.fulfill({ json: { ...commissionClosings[0], ...commissionStatement.professionals[0] } }));
  await page.goto("/dashboard/comissoes");
  await page.getByRole("tab", { name: "Histórico" }).click();
  const row = page.locator("tbody tr").first();
  await expect(row).toContainText("05/12/2026");
  await expect(row).toContainText("01/11/2026 a 30/11/2026");
  await expect(row).toContainText("R$ 60,20");
  await expect(row).toContainText("Pix");
  await expect(row).toContainText("Marina Alves");
  await expect(row.getByRole("link", { name: "Imprimir fechamento de Dra. Carla Mendes" })).toHaveAttribute("href", "/dashboard/comissoes/imprimir?closing=cl1");

  await page.goto("/dashboard/comissoes/imprimir?closing=cl1");
  await expect(page.getByRole("heading", { name: "Comissão paga — Dra. Carla Mendes" })).toBeVisible();
  await expect(page.getByText("Pago em 05/12/2026 via Pix · registrado por Marina Alves")).toBeVisible();
  await expect(page.getByRole("button", { name: "Imprimir" })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Imprimir" })).toBeHidden();
  await expect(page.locator("aside")).toBeHidden();
});

test("print page for a period shows only professionals with entries", async ({ page }) => {
  await page.goto("/dashboard/comissoes/imprimir?from=2026-12-01&to=2026-12-31");
  await expect(page.getByRole("heading", { name: "Fechamento de comissões" })).toBeVisible();
  await expect(page.getByText("Período: 01/12/2026 a 31/12/2026")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rafael Costa" })).toBeVisible();
  await expect(page.locator("tr[data-kind]")).toHaveCount(6);
});

test.describe("empty org (commission off)", () => {
  test.use({ scenario: "empty" });

  test("only the report tab; turning the switch on reveals the commission tabs", async ({ page, hits }) => {
    const puts: unknown[] = [];
    await page.route(API("settings"), (r) => {
      if (r.request().method() !== "PUT") return r.fallback();
      puts.push(r.request().postDataJSON());
      return r.fulfill({ json: { enabled: true, includeRetainedDeposit: false } });
    });
    await page.goto("/dashboard/comissoes");
    await expect(page.getByText("Nenhum profissional cadastrado")).toBeVisible();
    await expect(page.getByRole("tab")).toHaveText(["Atendimentos"]);
    const sw = page.getByRole("switch", { name: "Usar comissão" });
    await expect(sw).toHaveAttribute("aria-checked", "false");
    expect(Object.keys(hits).filter((k) => k.startsWith("commissions/") && k !== "commissions/settings")).toEqual([]);

    await sw.click();
    await expect(page.getByText("Comissão ligada.")).toBeVisible();
    expect(puts).toEqual([{ enabled: true }]);
    await expect(page.getByRole("tab")).toHaveText(["Atendimentos", "Fechamento", "Regras", "Histórico"]);
    await page.getByRole("tab", { name: "Fechamento" }).click();
    await expect(page.getByText("Nenhum profissional com comissão ativa")).toBeVisible();
    await page.getByRole("button", { name: "Configurar regras" }).click();
    await expect(page.getByRole("tab", { name: "Regras" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Histórico" }).click();
    await expect(page.getByText("Nenhum pagamento registrado")).toBeVisible();
  });
});

test.describe("API error", () => {
  test.use({ scenario: "error" });

  test("shows a retry state", async ({ page }) => {
    await page.goto("/dashboard/comissoes");
    await expect(page.getByText("Não foi possível carregar os atendimentos.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
  });
});

test.describe("staff", () => {
  test.use({ orgRole: "staff" });

  test("has no menu entry, sees the admin-only notice and never calls the API", async ({ page, hits }) => {
    await page.goto("/dashboard/comissoes");
    await expect(page.getByText("Só administradores da clínica veem o desempenho e configuram comissões.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Desempenho" })).toHaveCount(0);
    expect(Object.keys(hits).filter((k) => k.startsWith("commissions") || k === "performance")).toEqual([]);
  });
});
