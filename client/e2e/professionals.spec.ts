import { test, expect } from "./fixtures";

const cards = (page: import("@playwright/test").Page) => page.locator("main li").filter({ has: page.getByRole("link", { name: /Ver agenda/ }) });

test("filled shows 3 cards with distinct avatar colours and agenda links", async ({ page }) => {
  await page.goto("/dashboard/professionals");
  await expect(cards(page)).toHaveCount(3);
  await expect(page.getByText("3 profissionais ativos")).toBeVisible();
  const bgs = await page.getByTestId("avatar").evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
  expect(new Set(bgs).size).toBe(3);
  await expect(page.getByTestId("avatar").first()).toHaveText("CM"); // "Dra." ignored
  await expect(page.getByRole("link", { name: "Ver agenda de Rafael Costa" })).toHaveAttribute("href", "/dashboard/calendar?professional=p2");
});

test("?new=1 opens the create dialog and drops the param", async ({ page }) => {
  await page.goto("/dashboard/professionals?new=1");
  await expect(page.getByRole("dialog").getByLabel("Nome completo")).toBeVisible();
  await expect(page).not.toHaveURL(/new=/);
});

test("create validates then toasts", async ({ page }) => {
  await page.goto("/dashboard/professionals");
  await page.getByRole("button", { name: "Novo profissional" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("button", { name: "Salvar profissional" }).click();
  await expect(dlg.getByText("Campo obrigatório")).toBeVisible();
  await dlg.getByLabel("Nome completo").fill("Dr. Paulo Lima");
  await dlg.getByRole("button", { name: "Salvar profissional" }).click();
  await expect(page.getByText("Profissional cadastrado")).toBeVisible();
});

test("edit toasts update", async ({ page }) => {
  await page.goto("/dashboard/professionals");
  await page.getByRole("button", { name: "Editar Rafael Costa" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByLabel("Nome completo")).toHaveValue("Rafael Costa");
  await dlg.getByRole("button", { name: "Salvar profissional" }).click();
  await expect(page.getByText("Profissional atualizado")).toBeVisible();
});

test("delete confirms then toasts", async ({ page }) => {
  await page.goto("/dashboard/professionals");
  await page.getByRole("button", { name: "Excluir Rafael Costa" }).click();
  const dlg = page.getByRole("alertdialog");
  await expect(dlg).toContainText("Excluir Rafael Costa?");
  await dlg.getByRole("button", { name: "Excluir profissional" }).click();
  await expect(page.getByText("Profissional excluído")).toBeVisible();
});

test.describe("loading", () => {
  test.use({ scenario: "loading" });
  test("3 skeleton cards", async ({ page }) => {
    await page.goto("/dashboard/professionals");
    await expect(page.locator("main [aria-busy=true] > div")).toHaveCount(3);
  });
});

test.describe("empty", () => {
  test.use({ scenario: "empty" });
  test("empty state opens the dialog", async ({ page }) => {
    await page.goto("/dashboard/professionals");
    await expect(page.getByText("Nenhum profissional cadastrado")).toBeVisible();
    await page.getByRole("button", { name: "Cadastrar profissional" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});

test.describe("error", () => {
  test.use({ scenario: "error" });
  test("alert and retry", async ({ page, hits }) => {
    await page.goto("/dashboard/professionals");
    await expect(page.getByRole("alert").filter({ hasText: "Não foi possível carregar os profissionais" })).toBeVisible();
    await expect(page.getByText(/status code|boom/i)).toHaveCount(0);
    const before = hits["professionals"];
    await page.getByRole("button", { name: "Tentar novamente" }).click();
    await expect.poll(() => hits["professionals"]).toBeGreaterThan(before);
  });
});
