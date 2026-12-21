import { test, expect } from "./fixtures";

test("greeting and date follow the frozen clock; single h1", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByText("Bom dia, Marina")).toBeVisible();
  await expect(page.getByText("Sexta-feira, 18 de dezembro")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});

test("KPI values and hints come from the fixtures", async ({ page }) => {
  await page.goto("/dashboard");
  const kpi = (label: string) => page.locator("main").getByText(label, { exact: true }).locator("..");
  await expect(kpi("Agendamentos hoje")).toContainText("5");
  await expect(kpi("Agendamentos hoje")).toContainText("próximo às 09:00");
  await expect(kpi("Total de agendamentos")).toContainText("1.284");
  await expect(kpi("Clientes")).toContainText("214");
  await expect(kpi("Profissionais")).toContainText("3");
  await expect(kpi("Faltas no mês")).toContainText("7");
  await expect(kpi("Faltas no mês")).toContainText("neste mês");
});

test("next appointment is flagged and the chart is described", async ({ page }) => {
  await page.goto("/dashboard");
  const upcoming = page.getByRole("region", { name: "Próximos de hoje" });
  await expect(upcoming.getByRole("listitem")).toHaveCount(4);
  await expect(upcoming.getByText("Próximo", { exact: true })).toHaveCount(1);
  await expect(upcoming.getByRole("listitem").first()).toContainText("Próximo");
  await expect(upcoming.getByRole("link", { name: "Ver agenda" })).toHaveAttribute("href", "/dashboard/calendar");
  await expect(page.getByRole("img", { name: /jul: 80.*dez: 165/ })).toBeVisible();
});

test("QA3 an in-progress appointment is flagged and 'próximo às' skips it", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 18, 9, 10)); // 09:00–09:30 is running
  await page.goto("/dashboard");
  const kpi = page.locator("main").getByText("Agendamentos hoje", { exact: true }).locator("..");
  await expect(kpi).toContainText("próximo às 10:30");
  const items = page.getByRole("region", { name: "Próximos de hoje" }).getByRole("listitem");
  await expect(items.nth(0)).toContainText("Em andamento");
  await expect(items.nth(0)).not.toContainText("Próximo");
  await expect(items.nth(1)).toContainText("Próximo");
});

test("QA2#4 upcoming shows each appointment status badge", async ({ page }) => {
  await page.goto("/dashboard");
  const items = page.getByRole("region", { name: "Próximos de hoje" }).getByRole("listitem");
  await expect(items.nth(0)).toContainText("Agendado");
  await expect(items.nth(1)).toContainText("Confirmado");
  await expect(items.nth(2)).toContainText("Faltou");
});

test("QA2#3 months with zero atendimentos draw no bar", async ({ page }) => {
  await page.route(/localhost:3020\/api\/dashboard\/monthly-stats$/, (r) =>
    r.fulfill({ json: ["Jul", "Ago", "Set", "Out", "Nov", "Dez"].map((month, i) => ({ month, appointments: i === 5 ? 3 : 0 })) }));
  await page.goto("/dashboard");
  const chart = page.getByRole("img", { name: /jul: 0.*dez: 3/ });
  await expect(chart).toBeVisible();
  await expect(chart.getByTestId("monthly-bar")).toHaveCount(1);
});

test.describe("empty", () => {
  test.use({ scenario: "empty" });
  test("empty state with both CTAs", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByText("Sua agenda está vazia")).toBeVisible();
    await expect(page.getByText("nenhum ainda")).toHaveCount(5);
    await page.getByRole("button", { name: "Criar primeiro agendamento" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
  test("register professional link", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("link", { name: "Cadastrar profissional" })).toHaveAttribute("href", "/dashboard/professionals?new=1");
  });
});

test.describe("error", () => {
  test.use({ scenario: "error" });
  test("one alert, retry re-requests, no raw text", async ({ page, hits }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("alert").filter({ hasText: "Não foi possível carregar a visão geral" })).toBeVisible();
    await expect(page.getByText(/status code/i)).toHaveCount(0);
    const before = hits["dashboard/stats"];
    await page.getByRole("button", { name: "Tentar novamente" }).click();
    await expect.poll(() => hits["dashboard/stats"]).toBeGreaterThan(before);
  });
});

test.describe("loading", () => {
  test.use({ scenario: "loading" });
  test("skeletons while pending", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.locator(".animate-pulse").first()).toBeVisible();
    await expect(page.getByText("Bom dia, Marina")).toBeVisible();
  });
});
