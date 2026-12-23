import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

const rows = (page: Page) => page.locator("tbody tr");
const API = /localhost:3020\/api\/services/;

test("1a lists services with the derived 'No WhatsApp' badge", async ({ page, isMobile }) => {
  await page.goto("/dashboard/services");
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).filter({ hasText: "Limpeza" })).toContainText(/R\$\s*150,50/);
  await expect(rows(page).filter({ hasText: "Canal" })).toContainText("Sem preço");
  const row = (name: string) => rows(page).filter({ hasText: name });
  await expect(row("Limpeza")).toContainText("30 min");
  await expect(row("Limpeza")).toContainText("Dra. Carla Mendes, Rafael Costa");
  await expect(row("Limpeza")).toContainText("Disponível");
  await expect(row("Canal")).toContainText("1 h 30 min");
  await expect(row("Clareamento")).toContainText("Profissional sem expediente"); // Rafael has no working hours
  await expect(row("Avaliação")).toContainText("Sem profissional");
  await expect(row("Ortodontia")).toContainText("Inativo");
  await expect(row("Ortodontia").locator("th")).toHaveClass(/opacity-65/);
  if (!isMobile) await expect(page.locator("aside nav").getByRole("link", { name: "Serviços" })).toHaveAttribute("aria-current", "page");
});

test.describe("1b empty", () => {
  test.use({ scenario: "empty" });
  test("empty state with the create action", async ({ page }) => {
    await page.goto("/dashboard/services");
    await expect(page.getByText("Nenhum serviço cadastrado")).toBeVisible();
    await page.getByRole("main").getByRole("button", { name: "Novo serviço" }).last().click();
    await expect(page.getByRole("dialog", { name: "Novo serviço" })).toBeVisible();
  });
});

test.describe("1c loading", () => {
  test.use({ scenario: "loading" });
  test("skeleton rows", async ({ page }) => {
    await page.goto("/dashboard/services");
    await expect(rows(page)).toHaveCount(4);
    await expect(page.locator("tbody .animate-pulse").first()).toBeVisible();
  });
});

test.describe("1d error", () => {
  test.use({ scenario: "error" });
  test("error with retry, no raw axios text", async ({ page, hits }) => {
    await page.goto("/dashboard/services");
    await expect(page.getByRole("alert").filter({ hasText: "Não foi possível carregar os serviços." })).toBeVisible();
    await expect(page.getByText(/status code/i)).toHaveCount(0);
    const before = hits["services"];
    await page.getByRole("button", { name: "Tentar de novo" }).click();
    await expect.poll(() => hits["services"]).toBeGreaterThan(before);
  });
});

test("1e/1f create: validation blocks the request, then saves with the toast (1h)", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route(API, (r) => {
    if (r.request().method() === "POST") { bodies.push(r.request().postDataJSON()); return r.fulfill({ json: {} }); }
    return r.fallback();
  });
  await page.goto("/dashboard/services");
  await page.getByRole("button", { name: "Novo serviço" }).click();
  const dlg = page.getByRole("dialog", { name: "Novo serviço" });
  await expect(dlg.getByText("sem expediente")).toHaveCount(2); // Rafael and Lúcia
  await dlg.getByRole("button", { name: "Salvar" }).click();
  await expect(dlg.getByText("Informe o nome do serviço.")).toBeVisible();
  await expect(dlg.getByText("Escolha a duração.")).toBeVisible();
  await expect(dlg.getByLabel("Nome")).toHaveAttribute("aria-invalid", "true");
  expect(bodies).toHaveLength(0);

  await dlg.getByLabel("Nome").fill("Profilaxia");
  await dlg.getByLabel("Duração").selectOption("45");
  await dlg.getByLabel("Preço (R$)").fill("-1");
  await dlg.getByRole("button", { name: "Salvar" }).click();
  await expect(dlg.getByText("Informe um valor válido (0 ou mais, até 2 casas decimais).")).toBeVisible();
  expect(bodies).toHaveLength(0);
  await dlg.getByLabel("Preço (R$)").fill("89,90");
  await dlg.getByRole("checkbox", { name: "Dra. Carla Mendes" }).check();
  await dlg.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Serviço salvo")).toBeVisible();
  await expect(dlg).toBeHidden();
  expect(bodies).toEqual([{ name: "Profilaxia", durationMin: 45, price: 89.9, active: true, professionalIds: ["p1"], onlineVisible: true, hidePrice: false, deposit: null }]);
});

test("edit prefills and PATCHes; a failure keeps the dialog open with the error toast", async ({ page }) => {
  let fail = true;
  await page.route(API, (r) => {
    if (r.request().method() !== "PATCH") return r.fallback();
    return fail ? r.fulfill({ status: 500, json: {} }) : r.fulfill({ json: {} });
  });
  await page.goto("/dashboard/services");
  await page.getByRole("button", { name: "Ações de Canal" }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  const dlg = page.getByRole("dialog", { name: "Editar serviço" });
  await expect(dlg.getByLabel("Nome")).toHaveValue("Canal");
  await expect(dlg.getByLabel("Duração")).toHaveValue("90");
  await dlg.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Não foi possível salvar.")).toBeVisible();
  await expect(dlg).toBeVisible();
  fail = false;
  await dlg.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Serviço salvo")).toBeVisible();
});

test("1g delete asks first with focus on Manter, then removes the row", async ({ page }) => {
  await page.goto("/dashboard/services");
  await page.getByRole("button", { name: "Ações de Canal" }).click();
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  const dlg = page.getByRole("alertdialog");
  await expect(dlg).toContainText("Excluir o serviço “Canal”?");
  await expect(dlg).toContainText("Para só esconder, desative o serviço.");
  await expect(dlg.getByRole("button", { name: "Manter" })).toBeFocused();
  await dlg.getByRole("button", { name: "Excluir serviço" }).click();
  await expect(page.getByText("Serviço excluído")).toBeVisible();
  await expect(rows(page)).toHaveCount(4);
});

test("menu toggles active state with a PATCH", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route(API, (r) => {
    if (r.request().method() === "PATCH") { bodies.push(r.request().postDataJSON()); return r.fulfill({ json: {} }); }
    return r.fallback();
  });
  await page.goto("/dashboard/services");
  await page.getByRole("button", { name: "Ações de Ortodontia" }).click();
  await page.getByRole("menuitem", { name: "Ativar" }).click();
  await expect(page.getByText("Serviço ativado")).toBeVisible();
  expect(bodies).toEqual([{ active: true }]);
});
