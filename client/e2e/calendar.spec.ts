import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

const title = (page: Page) => page.locator("main h2");
const view = (page: Page, name: string) => page.getByRole("group", { name: "Visualização" }).getByRole("button", { name });
const friday = (page: Page) => page.getByRole("button", { name: /^Agendar em sexta-feira, 18 de dezembro/ });
// phones open on the day view; week-based checks switch explicitly
const gotoWeek = async (page: Page, url = "/dashboard/calendar") => {
  await page.goto(url);
  await view(page, "Semana").click();
  await expect(view(page, "Semana")).toHaveAttribute("aria-pressed", "true");
};

test("default view: Semana on desktop, Dia on phones; today highlighted", async ({ page, isMobile }) => {
  await page.goto("/dashboard/calendar");
  if (isMobile) {
    await expect(view(page, "Dia")).toHaveAttribute("aria-pressed", "true");
    await expect(title(page)).toHaveText("Sexta-feira, 18 de dezembro de 2026");
  } else {
    await expect(title(page)).toHaveText("14 – 20 de dezembro de 2026");
    await expect(view(page, "Semana")).toHaveAttribute("aria-pressed", "true");
  }
  const today = page.getByTestId("today-circle");
  await expect(today).toHaveText("18");
  expect(await today.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(15, 118, 110)");
});

test("events show 24h times (short ones: start + name, range in the tooltip) and no AM/PM", async ({ page }) => {
  await gotoWeek(page);
  const ev = page.getByRole("button", { name: /Ana Souza/ });
  await expect(ev).toContainText("09:00");
  await expect(ev).toHaveAttribute("title", "Ana Souza · 09:00–09:30 · Agendado");
  await expect(page.getByRole("button", { name: /Bruno Lima/ })).toHaveAttribute("title", "Bruno Lima · 10:30–11:00 · Confirmado");
  expect(await page.locator("body").innerText()).not.toMatch(/\b[AP]M\b/i);
  await ev.click();
  await expect(page.getByRole("dialog")).toContainText("09:00–09:30");
});

test("Dia / Mês switch update title and aria-pressed; prev/next/Hoje navigate", async ({ page }) => {
  await page.goto("/dashboard/calendar");
  await view(page, "Dia").click();
  await expect(title(page)).toHaveText("Sexta-feira, 18 de dezembro de 2026");
  await expect(view(page, "Dia")).toHaveAttribute("aria-pressed", "true");
  await expect(view(page, "Semana")).toHaveAttribute("aria-pressed", "false");
  await view(page, "Mês").click();
  await expect(title(page)).toHaveText("Dezembro de 2026");
  await view(page, "Semana").click();
  await page.getByRole("button", { name: "Próximo período" }).click();
  await expect(title(page)).toHaveText("21 – 27 de dezembro de 2026");
  await page.getByRole("button", { name: "Período anterior" }).click();
  await page.getByRole("button", { name: "Período anterior" }).click();
  await expect(title(page)).toHaveText("7 – 13 de dezembro de 2026");
  await page.getByRole("button", { name: "Hoje" }).click();
  await expect(title(page)).toHaveText("14 – 20 de dezembro de 2026");
});

test("clicking an empty slot opens the appointment dialog with the clicked time", async ({ page }) => {
  await page.goto("/dashboard/calendar");
  const col = friday(page);
  await col.hover({ position: { x: 20, y: 98 } });
  await expect(page.getByTestId("slot-hint")).toHaveText("+ 10:00 Agendar");
  await col.click({ position: { x: 20, y: 98 } });
  await expect(page.getByRole("dialog")).toBeVisible(); // prefilled date/time/professional: asserted in appointment-modal.spec.ts
});

test("keyboard: focus a day, arrows choose the time, Enter opens the dialog", async ({ page }) => {
  await page.goto("/dashboard/calendar");
  const col = friday(page);
  await col.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("button", { name: "Agendar em sexta-feira, 18 de dezembro às 09:00" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("?professional=p2 selects that professional", async ({ page }) => {
  await gotoWeek(page, "/dashboard/calendar?professional=p2");
  await expect(page.getByRole("button", { name: "Profissional" })).toContainText("Rafael Costa");
  await expect(page.getByText("Nenhum agendamento nesta semana")).toBeVisible(); // p2 has none in the mock
});

test("professional filter switches via the URL", async ({ page }) => {
  await page.goto("/dashboard/calendar");
  await page.getByRole("button", { name: "Profissional" }).click();
  await page.getByRole("menuitemradio", { name: "Dra. Lúcia Prado" }).click();
  await expect(page).toHaveURL(/professional=p3/);
  await expect(page.getByRole("button", { name: "Profissional" })).toContainText("Lúcia");
});

test("QA2#2 the last chosen professional survives reopening the agenda; the URL still wins", async ({ page }) => {
  await page.goto("/dashboard/calendar");
  await page.getByRole("button", { name: "Profissional" }).click();
  await page.getByRole("menuitemradio", { name: "Dra. Lúcia Prado" }).click();
  await expect(page).toHaveURL(/professional=p3/);
  await page.goto("/dashboard/calendar");
  await expect(page.getByRole("button", { name: "Profissional" })).toContainText("Lúcia");
  await page.goto("/dashboard/calendar?professional=p2");
  await expect(page.getByRole("button", { name: "Profissional" })).toContainText("Rafael Costa");
  await page.goto("/dashboard/calendar"); // a URL choice is remembered too
  await expect(page.getByRole("button", { name: "Profissional" })).toContainText("Rafael Costa");
});

test("QA2#2 a remembered professional that no longer exists falls back to the first", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("calendar-professional", "gone"));
  await page.goto("/dashboard/calendar");
  await expect(page.getByRole("button", { name: "Profissional" })).toContainText("Dra. Carla Mendes");
});

test("QA2#5 short events in the week show a compact name; the full name stays in title and aria-label", async ({ page, isMobile }) => {
  test.skip(isMobile, "week columns checked on desktop");
  await gotoWeek(page);
  const ev = page.getByRole("button", { name: "09:00 Ana Souza — Agendado" });
  await expect(ev).toHaveText(/09:00\s*Ana S\./);
  await expect(ev).toHaveAttribute("title", "Ana Souza · 09:00–09:30 · Agendado");
  const name = ev.locator("span").last();
  expect(await name.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true); // not truncated
});

test("month cell shows the count and goes to the day view", async ({ page }) => {
  await page.goto("/dashboard/calendar");
  await view(page, "Mês").click();
  const cell = page.getByRole("button", { name: "sexta-feira, 18 de dezembro, 4 agendamentos, 1 falta" });
  await expect(cell).toContainText("4 agendamentos");
  await cell.click();
  await expect(title(page)).toHaveText("Sexta-feira, 18 de dezembro de 2026");
  await expect(view(page, "Dia")).toHaveAttribute("aria-pressed", "true");
});

test.describe("states", () => {
  test("appointments error shows an alert and retry re-requests", async ({ page }) => {
    let calls = 0; // own route overrides the shared mock, so it does the counting
    await page.route(/localhost:3020\/api\/appointments\/p1/, (r) => { calls++; return r.fulfill({ status: 500, json: {} }); });
    await gotoWeek(page);
    const alert = page.locator("main").getByRole("alert");
    await expect(alert).toContainText("Não foi possível carregar os agendamentos desta semana.");
    const before = calls;
    await alert.getByRole("button", { name: "Tentar novamente" }).click();
    await expect.poll(() => calls).toBeGreaterThan(before);
  });

  test("appointments loading draws the grid with skeletons", async ({ page }) => {
    await page.route(/localhost:3020\/api\/appointments\/p1/, () => {});
    await page.goto("/dashboard/calendar");
    await expect(page.locator("main .animate-pulse").first()).toBeVisible();
    await expect(page.getByTestId("today-circle")).toBeVisible();
  });

  test.describe("no professionals", () => {
    test.use({ scenario: "empty" });
    test("shows the empty state linking to the create dialog", async ({ page }) => {
      await page.goto("/dashboard/calendar");
      await expect(page.getByText("Cadastre um profissional para começar a agendar")).toBeVisible();
      await expect(page.getByRole("link", { name: "Cadastrar profissional" })).toHaveAttribute("href", "/dashboard/professionals?new=1");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });
  });
});

test("QA#7 Dia from the week view: today when visible, else the week's first day", async ({ page }) => {
  await gotoWeek(page);
  await view(page, "Dia").click();
  await expect(title(page)).toHaveText("Sexta-feira, 18 de dezembro de 2026");
  await view(page, "Semana").click();
  await page.getByRole("button", { name: "Próximo período" }).click();
  await view(page, "Dia").click();
  await expect(title(page)).toHaveText("Segunda-feira, 21 de dezembro de 2026");
});

test("QA#10 the chosen view survives a reload", async ({ page }) => {
  await page.goto("/dashboard/calendar");
  await view(page, "Mês").click();
  await page.reload();
  await expect(view(page, "Mês")).toHaveAttribute("aria-pressed", "true");
});

test("QA#10 no slot hint is left on the grid after booking with the mouse", async ({ page }) => {
  await page.goto("/dashboard/calendar");
  await friday(page).click({ position: { x: 20, y: 98 } });
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("slot-hint")).toHaveCount(0);
});
