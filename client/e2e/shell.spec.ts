import { test, expect } from "./fixtures";

const PAGES = [
  { path: "/dashboard", title: "Visão geral" },
  { path: "/dashboard/calendar", title: "Agenda" },
  { path: "/dashboard/clients", title: "Clientes" },
  { path: "/dashboard/professionals", title: "Profissionais" },
  { path: "/dashboard/services", title: "Serviços" },
  { path: "/dashboard/lembretes", title: "Lembretes" },
  { path: "/dashboard/agendamento-online", title: "Agendamento online" },
  { path: "/dashboard/integracoes", title: "Integrações" },
  { path: "/dashboard/comissoes", title: "Desempenho" },
];

const sidebarNav = (page: import("@playwright/test").Page) => page.locator("aside nav");

test.describe("PRD#1 active page + title", () => {
  for (const { path, title } of PAGES) {
    test(`${path}`, async ({ page, isMobile }) => {
      test.skip(!!isMobile, "sidebar is hidden on mobile; drawer covered below");
      await page.goto(path);
      await expect(sidebarNav(page).locator("[aria-current=page]")).toHaveCount(1);
      await expect(sidebarNav(page).getByRole("link", { name: title, exact: true })).toHaveAttribute("aria-current", "page");
      await expect(page.locator("header h1")).toHaveText(title);
    });
  }
});

test("PRD#2 distinct icons and pt-BR labels", async ({ page, isMobile }) => {
  test.skip(!!isMobile);
  await page.goto("/dashboard");
  const links = sidebarNav(page).getByRole("link");
  await expect(links).toHaveText(PAGES.map((p) => p.title));
  const icons = await links.locator("svg").evaluateAll((els) => els.map((e) => e.innerHTML));
  expect(new Set(icons).size).toBe(PAGES.length);
});

test("PRD#3 collapse persists after reload", async ({ page, isMobile }) => {
  test.skip(!!isMobile);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Recolher menu" }).click();
  const aside = page.locator("aside");
  await expect(aside.getByText("Agenda")).toBeHidden();
  for (const { title } of PAGES) await expect(aside.getByRole("link", { name: title, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Expandir menu" })).toBeVisible();
  await expect(aside.getByText("Agenda")).toBeHidden();
});

test.describe("PRD#4 mobile drawer", () => {
  test("drawer opens, Esc closes, link navigates and closes", async ({ page, isMobile }) => {
    test.skip(!isMobile);
    await page.goto("/dashboard");
    await expect(page.locator("aside")).toBeHidden();
    const menu = page.getByRole("button", { name: "Abrir menu" });
    await menu.click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await menu.click();
    await drawer.getByRole("link", { name: "Clientes" }).click();
    await expect(page).toHaveURL(/\/dashboard\/clients$/);
    await expect(drawer).toBeHidden();
  });

  for (const { path } of PAGES) {
    test(`no horizontal overflow on ${path}`, async ({ page, isMobile }) => {
      test.skip(!isMobile);
      await page.goto(path);
      await expect(page.locator("header h1")).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("PRD#6 novo agendamento in one click", () => {
  for (const { path } of PAGES) {
    test(`from ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.getByRole("button", { name: "Novo agendamento" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
    });
  }
});

test.describe("PRD#7 dashboard states", () => {
  test.describe("loading", () => {
    test.use({ scenario: "loading" });
    test("skeleton, no spinner", async ({ page }) => {
      await page.goto("/dashboard");
      await expect(page.locator("[aria-busy=true]")).toBeVisible();
      await expect(page.locator(".animate-spin")).toHaveCount(0);
    });
  });

  test.describe("error", () => {
    test.use({ scenario: "error" });
    test("alert with retry re-requests stats without reload", async ({ page, hits }) => {
      await page.goto("/dashboard");
      await expect(page.getByRole("alert").filter({ hasText: "Tentar novamente" })).toBeVisible();
      const before = hits["dashboard/stats"];
      await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
      await page.getByRole("button", { name: "Tentar novamente" }).click();
      await expect.poll(() => hits["dashboard/stats"]).toBeGreaterThan(before);
      expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
    });
  });
});

test.describe("PRD#5 command palette", () => {
  const input = (page: import("@playwright/test").Page) => page.getByRole("combobox");

  test("header search button opens it with focus in the input", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(input(page)).toBeFocused();
  });

  test.describe("keyboard (desktop)", () => {
    test.beforeEach(async ({ page, isMobile }) => {
      test.skip(!!isMobile, "needs a physical keyboard");
      await page.goto("/dashboard");
      await page.locator("header h1").waitFor();
      await page.keyboard.press("Control+K");
      await expect(input(page)).toBeFocused();
    });

    test("empty query lists actions and pages", async ({ page }) => {
      await expect(page.getByRole("group", { name: "Ações" })).toBeVisible();
      await expect(page.getByRole("group", { name: "Páginas" }).getByRole("option")).toHaveCount(4);
    });

    test("client by name, Enter navigates with q", async ({ page }) => {
      await page.keyboard.type("ana");
      await expect(page.getByRole("group", { name: "Clientes" }).getByRole("option", { name: /Ana Souza/ })).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/dashboard\/clients\?q=Ana(%20|\+)Souza/);
      await expect(page.getByRole("dialog")).toBeHidden();
    });

    test("client by digits of the phone", async ({ page }) => {
      await page.keyboard.type("98003");
      await expect(page.getByRole("option", { name: /Juliana Alves/ })).toBeVisible();
    });

    test("professional by name", async ({ page }) => {
      await page.keyboard.type("rafael");
      await page.getByRole("group", { name: "Profissionais" }).getByRole("option", { name: /Rafael Costa/ }).click();
      await expect(page).toHaveURL(/\/dashboard\/calendar\?professional=p2/);
    });

    test("page by name", async ({ page }) => {
      await page.keyboard.type("agenda");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/dashboard\/calendar$/);
    });

    test("arrows move aria-selected, Esc closes", async ({ page }) => {
      await page.keyboard.type("car");
      const opts = page.getByRole("option");
      await expect(opts.first()).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("ArrowDown");
      await expect(opts.nth(1)).toHaveAttribute("aria-selected", "true");
      await expect(opts.first()).toHaveAttribute("aria-selected", "false");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
    });

    test("Ctrl+K again toggles it closed", async ({ page }) => {
      await page.keyboard.press("Control+K");
      await expect(page.getByRole("dialog")).toBeHidden();
    });

    test("no results offers to register a client", async ({ page }) => {
      await page.keyboard.type("xyzw");
      await expect(page.getByText("Nada encontrado para “xyzw”")).toBeVisible();
      await page.getByRole("button", { name: "Cadastrar “xyzw” como cliente" }).click();
      // the clients page consumes ?new (T8): it opens the dialog prefilled and drops the param
      await expect(page).toHaveURL(/\/dashboard\/clients$/);
      await expect(page.getByRole("dialog").getByLabel("Nome completo")).toHaveValue("xyzw");
    });
  });
});
