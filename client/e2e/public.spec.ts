import { test, expect, type Page } from "@playwright/test";
import { ORG_INACTIVE, notice, adminUser, backofficeReplies, loginAs, mockPublicApi, organizations, sessionUser } from "./public-mocks";

const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const tokens = (page: Page) => page.evaluate(() => localStorage.getItem("accessToken"));

test.describe("landing", () => {
  test("renders the contract copy, CTAs go to sign-up / sign-in, no invented numbers or prices", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("A agenda da sua clínica, simples de usar.");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "O que você faz no Agendador", "Como funciona", "Comece a organizar a sua agenda hoje",
    ]);
    await expect(page.getByRole("img", { name: /Agenda semanal/ })).toBeVisible();
    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/R\$|1000\+|30%|25\+|\bpre[çc]os?\b|depoimento/i);
    await expect(page.locator("a[href^=mailto]")).toHaveCount(0); // SUPPORT_EMAIL is empty: contact hidden

    const main = page.locator("main");
    await main.getByRole("link", { name: "Criar conta" }).first().click();
    await expect(page).toHaveURL(/\/sign-up$/);
    await page.goBack();
    await main.getByRole("link", { name: "Entrar" }).first().click();
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("header Começar goes to sign-up", async ({ page }) => {
    await page.goto("/");
    await page.locator("header").getByRole("link", { name: "Começar" }).click();
    await expect(page).toHaveURL(/\/sign-up$/);
  });
});

test.describe("sign-in", () => {
  const fill = async (page: Page, email = "maria@clinica.com.br", password = "senha-correta") => {
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha").fill(password);
  };

  test("field errors sit next to the fields and nothing is sent", async ({ page }) => {
    const calls = await mockPublicApi(page, {});
    await page.goto("/sign-in");
    await fill(page, "maria@", "");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("Informe um e-mail válido.")).toBeVisible();
    await expect(page.getByText("Informe sua senha.")).toBeVisible();
    await expect(page.getByLabel("E-mail")).toHaveAttribute("aria-invalid", "true");
    expect(calls).toEqual([]);
  });

  test("wrong password -> clear notice, form kept", async ({ page }) => {
    await mockPublicApi(page, { "POST auth/login": { status: 401, json: { message: "Invalid credentials" } } });
    await page.goto("/sign-in");
    await fill(page);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(notice(page)).toHaveText("E-mail ou senha incorretos.");
    await expect(page.getByLabel("E-mail")).toHaveValue("maria@clinica.com.br");
    expect(await tokens(page)).toBeNull();
  });

  test("organization not released -> inactive notice, not the generic error", async ({ page }) => {
    await mockPublicApi(page, { "POST auth/login": ORG_INACTIVE });
    await page.goto("/sign-in");
    await fill(page);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(notice(page)).toHaveText("O acesso da sua clínica ainda não foi liberado. Assim que for liberado, você poderá entrar.");
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("network error", async ({ page }) => {
    await mockPublicApi(page, { "POST auth/login": "abort" });
    await page.goto("/sign-in");
    await fill(page);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(notice(page)).toHaveText("Não foi possível conectar. Verifique sua conexão e tente novamente.");
  });

  test("submitting disables the form and shows progress", async ({ page }) => {
    await mockPublicApi(page, { "POST auth/login": "pending" });
    await page.goto("/sign-in");
    await fill(page);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("button", { name: "Entrando…" })).toBeDisabled();
    await expect(page.getByLabel("E-mail")).toBeDisabled();
  });

  test("success stores the session and goes to /dashboard", async ({ page }) => {
    await mockPublicApi(page, { "POST auth/login": { json: { user: sessionUser, accessToken: "tok-a", refreshToken: "tok-r" } } });
    await page.goto("/sign-in");
    await fill(page);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    expect(await tokens(page)).toBe("tok-a");
  });

  test("link to sign-up", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByRole("link", { name: "Criar conta" }).click();
    await expect(page).toHaveURL(/\/sign-up$/);
  });
});

