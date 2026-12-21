import { test, expect } from "./fixtures";
import type { Page, Request } from "@playwright/test";

const open = async (page: Page) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Novo agendamento" }).click();
  const dlg = page.getByRole("dialog", { name: "Novo agendamento" });
  await expect(dlg).toBeVisible();
  return dlg;
};
const free = (dlg: ReturnType<Page["getByRole"]>) => dlg.getByRole("group", { name: "Horários livres neste dia" });
const posts = (page: Page) => {
  const seen: Request[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && /localhost:3020\/api\//.test(r.url())) seen.push(r); });
  return seen;
};

test("opening from the header shows every section with p1 and 30 min preselected", async ({ page }) => {
  const dlg = await open(page);
  await expect(dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" })).toBeVisible();
  await expect(dlg.getByRole("radiogroup", { name: "Profissional" }).getByRole("radio", { name: "Dra. Carla Mendes" })).toHaveAttribute("aria-checked", "true");
  await expect(dlg.getByLabel("Data")).toHaveValue("2026-12-18");
  await expect(dlg.getByLabel("Horário", { exact: true })).toHaveValue("");
  await expect(free(dlg)).toBeVisible();
  await expect(dlg.getByRole("radiogroup", { name: "Duração" }).getByRole("radio", { name: "30 min" })).toHaveAttribute("aria-checked", "true");
  await expect(dlg.getByRole("button", { name: "Cancelar" })).toBeVisible();
  await expect(dlg.getByRole("button", { name: "Agendar" })).toBeVisible();
});

test("search: 'car' lists Carlos Dias, Enter selects, Trocar returns to search", async ({ page }) => {
  const dlg = await open(page);
  const box = dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" });
  await box.fill("car");
  await expect(dlg.getByRole("listbox").getByRole("option")).toHaveCount(1);
  await expect(dlg.getByRole("option", { name: /Carlos Dias/ })).toBeVisible();
  await box.press("Enter");
  await expect(dlg.getByText("Carlos Dias")).toBeVisible();
  await expect(dlg.getByText("(11) 9 8002-0002 · CPF 123.456.789-02")).toBeVisible();
  await expect(box).toHaveCount(0);
  await dlg.getByRole("button", { name: "Trocar" }).click();
  await expect(dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" })).toBeVisible();
});

test("free times for p1 on the 18th exclude 09:00 and 10:30 and include 11:00; a chip sets Horário and the summary", async ({ page }) => {
  const dlg = await open(page);
  const chips = free(dlg);
  await expect(chips.getByRole("button", { name: "11:00" })).toBeVisible();
  await expect(chips.getByRole("button", { name: "09:00", exact: true })).toHaveCount(0);
  await expect(chips.getByRole("button", { name: "10:30", exact: true })).toHaveCount(0);
  await expect(chips.getByRole("button", { name: "08:00", exact: true })).toHaveCount(0); // past (now is 08:40)
  await chips.getByRole("button", { name: "11:00" }).click();
  await expect(dlg.getByLabel("Horário", { exact: true })).toHaveValue("11:00");
  await expect(chips.getByRole("button", { name: "11:00" })).toHaveAttribute("aria-pressed", "true");
  await expect(dlg.getByTestId("appointment-summary")).toHaveText("Sex, 18 de dez · 11:00–11:30 com Dra. Carla Mendes");
  await dlg.getByRole("radio", { name: "1 h" }).click();
  await expect(dlg.getByTestId("appointment-summary")).toHaveText("Sex, 18 de dez · 11:00–12:00 com Dra. Carla Mendes");
});

test("a longer duration removes slots that would run into the next appointment", async ({ page }) => {
  const dlg = await open(page);
  await dlg.getByRole("radio", { name: "1 h" }).click();
  await expect(free(dlg).getByRole("button", { name: "09:30", exact: true })).toBeVisible(); // 09:30-10:30 ends where 10:30 starts
  await expect(free(dlg).getByRole("button", { name: "10:00", exact: true })).toHaveCount(0);
  await expect(free(dlg).getByRole("button", { name: "11:00", exact: true })).toBeVisible();
});

test("picking a busy time shows the conflict and does not submit", async ({ page }) => {
  const dlg = await open(page);
  const sent = posts(page);
  await dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" }).fill("car");
  await dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" }).press("Enter");
  await dlg.getByLabel("Horário", { exact: true }).fill("09:00");
  await expect(dlg.getByRole("alert")).toHaveText("Dra. Carla Mendes já tem um atendimento às 09:00. Escolha um horário livre abaixo.");
  await dlg.getByRole("button", { name: "Agendar" }).click();
  await page.waitForTimeout(300);
  expect(sent).toHaveLength(0);
  await expect(dlg).toBeVisible();
});

test("submitting without a client or time shows inline errors", async ({ page }) => {
  const dlg = await open(page);
  await dlg.getByRole("button", { name: "Agendar" }).click();
  await expect(dlg.getByRole("alert").filter({ hasText: "Escolha um cliente ou cadastre um novo." })).toBeVisible();
  await expect(dlg.getByRole("alert").filter({ hasText: "Escolha um horário." })).toBeVisible();
});

test("existing client: POST appointment, success toast, dialog closes", async ({ page }) => {
  const dlg = await open(page);
  await dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" }).fill("car");
  await dlg.getByRole("option", { name: /Carlos Dias/ }).click();
  await free(dlg).getByRole("button", { name: "11:00" }).click();
  const req = page.waitForRequest((r) => r.method() === "POST" && /\/api\/appointments\/p1$/.test(r.url()));
  await dlg.getByRole("button", { name: "Agendar" }).click();
  const body = (await req).postDataJSON();
  expect(body).toMatchObject({ clientId: "c3" });
  expect(new Date(body.startDate).getTime()).toBe(new Date(2026, 11, 18, 11, 0).getTime());
  expect(new Date(body.endDate).getTime()).toBe(new Date(2026, 11, 18, 11, 30).getTime());
  await expect(page.getByText("Agendamento criado")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("+ Cliente novo: POST /clients then POST appointment", async ({ page }) => {
  const dlg = await open(page);
  const sent = posts(page);
  await dlg.getByRole("button", { name: "+ Cliente novo" }).click();
  await dlg.getByRole("button", { name: "Agendar" }).click();
  await expect(dlg.getByRole("alert").filter({ hasText: "Informe o nome do cliente." })).toBeVisible();
  await dlg.getByLabel("Nome completo").fill("Paula Nova");
  await dlg.getByLabel("Telefone").fill("11987654321");
  await dlg.getByLabel("CPF (opcional)").fill("52998224725");
  await expect(dlg.getByLabel("CPF (opcional)")).toHaveValue("529.982.247-25");
  await dlg.getByLabel("E-mail").fill("paula@exemplo.com");
  await free(dlg).getByRole("button", { name: "16:00" }).click();
  await dlg.getByRole("button", { name: "Agendar" }).click();
  await expect(page.getByText("Agendamento criado")).toBeVisible();
  expect(sent.map((r) => new URL(r.url()).pathname)).toEqual(["/api/clients", "/api/appointments/p1"]);
  expect(sent[0].postDataJSON()).toMatchObject({ name: "Paula Nova", phone: "11987654321", identifier: "52998224725" });
  expect(sent[1].postDataJSON()).toMatchObject({ clientId: "c-new" });
});

test("an unknown CPF offers to register a client with it", async ({ page }) => {
  const dlg = await open(page);
  await dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" }).fill("529.982.247-25");
  await expect(dlg.getByText("Nenhum cliente encontrado.")).toBeVisible();
  await dlg.getByRole("button", { name: "+ Cadastrar cliente com este CPF" }).click();
  await expect(dlg.getByLabel("CPF (opcional)")).toHaveValue("529.982.247-25");
});

test("reopening starts clean", async ({ page }) => {
  const dlg = await open(page);
  await dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" }).fill("car");
  await dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" }).press("Enter");
  await dlg.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Novo agendamento" }).click();
  await expect(page.getByRole("dialog").getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" })).toHaveValue("");
});

test("empty agenda slot click prefills date, time and the selected professional", async ({ page }) => {
  await page.goto("/dashboard/calendar?professional=p2");
  await page.getByRole("button", { name: /^Agendar em sexta-feira, 18 de dezembro/ }).click({ position: { x: 20, y: 98 } });
  const dlg = page.getByRole("dialog", { name: "Novo agendamento" });
  await expect(dlg.getByLabel("Data")).toHaveValue("2026-12-18");
  await expect(dlg.getByLabel("Horário", { exact: true })).toHaveValue("10:00");
  await expect(dlg.getByRole("radio", { name: "Rafael Costa" })).toHaveAttribute("aria-checked", "true");
});

test("the appointment detail panel has an accessible name", async ({ page }) => {
  await page.goto("/dashboard/calendar");
  await page.getByRole("button", { name: "Semana" }).click();
  await page.getByRole("button", { name: /Ana Souza/ }).click();
  await expect(page.getByRole("dialog", { name: "Ana Souza" })).toBeVisible();
});
