import { test, expect } from "./fixtures";
import { clients } from "./mocks";
import type { Page } from "@playwright/test";

const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).toISOString();
const withClient = async (page: Page, patch: Record<string, unknown>) => {
  await page.route(/localhost:3020\/api\/clients$/, (r) => (r.request().method() === "GET"
    ? r.fulfill({ json: [{ ...clients[0], ...patch }, ...clients.slice(1)] })
    : r.fallback()));
};
const openEdit = async (page: Page) => {
  await page.goto("/dashboard/clients");
  await page.getByRole("button", { name: "Editar Ana Souza" }).click();
  return page.getByRole("dialog", { name: "Editar cliente" });
};

test("3a new client: e-mail is optional, consent starts unticked with the help text; saves without e-mail", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route(/localhost:3020\/api\/clients$/, (r) => {
    if (r.request().method() === "POST") { bodies.push(r.request().postDataJSON()); return r.fulfill({ json: { id: "c-new" } }); }
    return r.fallback();
  });
  await page.goto("/dashboard/clients");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByText("(opcional)").first()).toBeVisible();
  await expect(dlg.getByRole("checkbox", { name: "Aceita receber lembretes por WhatsApp" })).not.toBeChecked();
  await expect(dlg.getByText("Marque só se o cliente concordou. Sem isso ele recebe só e-mail.")).toBeVisible();
  await dlg.getByLabel("Nome completo").fill("Lucas Prado");
  await dlg.getByLabel("Telefone").fill("(11) 91111-1111");
  await dlg.getByRole("checkbox", { name: "Aceita receber lembretes por WhatsApp" }).check();
  await dlg.getByRole("button", { name: "Salvar cliente" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();
  expect(bodies).toEqual([expect.objectContaining({ name: "Lucas Prado", email: null, whatsappConsent: true })]);
});

test("a typed e-mail must still be valid", async ({ page }) => {
  await page.goto("/dashboard/clients");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Nome completo").fill("Lucas Prado");
  await dlg.getByLabel("Telefone").fill("(11) 91111-1111");
  await dlg.getByLabel("E-mail").fill("lucas@");
  await dlg.getByRole("button", { name: "Salvar cliente" }).click();
  await expect(dlg.getByText("Informe um e-mail válido.")).toBeVisible();
});

test("3b consent by reception shows who and when; without the name it still shows when", async ({ page }) => {
  await withClient(page, { whatsappConsentAt: at(18, 14, 3), whatsappConsentSource: "recepcao", whatsappConsentByName: "Marina Alves" });
  const dlg = await openEdit(page);
  await expect(dlg.getByRole("checkbox", { name: "Aceita receber lembretes por WhatsApp" })).toBeChecked();
  await expect(dlg.getByText("Registrado por Marina Alves em 18/12/2026 às 14:03.")).toBeVisible();
});

test("3b without the user's name", async ({ page }) => {
  await withClient(page, { whatsappConsentAt: at(18, 14, 3), whatsappConsentSource: "recepcao" });
  const dlg = await openEdit(page);
  await expect(dlg.getByText("Registrado em 18/12/2026 às 14:03.")).toBeVisible();
});

test("3c consent given through WhatsApp", async ({ page }) => {
  await withClient(page, { whatsappConsentAt: at(19, 9, 12), whatsappConsentSource: "whatsapp" });
  const dlg = await openEdit(page);
  await expect(dlg.getByText("O cliente iniciou uma conversa pelo WhatsApp em 19/12/2026 às 09:12.")).toBeVisible();
});

test("3d opted out with SAIR: unticked + amber note, which goes away when ticked again", async ({ page }) => {
  await withClient(page, { whatsappConsentAt: at(10, 9, 0), whatsappConsentSource: "recepcao", whatsappOptOutAt: at(20, 10, 40) });
  const dlg = await openEdit(page);
  const box = dlg.getByRole("checkbox", { name: "Aceita receber lembretes por WhatsApp" });
  await expect(box).not.toBeChecked();
  await expect(dlg.getByText("O cliente respondeu SAIR em 20/12/2026 às 10:40 e não recebe mensagens automáticas. Marque de novo só se ele pedir para voltar.")).toBeVisible();
  await box.check();
  await expect(dlg.getByText("O cliente respondeu SAIR")).toBeHidden();
});

test("editing an opted-out client without touching consent does not send it (false would wipe the audit); ticking it sends true", async ({ page }) => {
  await withClient(page, { whatsappConsentAt: at(10, 9, 0), whatsappConsentSource: "recepcao", whatsappOptOutAt: at(20, 10, 40) });
  const bodies: Record<string, unknown>[] = [];
  await page.route(/localhost:3020\/api\/clients\/c1$/, (r) => {
    if (r.request().method() === "PUT" || r.request().method() === "PATCH") { bodies.push(r.request().postDataJSON()); return r.fulfill({ json: { id: "c1" } }); }
    return r.fallback();
  });
  const dlg = await openEdit(page);
  await dlg.getByLabel("Nome completo").fill("Ana Souza Lima");
  await dlg.getByRole("button", { name: "Salvar cliente" }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0]).not.toHaveProperty("whatsappConsent");
  const again = await openEdit(page);
  await again.getByRole("checkbox", { name: "Aceita receber lembretes por WhatsApp" }).check();
  await again.getByRole("button", { name: "Salvar cliente" }).click();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1]).toMatchObject({ whatsappConsent: true });
});

test("3e duplicate phone: inline error with the existing name; Abrir cadastro opens that client", async ({ page }) => {
  await page.route(/localhost:3020\/api\/clients$/, (r) => (r.request().method() === "POST"
    ? r.fulfill({ status: 409, json: { statusCode: 409, code: "CLIENT_DUPLICATE", field: "phone", message: "dup", existing: { id: "c1", name: "Ana Souza" } } })
    : r.fallback()));
  await page.goto("/dashboard/clients");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Nome completo").fill("Outra Ana");
  await dlg.getByLabel("Telefone").fill("(11) 98000-0000");
  await dlg.getByRole("button", { name: "Salvar cliente" }).click();
  await expect(dlg.getByText("Já existe um cliente com este telefone: Ana Souza.")).toBeVisible();
  await expect(dlg.getByLabel("Telefone")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Não foi possível salvar o cliente")).toHaveCount(0); // no generic toast
  await dlg.getByRole("button", { name: "Abrir cadastro" }).click();
  await expect(page.getByRole("dialog", { name: "Editar cliente" }).getByLabel("Nome completo")).toHaveValue("Ana Souza");
});
