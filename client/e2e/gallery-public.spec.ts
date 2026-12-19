import { test, type Page } from "@playwright/test";
import { ORG_INACTIVE, notice, adminUser, backofficeReplies, loginAs, mockPublicApi, type Replies } from "./public-mocks";

// Captures for the ui-publico gate (written to e2e/gallery/<project>/public-*.png; the folder is git-ignored).
const shot = (page: Page, project: string, name: string) =>
  page.screenshot({ path: `e2e/gallery/${project}/public-${name}.png`, fullPage: true });
const settle = (page: Page) => page.waitForTimeout(400);

test.describe("@gallery public", () => {
  test("landing", async ({ page }, info) => {
    await page.goto("/");
    await page.getByRole("img", { name: /Agenda semanal/ }).waitFor();
    await page.waitForLoadState("networkidle");
    await shot(page, info.project.name, "landing");
  });

  test.describe("sign-in", () => {
    const go = async (page: Page, replies: Replies = {}, submit = true) => {
      await mockPublicApi(page, replies);
      await page.goto("/sign-in");
      await page.getByLabel("E-mail").fill("maria@clinica.com.br");
      await page.getByLabel("Senha").fill("senha-correta");
      if (submit) await page.getByRole("button", { name: "Entrar" }).click();
      await settle(page);
    };
    test("default", async ({ page }, info) => {
      await mockPublicApi(page, {});
      await page.goto("/sign-in");
      await settle(page);
      await shot(page, info.project.name, "sign-in-default");
    });
    test("field errors", async ({ page }, info) => {
      await mockPublicApi(page, {});
      await page.goto("/sign-in");
      await page.getByLabel("E-mail").fill("maria@");
      await page.getByRole("button", { name: "Entrar" }).click();
      await settle(page);
      await shot(page, info.project.name, "sign-in-field-errors");
    });
    test("wrong password", async ({ page }, info) => {
      await go(page, { "POST auth/login": { status: 401, json: {} } });
      await shot(page, info.project.name, "sign-in-wrong-password");
    });
    test("organization not released", async ({ page }, info) => {
      await go(page, { "POST auth/login": ORG_INACTIVE });
      await shot(page, info.project.name, "sign-in-inactive");
    });
    test("network", async ({ page }, info) => {
      await go(page, { "POST auth/login": "abort" });
      await shot(page, info.project.name, "sign-in-network");
    });
    test("submitting", async ({ page }, info) => {
      await go(page, { "POST auth/login": "pending" });
      await shot(page, info.project.name, "sign-in-submitting");
    });
  });

  test.describe("sign-up", () => {
    const labels = ["Nome", "Sobrenome", "E-mail", "Senha", "Nome da clínica", "CNPJ ou CPF", "Telefone da clínica", "E-mail da clínica"];
    const data = ["Maria", "Souza", "maria@clinica.com.br", "senha-forte-1", "Clínica Bem Estar", "12345678000195", "(11) 91234-5678", "contato@clinica.com.br"];
    const go = async (page: Page, replies: Replies, fill = true) => {
      await mockPublicApi(page, replies);
      await page.goto("/sign-up");
      if (fill) for (const [i, l] of labels.entries()) await page.getByLabel(l, { exact: true }).fill(data[i]);
      await page.getByRole("button", { name: "Criar conta" }).click();
      await settle(page);
    };
    test("default", async ({ page }, info) => {
      await mockPublicApi(page, {});
      await page.goto("/sign-up");
      await settle(page);
      await shot(page, info.project.name, "sign-up-default");
    });
    test("validation", async ({ page }, info) => {
      await go(page, {}, false);
      await shot(page, info.project.name, "sign-up-validation");
    });
    test("email in use", async ({ page }, info) => {
      await go(page, { "POST auth/register": { status: 400, json: { code: "EMAIL_IN_USE" } } });
      await shot(page, info.project.name, "sign-up-email-in-use");
    });
    test("network", async ({ page }, info) => {
      await go(page, { "POST auth/register": "abort" });
      await shot(page, info.project.name, "sign-up-network");
    });
    test("submitting", async ({ page }, info) => {
      await go(page, { "POST auth/register": "pending" });
      await shot(page, info.project.name, "sign-up-submitting");
    });
    test("registration received", async ({ page }, info) => {
      await go(page, { "POST auth/register": { status: 201, json: { status: "pending_activation", user: {}, organization: { id: "o9", name: "Clínica Bem Estar" } } } });
      await shot(page, info.project.name, "sign-up-done");
    });
  });

  test("organization disabled", async ({ page }, info) => {
    await mockPublicApi(page, {});
    await page.goto("/organization-disabled");
    await settle(page);
    await shot(page, info.project.name, "organization-disabled");
  });

  test.describe("backoffice", () => {
    test.beforeEach(async ({ page }) => loginAs(page, adminUser));
    const open = async (page: Page, replies: Replies, ready: string | RegExp) => {
      await mockPublicApi(page, replies);
      await page.goto("/backoffice");
      await page.getByText(ready).locator("visible=true").first().waitFor();
      await settle(page);
    };
    test("list", async ({ page }, info) => {
      await open(page, backofficeReplies(), "Clínica Exemplo Norte");
      await shot(page, info.project.name, "backoffice-list");
    });
    test("loading", async ({ page }, info) => {
      await mockPublicApi(page, { "GET backoffice/stats": "pending", "GET backoffice/organizations": "pending" });
      await page.goto("/backoffice");
      await page.locator("[aria-busy=true]").waitFor();
      await settle(page);
      await shot(page, info.project.name, "backoffice-loading");
    });
    test("search without results", async ({ page }, info) => {
      await open(page, backofficeReplies(), "Clínica Exemplo Norte");
      await page.getByRole("searchbox").fill("xyz");
      await settle(page);
      await shot(page, info.project.name, "backoffice-no-results");
    });
    test("empty", async ({ page }, info) => {
      await open(page, backofficeReplies([]), "Ainda não há organizações");
      await shot(page, info.project.name, "backoffice-empty");
    });
    test("error", async ({ page }, info) => {
      await open(page, { "GET backoffice/stats": { status: 500 }, "GET backoffice/organizations": { status: 500 } }, "Não foi possível carregar as organizações");
      await shot(page, info.project.name, "backoffice-error");
    });
    test("confirm disable", async ({ page }, info) => {
      await open(page, backofficeReplies(), "Clínica Exemplo Norte");
      await page.getByRole("button", { name: "Desabilitar Clínica Exemplo Norte" }).click();
      await page.getByRole("alertdialog").waitFor();
      await settle(page);
      await shot(page, info.project.name, "backoffice-confirm");
    });
    test("action error", async ({ page }, info) => {
      await open(page, { ...backofficeReplies(), "PATCH backoffice/organizations/org1/disable": { status: 500 } }, "Clínica Exemplo Norte");
      await page.getByRole("button", { name: "Desabilitar Clínica Exemplo Norte" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Desabilitar organização" }).click();
      await notice(page).waitFor();
      await settle(page);
      await shot(page, info.project.name, "backoffice-action-error");
    });
  });
});
