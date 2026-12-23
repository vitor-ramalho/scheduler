import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

const open = async (page: Page, name: string) => {
  await page.goto("/dashboard/professionals");
  await page.getByRole("button", { name: `Editar ${name}` }).click();
  const dlg = page.getByRole("dialog", { name: "Editar profissional" });
  await expect(dlg).toBeVisible();
  return dlg;
};
const day = (dlg: ReturnType<Page["getByRole"]>, name: string) => dlg.getByRole("switch", { name });
const putBodies = (page: Page) => {
  const bodies: { workingHours: { weekday: number; start: string; end: string }[] }[] = [];
  page.route(/localhost:3020\/api\/professionals\/p\d/, (r) => {
    if (r.request().method() === "PUT") { bodies.push(r.request().postDataJSON()); return r.fulfill({ json: {} }); }
    return r.fallback();
  });
  return bodies;
};

test("2a shows the 7 days: ranges for working days, 'Não atende' for the others", async ({ page }) => {
  const dlg = await open(page, "Dra. Carla Mendes");
  await expect(dlg.getByText("Expediente")).toBeVisible();
  await expect(dlg.getByText("Usado para oferecer horários no WhatsApp.")).toBeVisible();
  await expect(dlg.getByRole("switch")).toHaveCount(9); // 7 days + 2 online-booking toggles
  await expect(day(dlg, "segunda")).toHaveAttribute("aria-checked", "true");
  await expect(dlg.getByLabel("Início de segunda")).toHaveCount(2);
  await expect(dlg.getByLabel("Início de segunda").first()).toHaveValue("08:00");
  await expect(day(dlg, "sábado")).toHaveAttribute("aria-checked", "false");
  await expect(dlg.getByText("Não atende")).toHaveCount(2);
  await expect(dlg.getByText("Sem expediente, este profissional não aparece")).toHaveCount(0);
});

test("2b a professional without hours gets the note until a day is turned on", async ({ page }) => {
  const dlg = await open(page, "Rafael Costa");
  const note = dlg.getByText("Sem expediente, este profissional não aparece no agendamento pelo WhatsApp. Na Agenda tudo continua igual.");
  await expect(note).toBeVisible();
  await day(dlg, "segunda").click();
  await expect(note).toBeHidden();
  await expect(dlg.getByLabel("Início de segunda")).toHaveValue("08:00");
});

test("2c overlapping or reversed ranges show the error and Salvar sends nothing", async ({ page }) => {
  const puts = putBodies(page);
  const dlg = await open(page, "Rafael Costa");
  await day(dlg, "segunda").click();
  await dlg.getByRole("button", { name: "Adicionar faixa em segunda" }).click(); // 12:00-16:00
  await dlg.getByLabel("Início de segunda").nth(1).selectOption("11:00");
  await expect(dlg.getByText("As faixas de segunda se sobrepõem.")).toBeVisible();
  await dlg.getByRole("button", { name: "Salvar profissional" }).click();
  await expect(dlg).toBeVisible();
  await dlg.getByLabel("Fim de segunda").nth(1).selectOption("11:00");
  await expect(dlg.getByText("O fim precisa ser depois do início.")).toBeVisible();
  await dlg.getByRole("button", { name: "Salvar profissional" }).click();
  expect(puts).toHaveLength(0);
});

test("saving sends the weekly ranges; a day turned off is dropped; Copiar segunda fills Tue-Fri", async ({ page }) => {
  const puts = putBodies(page);
  const dlg = await open(page, "Rafael Costa");
  await day(dlg, "segunda").click();
  await dlg.getByLabel("Fim de segunda").selectOption("13:15");
  await dlg.getByRole("button", { name: "Copiar segunda para os dias úteis" }).click();
  for (const d of ["terça", "quarta", "quinta", "sexta"]) await expect(day(dlg, d)).toHaveAttribute("aria-checked", "true");
  await expect(day(dlg, "sábado")).toHaveAttribute("aria-checked", "false");
  await day(dlg, "sexta").click(); // off: its ranges leave only at save
  await dlg.getByRole("button", { name: "Salvar profissional" }).click();
  await expect(page.getByText("Profissional atualizado")).toBeVisible();
  expect(puts).toHaveLength(1);
  const sorted = [...puts[0].workingHours].sort((a, b) => a.weekday - b.weekday);
  expect(sorted).toEqual([1, 2, 3, 4].map((weekday) => ({ weekday, start: "08:00", end: "13:15" })));
});
