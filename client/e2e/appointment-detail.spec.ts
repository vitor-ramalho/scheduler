import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

const API = /localhost:3020\/api\/appointments\/a\d+\/(details|status)$/;
const ev = (page: Page, name: RegExp | string) => page.getByRole("button", { name });
const gotoDay = async (page: Page) => {
  await page.goto("/dashboard/calendar");
  await page.getByRole("group", { name: "Visualização" }).getByRole("button", { name: "Dia" }).click();
  await ev(page, /Ana Souza/).waitFor();
};
const panel = (page: Page, name: string) => page.getByRole("dialog", { name });
const showCancelled = (page: Page) => page.getByRole("switch", { name: "Mostrar cancelados" });
const free = (dlg: ReturnType<Page["getByRole"]>) => dlg.getByRole("group", { name: "Horários livres neste dia" });

test("admin panel: client, professional, time, status control, notes, actions", async ({ page }) => {
  await gotoDay(page);
  await ev(page, /Ana Souza/).click();
  const p = panel(page, "Ana Souza");
  await expect(p).toContainText("Sex, 18 de dez · 09:00–09:30");
  await expect(p).toContainText("Dra. Carla Mendes");
  await expect(p.getByRole("radiogroup", { name: "Status" }).getByRole("radio")).toHaveCount(4);
  await expect(p.getByRole("radio", { name: "Agendado" })).toHaveAttribute("aria-checked", "true");
  await expect(p.getByLabel("Observações")).toHaveValue("Trazer exames anteriores.");
  await expect(p.getByRole("button", { name: "Remarcar" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Cancelar agendamento" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Fechar" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(p).toHaveCount(0);
  await expect(ev(page, /Ana Souza/)).toBeFocused();
});

test("remarcar moves the event without reload; client is fixed", async ({ page }) => {
  await gotoDay(page);
  await ev(page, /Ana Souza/).click();
  await panel(page, "Ana Souza").getByRole("button", { name: "Remarcar" }).click();
  const dlg = page.getByRole("dialog", { name: "Remarcar agendamento" });
  await expect(dlg.getByText("Ana Souza")).toBeVisible();
  await expect(dlg.getByRole("button", { name: "Trocar" })).toHaveCount(0);
  await expect(dlg.getByRole("button", { name: "+ Cliente novo" })).toHaveCount(0);
  await expect(dlg.getByRole("button", { name: "Salvar" })).toBeDisabled(); // nothing changed yet
  await expect(free(dlg).getByRole("button", { name: "09:00", exact: true })).toBeVisible(); // its own slot is not busy
  await free(dlg).getByRole("button", { name: "17:00" }).click();
  await expect(dlg.getByTestId("appointment-summary")).toHaveText("De Sex, 18 de dez · 09:00 → Sex, 18 de dez · 17:00");
  const req = page.waitForRequest((r) => r.method() === "PATCH" && /appointments\/a1\/details$/.test(r.url()));
  await dlg.getByRole("button", { name: "Salvar" }).click();
  const body = (await req).postDataJSON();
  expect(new Date(body.startDate).getTime()).toBe(new Date(2026, 11, 18, 17, 0).getTime());
  await expect(page.getByText("Agendamento remarcado")).toBeVisible();
  await expect(ev(page, /^17:00 Ana Souza/)).toBeVisible();
  await expect(ev(page, /^09:00 Ana Souza/)).toHaveCount(0);
});

test("409 shows the sentence with the clashing time and saves nothing", async ({ page }) => {
  await page.route(API, (r) => r.fulfill({
    status: 409,
    json: { statusCode: 409, code: "APPOINTMENT_CONFLICT", message: "conflict", conflictStart: new Date(2026, 11, 18, 10, 30).toISOString() },
  }));
  await gotoDay(page);
  await ev(page, /Ana Souza/).click();
  await panel(page, "Ana Souza").getByRole("button", { name: "Remarcar" }).click();
  const dlg = page.getByRole("dialog", { name: "Remarcar agendamento" });
  await free(dlg).getByRole("button", { name: "17:00" }).click();
  await dlg.getByRole("button", { name: "Salvar" }).click();
  await expect(dlg.getByRole("alert")).toHaveText("Dra. Carla Mendes já tem um atendimento às 10:30. Escolha um horário livre abaixo.");
  await expect(dlg).toBeVisible();
  await free(dlg).getByRole("button", { name: "17:30" }).click(); // picking another time clears the server error
  await expect(dlg.getByRole("alert")).toHaveCount(0);
  await dlg.getByRole("button", { name: "Cancelar" }).click();
  await expect(ev(page, /^09:00 Ana Souza/)).toBeVisible();
});

test("cancel asks for confirmation, removes the event, and the toggle brings it back", async ({ page }) => {
  await gotoDay(page);
  await expect(ev(page, /Pedro Santos/)).toHaveCount(0); // cancelled in the fixtures: hidden by default
  await ev(page, /Ana Souza/).click();
  await panel(page, "Ana Souza").getByRole("button", { name: "Cancelar agendamento" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Cancelar o agendamento de Ana Souza?" });
  await expect(confirm).toContainText("O cliente não é avisado.");
  await expect(confirm.getByRole("button", { name: "Manter" })).toBeFocused();
  await confirm.getByRole("button", { name: "Manter" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(panel(page, "Ana Souza")).toBeVisible();
  await panel(page, "Ana Souza").getByRole("button", { name: "Cancelar agendamento" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar agendamento" }).click();
  await expect(page.getByText("Agendamento cancelado", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(ev(page, /Ana Souza/)).toHaveCount(0);
  await showCancelled(page).click();
  await expect(ev(page, /Ana Souza — Cancelado/)).toBeVisible();
  await expect(ev(page, /Pedro Santos — Cancelado/)).toBeVisible();
});

test("status in 1 click shows on the grid as icon + text", async ({ page }) => {
  await gotoDay(page);
  await expect(ev(page, /Carlos Dias/)).toContainText("Faltou"); // 45 min: label as text
  await expect(ev(page, /Carlos Dias/).locator("svg")).toHaveCount(1);
  await expect(ev(page, /Ana Souza/).locator("svg")).toHaveCount(1); // 30 min: icon + name, label in aria-label
  await ev(page, /Bruno Lima/).click();
  const p = panel(page, "Bruno Lima");
  const req = page.waitForRequest((r) => r.method() === "PATCH" && /appointments\/a2\/status$/.test(r.url()));
  await p.getByRole("radio", { name: "Realizado" }).click();
  expect((await req).postDataJSON()).toEqual({ status: "realizado" });
  await expect(p.getByRole("radio", { name: "Realizado" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Status alterado para Realizado")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ev(page, /Bruno Lima — Realizado/)).toBeVisible();
});

test("a failed status change reverts the control and shows the error toast", async ({ page }) => {
  await page.route(API, (r) => r.fulfill({ status: 500, json: {} }));
  await gotoDay(page);
  await ev(page, /Bruno Lima/).click();
  const p = panel(page, "Bruno Lima");
  await p.getByRole("radio", { name: "Realizado" }).click();
  await expect(page.getByText("Não foi possível alterar o status. Tente de novo.")).toBeVisible();
  await expect(p.getByRole("radio", { name: "Confirmado" })).toHaveAttribute("aria-checked", "true");
  await expect(p.getByRole("radio", { name: "Realizado" })).toHaveAttribute("aria-checked", "false");
});

test("notes autosave on blur and persist when the panel is reopened", async ({ page }) => {
  await gotoDay(page);
  await ev(page, /Ana Souza/).click();
  const p = panel(page, "Ana Souza");
  await expect(p.getByText("Salvo automaticamente ao sair do campo")).toBeVisible();
  const req = page.waitForRequest((r) => r.method() === "PATCH" && /appointments\/a1\/details$/.test(r.url()));
  await p.getByLabel("Observações").fill("Prefere manhãs.");
  await p.getByLabel("Observações").blur();
  expect((await req).postDataJSON()).toEqual({ notes: "Prefere manhãs." });
  await expect(p.getByText("Salvo", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await ev(page, /Ana Souza/).click();
  await expect(panel(page, "Ana Souza").getByLabel("Observações")).toHaveValue("Prefere manhãs.");
});

test("a failed notes save keeps the text and offers retry", async ({ page }) => {
  await page.route(API, (r) => r.fulfill({ status: 500, json: {} }));
  await gotoDay(page);
  await ev(page, /Ana Souza/).click();
  const p = panel(page, "Ana Souza");
  await p.getByLabel("Observações").fill("Texto novo");
  await p.getByLabel("Observações").blur();
  await expect(p.getByText("Não foi possível salvar.")).toBeVisible();
  await expect(p.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
  await expect(p.getByLabel("Observações")).toHaveValue("Texto novo");
});

test("reativar brings a cancelled appointment back", async ({ page }) => {
  await gotoDay(page);
  await showCancelled(page).click();
  await ev(page, /Pedro Santos — Cancelado/).click();
  const p = panel(page, "Pedro Santos");
  await expect(p.getByRole("radiogroup")).toHaveCount(0);
  const req = page.waitForRequest((r) => r.method() === "PATCH" && /appointments\/a6\/status$/.test(r.url()));
  await p.getByRole("button", { name: "Reativar" }).click();
  expect((await req).postDataJSON()).toEqual({ status: "agendado" });
  await showCancelled(page).click(); // off again: reactivated stays visible
  await expect(ev(page, /Pedro Santos — Agendado/)).toBeVisible();
});

test.describe("staff", () => {
  test.use({ orgRole: "staff" });
  test("sees the status as read-only, no Cancelar; Remarcar and notes stay", async ({ page }) => {
    await gotoDay(page);
    await ev(page, /Ana Souza/).click();
    const p = panel(page, "Ana Souza");
    await expect(p.getByRole("radiogroup")).toHaveCount(0);
    await expect(p.getByText("Somente administradores da clínica alteram o status.")).toBeVisible();
    await expect(p.getByRole("button", { name: "Cancelar agendamento" })).toHaveCount(0);
    await expect(p.getByRole("button", { name: "Remarcar" })).toBeVisible();
    await expect(p.getByLabel("Observações")).toBeEditable();
  });
  test("cancelled appointment is read-only: no Reativar", async ({ page }) => {
    await gotoDay(page);
    await showCancelled(page).click();
    await ev(page, /Pedro Santos — Cancelado/).click();
    await expect(panel(page, "Pedro Santos").getByRole("button", { name: "Reativar" })).toHaveCount(0);
  });
});

test("month view: counts exclude cancelled, falta chip, cancelled chip only with the toggle", async ({ page }) => {
  await page.goto("/dashboard/calendar");
  await page.getByRole("group", { name: "Visualização" }).getByRole("button", { name: "Mês" }).click();
  const cell = page.getByRole("button", { name: /^sexta-feira, 18 de dezembro/ });
  await expect(cell).toContainText("4 agendamentos");
  await expect(cell).toContainText("1 falta");
  await expect(cell).not.toContainText("cancelado");
  await showCancelled(page).click();
  await expect(cell).toContainText("+1 cancelado");
});
