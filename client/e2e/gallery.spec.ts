import { test } from "./fixtures";
import type { Page } from "@playwright/test";
import type { Scenario } from "./mocks";

const PAGES = { overview: "/dashboard", calendar: "/dashboard/calendar", clients: "/dashboard/clients", professionals: "/dashboard/professionals" };
const SCENARIOS: Scenario[] = ["filled", "empty", "loading", "error"];

const shot = (page: Page, project: string, name: string) =>
  page.screenshot({ path: `e2e/gallery/${project}/${name}.png`, fullPage: true });

test.describe("@gallery", () => {
  for (const scenario of SCENARIOS) {
    test.describe(scenario, () => {
      test.use({ scenario });
      for (const [name, path] of Object.entries(PAGES)) {
        test(`${name}-${scenario}`, async ({ page }, info) => {
          await page.goto(path);
          await page.locator("header h1").waitFor();
          // no "settled" signal exists for pending/empty/error states; brief wait so renders/transitions finish before capture
          await page.waitForTimeout(500);
          await shot(page, info.project.name, `${name}-${scenario}`);
        });
      }
    });
  }

  test("sidebar-collapsed", async ({ page, isMobile }, info) => {
    test.skip(!!isMobile);
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Recolher menu" }).click();
    await shot(page, info.project.name, "sidebar-collapsed");
  });

  test("drawer-open", async ({ page, isMobile }, info) => {
    test.skip(!isMobile);
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.getByRole("dialog").waitFor();
    await shot(page, info.project.name, "drawer-open");
  });

  test("account-menu-open", async ({ page }, info) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Menu da conta" }).click();
    await page.getByRole("menu").waitFor();
    await shot(page, info.project.name, "account-menu-open");
  });

  test("appointment-dialog-open", async ({ page }, info) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Novo agendamento" }).click();
    await page.getByRole("dialog").waitFor();
    await shot(page, info.project.name, "appointment-dialog-open");
  });
});