test.describe("sign-up", () => {
  const values = {
    Nome: "Maria", Sobrenome: "Souza", "E-mail": "maria@clinica.com.br", Senha: "senha-forte-1",
    "Nome da clínica": "Clínica Bem Estar", "CNPJ ou CPF": "12345678000195", "Telefone da clínica": "(11) 91234-5678", "E-mail da clínica": "contato@clinica.com.br",
  };
  const fillAll = async (page: Page) => {
    for (const [label, v] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(v);
  };
  const submit = (page: Page) => page.getByRole("button", { name: "Criar conta" }).click();
  const created = { status: 201, json: { status: "pending_activation", user: { id: "u9", email: values["E-mail"], firstName: "Maria", lastName: "Souza" }, organization: { id: "o9", name: values["Nome da clínica"] } } };

  test("validation: one error per field, password length message, nothing is sent", async ({ page }) => {
    const calls = await mockPublicApi(page, {});
    await page.goto("/sign-up");
    await page.getByLabel("Senha", { exact: true }).fill("123");
    await page.getByLabel("E-mail", { exact: true }).fill("maria@");
    await submit(page);
    for (const msg of [
      "Informe seu nome.", "Informe seu sobrenome.", "Informe um e-mail válido.", "A senha deve ter no mínimo 8 caracteres.",
      "Informe o nome da clínica.", "Informe o CNPJ ou CPF.", "Informe o telefone.",
    ]) await expect(page.getByText(msg).first()).toBeVisible();
    await expect(page.locator("[aria-invalid=true]")).toHaveCount(8);
    expect(calls).toEqual([]);
  });

  test("EMAIL_IN_USE shows inline on the e-mail field and keeps the data", async ({ page }) => {
    await mockPublicApi(page, { "POST auth/register": { status: 400, json: { code: "EMAIL_IN_USE", message: "Email already in use" } } });
    await page.goto("/sign-up");
    await fillAll(page);
    await submit(page);
    await expect(page.getByText("Este e-mail já está cadastrado. Entre na sua conta ou use outro e-mail.")).toBeVisible();
    await expect(notice(page)).toHaveText("Não foi possível criar a conta. Corrija o campo destacado.");
    await expect(page.getByLabel("E-mail", { exact: true })).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Maria");
  });

  test("ORGANIZATION_NAME_IN_USE shows inline on the clinic name", async ({ page }) => {
    await mockPublicApi(page, { "POST auth/register": { status: 400, json: { code: "ORGANIZATION_NAME_IN_USE" } } });
    await page.goto("/sign-up");
    await fillAll(page);
    await submit(page);
    await expect(page.getByText("Já existe uma clínica com este nome. Use outro nome.")).toBeVisible();
    await expect(page.getByLabel("Nome da clínica")).toHaveAttribute("aria-invalid", "true");
  });

  test("network error keeps the data", async ({ page }) => {
    await mockPublicApi(page, { "POST auth/register": "abort" });
    await page.goto("/sign-up");
    await fillAll(page);
    await submit(page);
    await expect(notice(page)).toContainText("Não foi possível conectar.");
    await expect(page.getByLabel("Sobrenome")).toHaveValue("Souza");
  });

  test("success shows 'Cadastro recebido' and does NOT log in", async ({ page }) => {
    const calls = await mockPublicApi(page, { "POST auth/register": created });
    await page.goto("/sign-up");
    await fillAll(page);
    await submit(page);
    await expect(page.getByRole("heading", { name: "Cadastro recebido" })).toBeVisible();
    await expect(page.getByText(/Clínica Bem Estar/)).toBeVisible();
    await expect(page).toHaveURL(/\/sign-up$/);
    expect(await page.evaluate(() => ({ a: localStorage.getItem("accessToken"), r: localStorage.getItem("refreshToken"), u: localStorage.getItem("user") })))
      .toEqual({ a: null, r: null, u: null });
    expect(calls).toEqual(["POST auth/register"]);
    await page.getByRole("link", { name: "Ir para Entrar" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("success screen can go back home", async ({ page }) => {
    await mockPublicApi(page, { "POST auth/register": created });
    await page.goto("/sign-up");
    await fillAll(page);
    await submit(page);
    await page.getByRole("link", { name: "Voltar para o início" }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("organization-disabled", () => {
  test("hides the contact while SUPPORT_EMAIL is empty, no approval/24h promises, logout works", async ({ page }) => {
    await loginAs(page, sessionUser);
    await mockPublicApi(page, { "POST auth/logout": { status: 201 } });
    await page.goto("/organization-disabled");
    await expect(page.getByRole("heading", { name: "Organização desativada" })).toBeVisible();
    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/aprova|24 horas|@agendador|suporte@/i);
    await expect(page.locator("a[href^=mailto]")).toHaveCount(0);
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    expect(await tokens(page)).toBeNull();
  });

  test("logout still clears the session when the API refuses it (disabled organization)", async ({ page }) => {
    await loginAs(page, sessionUser);
    await mockPublicApi(page, { "POST auth/logout": ORG_INACTIVE });
    await page.goto("/organization-disabled");
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    expect(await tokens(page)).toBeNull();
  });

  test("a logged-in user whose organization gets disabled is sent here (403 ORGANIZATION_INACTIVE)", async ({ page }) => {
    await loginAs(page, sessionUser);
    await page.route(/localhost:3020\/api\//, (route) => route.fulfill(ORG_INACTIVE));
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/organization-disabled$/);
    await expect(page.getByRole("heading", { name: "Organização desativada" })).toBeVisible();
  });
});

test.describe("backoffice", () => {
  test.beforeEach(async ({ page }) => loginAs(page, adminUser));
  const rows = (page: Page) => page.getByRole("row").filter({ hasNot: page.locator("th") });
  const open = async (page: Page, replies = backofficeReplies()) => {
    const calls = await mockPublicApi(page, replies);
    await page.goto("/backoffice");
    return calls;
  };

  test("lists organizations newest first with stats, status and sign-up date", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "table is desktop; cards covered by the mobile test");
    await open(page);
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).first()).toContainText("Clínica Exemplo Leste");
    await expect(rows(page).first()).toContainText("Desabilitada");
    await expect(rows(page).first()).toContainText("13/12/2026");
    await expect(rows(page).first().getByRole("button", { name: /Liberar acesso/ })).toBeVisible();
    await expect(rows(page).nth(1)).toContainText("Habilitada");
    await expect(page.getByText("Organizações", { exact: true }).first()).toBeVisible();
    await expect(page.locator("main b").nth(0)).toHaveText("3");
    await expect(page.locator("main b").nth(2)).toHaveText("1");
  });

  test("mobile: cards instead of table, drawer menu", async ({ page, isMobile }) => {
    test.skip(!isMobile);
    await open(page);
    await expect(page.getByRole("table")).toBeHidden();
    await expect(page.getByRole("listitem").filter({ hasText: "Clínica Exemplo Norte" })).toBeVisible();
    await expect(page.locator("aside")).toBeHidden();
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await expect(page.getByRole("dialog").getByRole("navigation", { name: "Navegação do backoffice" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.getByRole("button", { name: "Desabilitar Clínica Exemplo Norte" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("Desabilitar Clínica Exemplo Norte?");
  });

  test("client-side search by name, slug and e-mail; no-results and clearing", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "same logic on mobile; table asserts");
    await open(page);
    const search = page.getByRole("searchbox", { name: "Buscar organizações" });
    await search.fill("consultório");
    await expect(rows(page)).toHaveCount(1);
    await search.fill("clinica-exemplo-norte"); // slug
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText("Clínica Exemplo Norte");
    await search.fill("oi@exemplo-leste"); // e-mail
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText("Clínica Exemplo Leste");
    await search.fill("xyz");
    await expect(page.getByRole("heading", { name: "Nenhuma organização encontrada" })).toBeVisible();
    await expect(page.getByText("Nada corresponde a “xyz”. Revise a busca.")).toBeVisible();
    await search.fill("");
    await expect(rows(page)).toHaveCount(3);
  });

  test("empty list", async ({ page }) => {
    await open(page, backofficeReplies([]));
    await expect(page.getByRole("heading", { name: "Ainda não há organizações" })).toBeVisible();
  });

  test("load error shows retry, retry loads", async ({ page, isMobile }) => {
    test.skip(!!isMobile);
    let fail = true;
    const base = backofficeReplies();
    await open(page, { ...base, "GET backoffice/organizations": (r) => (fail ? { status: 500 } : (base["GET backoffice/organizations"] as (r: unknown) => never)(r)) });
    await expect(page.getByRole("heading", { name: "Não foi possível carregar as organizações" })).toBeVisible();
    fail = false;
    await page.getByRole("button", { name: "Tentar novamente" }).click();
    await expect(rows(page)).toHaveCount(3);
  });

  test("disabling asks first; cancel changes nothing; confirm disables and updates the totals", async ({ page, isMobile }) => {
    test.skip(!!isMobile);
    const calls = await open(page);
    await page.getByRole("button", { name: "Desabilitar Clínica Exemplo Norte" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Desabilitar Clínica Exemplo Norte?");
    expect(calls.some((c) => c.startsWith("PATCH"))).toBe(false);
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    expect(calls.some((c) => c.startsWith("PATCH"))).toBe(false);

    await page.getByRole("button", { name: "Desabilitar Clínica Exemplo Norte" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Desabilitar organização" }).click();
    await expect(rows(page).filter({ hasText: "Clínica Exemplo Norte" })).toContainText("Desabilitada");
    expect(calls.filter((c) => c.startsWith("PATCH"))).toEqual(["PATCH backoffice/organizations/org1/disable"]);
    await expect(page.locator("main b").nth(1)).toHaveText("1"); // habilitadas 2 -> 1
    await expect(page.locator("main b").nth(2)).toHaveText("2");
  });

  test("'Liberar acesso' enables a pending organization without a confirm dialog", async ({ page, isMobile }) => {
    test.skip(!!isMobile);
    const calls = await open(page);
    await page.getByRole("button", { name: "Liberar acesso de Clínica Exemplo Leste" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(rows(page).first()).toContainText("Habilitada");
    await expect(rows(page).first().getByRole("button", { name: /Desabilitar/ })).toBeVisible();
    expect(calls).toContain("PATCH backoffice/organizations/org3/enable");
    await expect(page.locator("main b").nth(1)).toHaveText("3");
  });

  test("failed change shows an alert and keeps the status", async ({ page, isMobile }) => {
    test.skip(!!isMobile);
    await open(page, { ...backofficeReplies(), "PATCH backoffice/organizations/org1/disable": { status: 500 } });
    await page.getByRole("button", { name: "Desabilitar Clínica Exemplo Norte" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Desabilitar organização" }).click();
    await expect(notice(page)).toHaveText("Não foi possível desabilitar a organização. Tente novamente.");
    await expect(rows(page).filter({ hasText: "Clínica Exemplo Norte" })).toContainText("Habilitada");
  });

  test("a non-admin is sent to the dashboard", async ({ page }) => {
    await loginAs(page, sessionUser); // runs after the admin session from beforeEach and replaces it
    await mockPublicApi(page, {});
    await page.goto("/backoffice");
    await expect(page).toHaveURL(/\/dashboard/);
  });
});

test.describe("no horizontal scroll", () => {
  for (const path of ["/", "/sign-in", "/sign-up", "/organization-disabled"]) {
    test(path, async ({ page }) => {
      await mockPublicApi(page, {});
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await noOverflow(page)).toBe(true);
    });
  }
  test("/backoffice", async ({ page }) => {
    await loginAs(page, adminUser);
    await mockPublicApi(page, backofficeReplies(organizations()));
    await page.goto("/backoffice");
    await expect(page.getByRole("heading", { name: "Organizações", level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await noOverflow(page)).toBe(true);
  });
  test("sign-up error + done states", async ({ page }) => {
    await mockPublicApi(page, {});
    await page.goto("/sign-up");
    await page.getByRole("button", { name: "Criar conta" }).click();
    expect(await noOverflow(page)).toBe(true);
  });
});
