import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

const PAGES = ["/dashboard", "/dashboard/calendar", "/dashboard/clients", "/dashboard/professionals", "/dashboard/services", "/dashboard/lembretes"];
const LINKS = ["Visão geral", "Agenda", "Clientes", "Profissionais", "Serviços", "Lembretes"];

test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "desktop only"));

const focusedName = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    return (e?.getAttribute("aria-label") || e?.textContent || "").trim();
  });

for (const path of PAGES) {
  test(`every button has an accessible name: ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("header h1")).toBeVisible();
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll("button, [role=button]")]
        .filter((b) => {
          const el = b as HTMLElement;
          return !(el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.textContent?.trim() || el.title);
        })
        .map((b) => (b as HTMLElement).outerHTML.slice(0, 120)),
    );
    expect(unnamed).toEqual([]);
  });
}

test("Tab reaches sidebar links, search and Novo agendamento in order", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.locator("header h1")).toBeVisible();
  const seen: string[] = [];
  for (let i = 0; i < 12 && !seen.includes("Novo agendamento"); i++) {
    await page.keyboard.press("Tab");
    seen.push(await focusedName(page));
  }
  const at = [...LINKS, "Buscar", "Novo agendamento"].map((n) => seen.findIndex((s) => s.startsWith(n)));
  expect(at.every((i) => i >= 0)).toBe(true);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
});

test("Enter activates each sidebar link", async ({ page }) => {
  await page.goto("/dashboard");
  for (const [i, name] of LINKS.entries()) {
    await page.locator("aside nav").getByRole("link", { name, exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`${["/dashboard$", "/calendar", "/clients", "/professionals", "/services", "/lembretes"][i]}`));
  }
});

test("Escape closes the palette and the appointment dialog, focus returns to the trigger", async ({ page }) => {
  await page.goto("/dashboard");
  const search = page.getByRole("button", { name: "Buscar", exact: true });
  await search.focus();
  await page.keyboard.press("Enter");
  const palette = page.getByRole("dialog", { name: "Busca global" });
  await expect(palette).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
  await expect(search).toBeFocused();

  const novo = page.getByRole("button", { name: "Novo agendamento" });
  await novo.focus();
  await page.keyboard.press("Enter");
  const dlg = page.getByRole("dialog", { name: "Novo agendamento" });
  await expect(dlg).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  await expect(novo).toBeFocused();
});
