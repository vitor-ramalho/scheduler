import { test, expect } from "./fixtures";

const PAGES = [
  { path: "/dashboard", title: "Visão geral" },
  { path: "/dashboard/calendar", title: "Agenda" },
  { path: "/dashboard/clients", title: "Clientes" },
  { path: "/dashboard/professionals", title: "Profissionais" },
];

const sidebarNav = (page: import("@playwright/test").Page) => page.locator("aside nav");

test.describe("PRD#1 active page + title", () => {
  for (const { path, title } of PAGES) {
    test(`${path}`, async ({ page, isMobile }) => {
      test.skip(!!isMobile, "sidebar is hidden on mobile; drawer covered below");
      await page.goto(path);
      await expect(sidebarNav(page).locator("[aria-current=page]")).toHaveCount(1);
      await expect(sidebarNav(page).getByRole("link", { name: title })).toHaveAttribute("aria-current", "page");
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
  expect(new Set(icons).size).toBe(4);
});

test("PRD#3 collapse persists after reload", async ({ page, isMobile }) => {
  test.skip(!!isMobile);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Recolher menu" }).click();
  const aside = page.locator("aside");
  await expect(aside.getByText("Agenda")).toBeHidden();
  for (const { title } of PAGES) await expect(aside.getByRole("link", { name: title })).toBeVisible();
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

// T5 — command palette not built yet
test.fixme("PRD#5 Ctrl+K opens the command palette", async ({ page }) => {
  await page.goto("/dashboard");
  await page.keyboard.press("Control+K");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.type("Ana");
  await expect(page.getByRole("option", { name: /Ana Souza/ })).toBeVisible();
});
