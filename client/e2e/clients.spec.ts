import { test, expect } from "./fixtures";

const rows = (page: import("@playwright/test").Page) => page.locator("tbody tr");
const search = (page: import("@playwright/test").Page) => page.getByRole("searchbox", { name: "Buscar clientes" });

test("filled shows the 8 fixture clients", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await expect(rows(page)).toHaveCount(8);
  await expect(page.getByText("8 clientes cadastrados")).toBeVisible();
  await expect(page.getByText("123.456.789-00")).toBeVisible();
});

test("PRD#10 typing a partial name filters", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await expect(rows(page)).toHaveCount(8);
  await search(page).fill("mari");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("Mariana Rocha");
  await expect(page).toHaveURL(/\?q=mari$/);
});

test("typing phone digits filters", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await search(page).fill("980070007");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("Nina Reis");
});

test("no results state and Limpar busca restores", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await search(page).fill("zzzz");
  await expect(page.getByText("Nenhum cliente encontrado para “zzzz”")).toBeVisible();
  await page.getByRole("button", { name: "Limpar busca" }).click();
  await expect(rows(page)).toHaveCount(8);
  await expect(search(page)).toHaveValue("");
});

test("?q=Ana prefills and filters", async ({ page }) => {
  await page.goto("/dashboard/clients?q=Ana");
  await expect(search(page)).toHaveValue("Ana");
  await expect(rows(page).first()).toContainText("Ana Souza");
  await expect(page.getByText("resultado")).toBeVisible();
});

test("?new=Lucas opens the dialog with name prefilled", async ({ page }) => {
  await page.goto("/dashboard/clients?new=Lucas");
  await expect(page.getByRole("dialog").getByLabel("Nome completo")).toHaveValue("Lucas");
  await expect(page).not.toHaveURL(/new=/);
});

test.describe("loading", () => {
  test.use({ scenario: "loading" });
  test("shows 6 skeleton rows", async ({ page }) => {
    await page.goto("/dashboard/clients");
    await expect(rows(page)).toHaveCount(6);
    await expect(page.locator("tbody .animate-pulse").first()).toBeVisible();
  });
});

test.describe("error", () => {
  test.use({ scenario: "error" });
  test("alert, retry re-requests, no raw axios text", async ({ page, hits }) => {
    await page.goto("/dashboard/clients");
    await expect(page.getByRole("alert").filter({ hasText: "Não foi possível carregar os clientes" })).toBeVisible();
    await expect(page.getByText(/status code/i)).toHaveCount(0);
    const before = hits["clients"];
    await page.getByRole("button", { name: "Tentar novamente" }).click();
    await expect.poll(() => hits["clients"]).toBeGreaterThan(before);
  });
});

test.describe("empty", () => {
  test.use({ scenario: "empty" });
  test("empty state with register action", async ({ page }) => {
    await page.goto("/dashboard/clients");
    await expect(page.getByText("Nenhum cliente cadastrado")).toBeVisible();
    await page.getByRole("button", { name: "Cadastrar cliente" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});

test("PRD#8 delete asks for confirmation then toasts success", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await page.getByRole("button", { name: "Excluir Ana Souza" }).click();
  const dlg = page.getByRole("alertdialog");
  await expect(dlg).toContainText("Excluir Ana Souza?");
  await dlg.getByRole("button", { name: "Excluir cliente" }).click();
  await expect(page.getByText("Cliente excluído")).toBeVisible();
  await expect(rows(page)).toHaveCount(7);
});

test("create shows a success toast", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("button", { name: "Salvar cliente" }).click();
  await expect(dlg.getByText("Campo obrigatório").first()).toBeVisible();
  await dlg.getByLabel("Nome completo").fill("Lucas Prado");
  await dlg.getByLabel("E-mail").fill("lucas@exemplo.com");
  await dlg.getByLabel("Telefone").fill("(11) 91111-1111");
  await dlg.getByRole("button", { name: "Salvar cliente" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();
});

test("edit keeps the CPF and shows update toast", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await page.getByRole("button", { name: "Editar Ana Souza" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByLabel("CPF")).toHaveValue("12345678900");
  await dlg.getByRole("button", { name: "Salvar cliente" }).click();
  await expect(page.getByText("Cliente atualizado")).toBeVisible();
});

test("QA#1 create with an empty CPF sends identifier null (optional field never blocks)", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("textbox", { name: "Nome completo" }).fill("Lucas Prado");
  await dlg.getByRole("textbox", { name: "E-mail" }).fill("lucas@exemplo.com");
  await dlg.getByRole("textbox", { name: "Telefone" }).fill("11911111111");
  await expect(dlg.getByRole("textbox", { name: "Telefone" })).toHaveValue("(11) 9 1111-1111");
  const post = page.waitForRequest((r) => r.method() === "POST" && /\/api\/clients$/.test(r.url()));
  await dlg.getByRole("button", { name: "Salvar cliente" }).click();
  expect((await post).postDataJSON()).toMatchObject({ phone: "11911111111", identifier: null });
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();
});

test("QA#8 every form field is named by its own label; CPF says optional", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByRole("textbox", { name: "CPF (opcional)" })).toBeVisible();
  for (const name of ["Nome completo", "E-mail", "Telefone"]) {
    await expect(dlg.getByRole("textbox", { name, exact: true })).toHaveAttribute("aria-required", "true");
  }
});

test("QA#6 client phones use the same mask as professionals", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await expect(rows(page).first()).toContainText("(11) 9 8000-0000");
});

test("QA#5 Agendar para <cliente> opens the appointment dialog with that client selected", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await page.getByRole("button", { name: "Agendar para Ana Souza" }).click();
  const dlg = page.getByRole("dialog", { name: "Novo agendamento" });
  await expect(dlg).toContainText("Ana Souza");
  await expect(dlg.getByRole("combobox")).toHaveCount(0);
});

test("QA#4 creating a client from the appointment dialog refetches the list", async ({ page, hits }) => {
  await page.goto("/dashboard/clients");
  await expect(rows(page)).toHaveCount(8);
  const before = hits["clients"];
  await page.getByRole("button", { name: "Novo agendamento" }).click();
  const dlg = page.getByRole("dialog", { name: "Novo agendamento" });
  await dlg.getByRole("button", { name: "+ Cliente novo" }).click();
  await dlg.getByLabel("Nome completo").fill("Paula Nova");
  await dlg.getByLabel("Telefone").fill("11987654321");
  await dlg.getByLabel("E-mail").fill("paula@exemplo.com");
  await dlg.getByRole("textbox", { name: "Horário" }).fill("16:00");
  await dlg.getByRole("button", { name: "Agendar" }).click();
  await expect(page.getByText("Agendamento criado")).toBeVisible();
  // dialog GET + POST /clients + the page's refetch
  await expect.poll(() => hits["clients"]).toBe(before + 3);
});
