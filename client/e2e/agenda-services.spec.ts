import { test, expect } from "./fixtures";
import { clients } from "./mocks";
import type { Page } from "@playwright/test";

const openModal = async (page: Page) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Novo agendamento" }).click();
  const dlg = page.getByRole("dialog", { name: "Novo agendamento" });
  await expect(dlg).toBeVisible();
  return dlg;
};
const profs = (dlg: ReturnType<Page["getByRole"]>) => dlg.getByRole("radiogroup", { name: "Profissional" }).getByRole("radio");
const service = (dlg: ReturnType<Page["getByRole"]>) => dlg.getByLabel("Serviço");

test("without a service the modal is the one we had: all professionals, manual duration", async ({ page }) => {
  const dlg = await openModal(page);
  await expect(profs(dlg)).toHaveCount(3);
  await expect(dlg.getByRole("radiogroup", { name: "Duração" })).toBeVisible();
  await expect(dlg.getByText("Só quem faz este serviço.")).toHaveCount(0);
});

test.describe("no services registered", () => {
  test.use({ scenario: "empty" });
  test("the Serviço field is not shown", async ({ page }) => {
    const dlg = await openModal(page);
    await expect(dlg.getByLabel("Serviço")).toHaveCount(0);
  });
});

test("4a a service filters the professionals, hides the manual duration and sets the end", async ({ page }) => {
  const dlg = await openModal(page);
  await expect(service(dlg)).toContainText("Canal · 1 h 30 min");
  await expect(service(dlg)).not.toContainText("Ortodontia"); // inactive
  await service(dlg).selectOption({ label: "Canal · 1 h 30 min" });
  await expect(profs(dlg)).toHaveCount(1);
  await expect(profs(dlg).first()).toHaveText("Dra. Carla Mendes");
  await expect(profs(dlg).first()).toHaveAttribute("aria-checked", "true"); // she was already chosen and does the service
  await expect(dlg.getByText("Só quem faz este serviço.")).toBeVisible();
  await expect(dlg.getByRole("radiogroup", { name: "Duração" })).toHaveCount(0);
  await dlg.getByLabel("Horário", { exact: true }).fill("12:00");
  await expect(dlg.getByTestId("appointment-summary")).toContainText("12:00 – 13:30 (1 h 30 min, pela duração do serviço)");
});

test("a professional who does not do the service is cleared with the notice", async ({ page }) => {
  const dlg = await openModal(page);
  await profs(dlg).nth(1).click(); // Rafael: Limpeza yes, Canal no
  await service(dlg).selectOption({ label: "Limpeza · 30 min" });
  await expect(profs(dlg).nth(1)).toHaveAttribute("aria-checked", "true");
  await service(dlg).selectOption({ label: "Canal · 1 h 30 min" });
  await expect(dlg.getByText("Escolha um profissional que faça este serviço")).toBeVisible();
  await expect(profs(dlg)).toHaveCount(1);
  await expect(profs(dlg).first()).toHaveAttribute("aria-checked", "false");
  await profs(dlg).first().click();
  await expect(dlg.getByText("Escolha um profissional que faça este serviço")).toHaveCount(0);
  await service(dlg).selectOption({ label: "Sem serviço" });
  await expect(profs(dlg)).toHaveCount(3);
  await expect(dlg.getByRole("radiogroup", { name: "Duração" })).toBeVisible();
});

test("booking with a service sends serviceId and the computed end", async ({ page }) => {
  const bodies: Record<string, unknown>[] = [];
  await page.route(/localhost:3020\/api\/appointments\/p1$/, (r) => {
    if (r.request().method() === "POST") { bodies.push(r.request().postDataJSON()); return r.fulfill({ json: { id: "a-new" } }); }
    return r.fallback();
  });
  const dlg = await openModal(page);
  await dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" }).fill("ana");
  await dlg.getByRole("option", { name: new RegExp(clients[0].name) }).click();
  await service(dlg).selectOption({ label: "Canal · 1 h 30 min" });
  await dlg.getByLabel("Horário", { exact: true }).fill("12:00");
  await dlg.getByRole("button", { name: "Agendar" }).click();
  await expect(page.getByText("Agendamento criado").or(page.getByRole("status")).first()).toBeVisible();
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({ serviceId: "s2", duration: 90, startDate: new Date(2026, 11, 18, 12, 0).toISOString(), endDate: new Date(2026, 11, 18, 13, 30).toISOString() });
});

const whatsappAppt = (extra = {}) => ({
  id: "a1", clientId: "c1", startDate: new Date(2026, 11, 18, 9).toISOString(), endDate: new Date(2026, 11, 18, 10).toISOString(),
  status: "confirmado", notes: null, client: clients[0],
  service: { id: "s1", name: "Limpeza", durationMin: 30 }, source: "whatsapp", createdAt: new Date(2026, 11, 17, 9, 15).toISOString(), ...extra,
});
const openDay = async (page: Page, appts: unknown[]) => {
  await page.route(/localhost:3020\/api\/appointments\/p1$/, (r) => r.fulfill({ json: appts }));
  await page.goto("/dashboard/calendar");
  await page.getByRole("group", { name: "Visualização" }).getByRole("button", { name: "Dia" }).click();
};

test("4b a WhatsApp booking carries the badge and 'service · status' on line 2", async ({ page }) => {
  await openDay(page, [whatsappAppt(), whatsappAppt({ id: "a2", source: "agenda", service: null, startDate: new Date(2026, 11, 18, 11).toISOString(), endDate: new Date(2026, 11, 18, 12).toISOString() })]);
  const ev = page.getByRole("button", { name: /09:00 Ana Souza/ });
  await expect(ev).toContainText("WhatsApp");
  await expect(ev).toContainText("Limpeza · Confirmado");
  await expect(page.getByRole("button", { name: /11:00 Ana Souza/ })).not.toContainText("WhatsApp");
});

test("4c the detail panel shows Serviço, Origem and a Lembretes summary", async ({ page }) => {
  const at = (h: number) => new Date(2026, 11, 17, h).toISOString();
  const row = (id: string, channel: string, status: string, response: string | null = null) =>
    ({ id, appointmentId: "a1", appointmentStart: at(9), clientName: "Ana Souza", channel, kind: "lembrete_24h", status, attempts: 1, error: null, response, updatedAt: at(9) });
  await page.route(/localhost:3020\/api\/reminders\/history/, (r) => r.fulfill({ json: { items: [row("r1", "whatsapp", "entregue"), row("r2", "email", "enviado"), row("r3", "whatsapp", "respondido", "Confirmar")], total: 3, pageSize: 20 } }));
  await openDay(page, [whatsappAppt()]);
  await page.getByRole("button", { name: /09:00 Ana Souza/ }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText("Limpeza · 30 min")).toBeVisible();
  await expect(panel.getByText("Marcado pelo cliente em 17/12/2026 às 09:15")).toBeVisible();
  await expect(panel.getByText("WhatsApp entregue 17/12 09:00")).toBeVisible();
  await expect(panel.getByText("Cliente confirmou pelo WhatsApp")).toBeVisible();
});
