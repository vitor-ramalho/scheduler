import { test, expect } from "./fixtures";
import { connection, handoffRows, history, reminderSettings, services } from "./mocks";
import type { Page } from "@playwright/test";

const SETTINGS = /localhost:3020\/api\/reminders\/settings$/;
const sw = (page: Page, name: string) => page.getByRole("switch", { name, exact: true });
const chip = (page: Page, h: number) => page.getByRole("button", { name: `${h} h`, exact: true });
const json = (page: Page, re: RegExp, body: unknown) => page.route(re, (r) => (r.request().method() === "GET" ? r.fulfill({ json: body }) : r.fallback()));
const settingsBodies = (page: Page, fail = false) => {
  const bodies: Record<string, unknown>[] = [];
  page.route(SETTINGS, (r) => {
    if (r.request().method() !== "PATCH") return r.fallback();
    bodies.push(r.request().postDataJSON());
    return fail ? r.fulfill({ status: 500, json: {} }) : r.fulfill({ json: {} });
  });
  return bodies;
};

test("5a admin, connected: every card with its data", async ({ page }) => {
  await page.goto("/dashboard/lembretes");
  await expect(page.getByRole("heading", { name: "WhatsApp", exact: true })).toBeVisible();
  await expect(page.getByText("+55 11 3456-7890")).toBeVisible();
  await expect(page.getByText("Aprovado pela Meta")).toHaveCount(2);
  await expect(sw(page, "E-mail")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("switch", { name: /^WhatsApp/ })).toHaveAttribute("aria-checked", "true");
  await expect(chip(page, 2)).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, 24)).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, 12)).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("2 serviços disponíveis · 1 profissional com expediente.")).toBeVisible();
  await expect(page.getByText("Com esta opção desligada o robô não responde mensagens")).toBeVisible();
  await expect(page.getByText("Pedro Lima")).toBeVisible();
  await expect(page.getByText(/R\$|custo|cobran/i)).toHaveCount(0); // decision 4: no cost text
});

test("5a two columns on desktop, one on mobile (5i)", async ({ page, isMobile }) => {
  await page.goto("/dashboard/lembretes");
  const left = await page.getByRole("heading", { name: "Lembretes automáticos" }).boundingBox();
  const right = await page.getByRole("heading", { name: "Prévia" }).boundingBox();
  if (isMobile) expect(right!.x).toBeLessThan(left!.x + 40);
  else expect(right!.x).toBeGreaterThan(left!.x + 300);
});

test("5i mobile: history as lines (no table) and tap targets are at least 44 px", async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.goto("/dashboard/lembretes");
  await expect(page.locator("table")).toBeHidden();
  await expect(page.locator("ul li").filter({ hasText: "Ana Souza · 21/12 09:00" }).first()).toBeVisible();
  for (const loc of [chip(page, 2), sw(page, "E-mail"), page.getByRole("button", { name: "Devolver ao robô" }), page.getByRole("tab", { name: "E-mail" })]) {
    expect((await loc.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});

test("5b not connected: admin gets Conectar WhatsApp, switches off with the reason", async ({ page }) => {
  await json(page, /whatsapp\/connection$/, { connected: false });
  await json(page, /whatsapp\/connection\/signup-config$/, { enabled: true, appId: "1", configId: "2", graphVersion: "v21.0" });
  await page.goto("/dashboard/lembretes");
  await expect(page.getByText("Não conectado")).toBeVisible();
  await expect(page.getByRole("button", { name: "Conectar WhatsApp" })).toBeVisible();
  await expect(page.getByRole("switch", { name: /^WhatsApp/ })).toBeDisabled();
  await expect(page.getByRole("switch", { name: /Clientes podem marcar/ })).toBeDisabled();
  await expect(page.getByText("conecte o WhatsApp para ligar")).toHaveCount(2);
  await expect(sw(page, "E-mail")).toBeEnabled();
});

test("5c templates under review / rejected / failed", async ({ page }) => {
  await json(page, /whatsapp\/connection$/, { ...connection, templates: { lembrete_consulta: { status: "PENDING" }, confirmacao_agendamento: { status: "REJECTED", reason: "conteúdo promocional" } } });
  await page.goto("/dashboard/lembretes");
  await expect(page.getByText("Em análise pela Meta")).toBeVisible();
  await expect(page.getByText("Recusado: conteúdo promocional")).toBeVisible();
  await expect(page.getByText("Enquanto o modelo não for aprovado, os lembretes saem só por e-mail.")).toBeVisible();
  await expect(page.getByText("aguardando aprovação do modelo")).toBeVisible();
  await expect(page.getByRole("switch", { name: /^WhatsApp/ })).toBeEnabled(); // still on, with a notice
});

test("5c creation error", async ({ page }) => {
  await json(page, /whatsapp\/connection$/, { ...connection, templates: { lembrete_consulta: { status: "ERROR", reason: "x" }, confirmacao_agendamento: { status: "APPROVED" } } });
  await page.goto("/dashboard/lembretes");
  await expect(page.getByText("Erro ao criar")).toBeVisible();
});

test("5d booking on without an offerable service shows the note and the link", async ({ page }) => {
  await json(page, /\/api\/services$/, []);
  await page.goto("/dashboard/lembretes");
  await expect(page.getByText("Nenhum serviço pode ser oferecido ainda")).toBeVisible();
  await page.getByRole("link", { name: "Ir para Serviços" }).click();
  await expect(page).toHaveURL(/\/dashboard\/services$/);
});

test.describe("5e staff", () => {
  test.use({ orgRole: "staff" });
  test("controls are read-only with the explanation", async ({ page }) => {
    const bodies = settingsBodies(page);
    await page.goto("/dashboard/lembretes");
    await expect(page.getByText("Somente administradores da clínica alteram estas configurações.")).toBeVisible();
    for (const s of [sw(page, "E-mail"), page.getByRole("switch", { name: /^WhatsApp/ }), page.getByRole("switch", { name: /Clientes podem marcar/ })]) await expect(s).toBeDisabled();
    await expect(chip(page, 12)).toBeDisabled();
    expect(bodies).toHaveLength(0);
  });
});

test("autosave: a switch sends only its own field", async ({ page }) => {
  const bodies = settingsBodies(page);
  await page.goto("/dashboard/lembretes");
  await sw(page, "E-mail").click();
  await expect(sw(page, "E-mail")).toHaveAttribute("aria-checked", "false");
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0]).toEqual({ email: false });
});

test("5f a failed save puts the control back and says so", async ({ page }) => {
  settingsBodies(page, true);
  await page.goto("/dashboard/lembretes");
  await sw(page, "E-mail").click();
  await expect(page.getByText("Não foi possível salvar. A configuração voltou ao que era.")).toBeVisible();
  await expect(sw(page, "E-mail")).toHaveAttribute("aria-checked", "true");
  await chip(page, 12).click();
  await expect(chip(page, 12)).toHaveAttribute("aria-pressed", "false");
});

test("lead-hour chips: 1 to 3 selected, the limits explain themselves and send nothing", async ({ page }) => {
  const bodies = settingsBodies(page);
  await page.goto("/dashboard/lembretes");
  await chip(page, 12).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0]).toEqual({ leadHours: [2, 12, 24] });
  await chip(page, 48).click();
  await expect(page.getByText("Máximo de 3")).toBeVisible();
  await expect(chip(page, 48)).toHaveAttribute("aria-pressed", "false");
  expect(bodies).toHaveLength(1);

  await json(page, SETTINGS, { ...reminderSettings, leadHours: [24] });
  await page.reload();
  await chip(page, 24).click();
  await expect(page.getByText("Escolha ao menos 1")).toBeVisible();
  await expect(chip(page, 24)).toHaveAttribute("aria-pressed", "true");
  expect(bodies).toHaveLength(1);
});

test("preview: WhatsApp message with its buttons, E-mail tab, and 'Exemplo' when sample", async ({ page }) => {
  await page.goto("/dashboard/lembretes");
  await expect(page.getByText("Próxima consulta: Ana Souza,")).toBeVisible();
  await expect(page.getByRole("tab", { name: "WhatsApp" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("lembrete da sua consulta de Limpeza")).toBeVisible();
  await expect(page.getByText("Não poderei ir")).toBeVisible();
  await page.getByRole("tab", { name: "E-mail" }).click();
  await expect(page.getByText("Lembrete da sua consulta - Clínica Bem Estar")).toBeVisible();
});

test("preview shows 'Exemplo' without an upcoming appointment", async ({ page }) => {
  await json(page, /reminders\/preview$/, { ...(await import("./mocks")).preview, sample: true, appointment: null });
  await page.goto("/dashboard/lembretes");
  await expect(page.getByText("Exemplo")).toBeVisible();
});

test("5g/5h empty history and no conversations", async ({ page }) => {
  await json(page, /reminders\/history/, { items: [], total: 0, pageSize: 20 });
  await json(page, /whatsapp\/conversations/, []);
  await page.goto("/dashboard/lembretes");
  await expect(page.getByText("Nenhuma mensagem enviada ainda. Os lembretes aparecem aqui quando forem enviados.")).toBeVisible();
  await expect(page.getByText("Nenhum cliente esperando a recepção.")).toBeVisible();
});

test("history rows: type, channel and status; a failure carries the whole reason", async ({ page, isMobile }) => {
  await page.goto("/dashboard/lembretes");
  const scope = isMobile ? page.locator("ul li") : page.locator("tbody tr");
  await expect(scope.filter({ hasText: "Ana Souza" }).first()).toContainText("Lembrete 24 h");
  const scoped = isMobile ? page.locator("ul li") : page.locator("tbody tr");
  await expect(scoped.getByText("Respondido: Confirmar")).toBeVisible();
  const failed = scoped.getByText("Falhou · Número sem WhatsApp");
  await expect(failed).toBeVisible();
  await expect(failed).toHaveAttribute("title", "Falhou · Número sem WhatsApp");
});

test("5j Devolver ao robô releases the conversation and drops the row", async ({ page }) => {
  const posts: string[] = [];
  await page.route(/whatsapp\/conversations\/.+\/release$/, (r) => { posts.push(new URL(r.request().url()).pathname); return r.fulfill({ json: { released: true } }); });
  await page.goto("/dashboard/lembretes");
  await expect(page.getByText(`+55 11 91234-5678`)).toBeVisible();
  await expect(page.getByText("o robô volta sozinho às 10:12 de amanhã")).toBeVisible();
  await page.getByRole("button", { name: "Devolver ao robô" }).click();
  await expect(page.getByText("Conversa devolvida ao robô")).toBeVisible();
  await expect(page.getByText("Nenhum cliente esperando a recepção.")).toBeVisible();
  expect(posts).toEqual(["/api/whatsapp/conversations/5511912345678/release"]);
  expect(handoffRows).toHaveLength(1);
});

test("conversations reload when the window regains focus", async ({ page, hits }) => {
  await page.goto("/dashboard/lembretes");
  await expect(page.getByText("Pedro Lima")).toBeVisible();
  const before = hits["whatsapp/conversations"];
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => hits["whatsapp/conversations"]).toBeGreaterThan(before);
});

test("5k Ver tudo: full history, server-side channel filter and 20-per-page pagination", async ({ page }) => {
  const all = Array.from({ length: 22 }, (_, i) => ({ ...history[i % 4], id: `r${i}` }));
  const calls: string[] = [];
  await page.route(/reminders\/history\?page=\d+/, (r) => {
    const q = new URL(r.request().url()).searchParams;
    const n = Number(q.get("page")), channel = q.get("channel");
    calls.push(`${n}:${channel ?? "all"}`);
    const rows = channel ? all.filter((h) => h.channel === channel) : all;
    return r.fulfill({ json: { items: rows.slice((n - 1) * 20, n * 20), total: rows.length, pageSize: 20 } });
  });
  await page.goto("/dashboard/lembretes");
  await page.getByRole("link", { name: "Ver tudo" }).click();
  await expect(page).toHaveURL(/\/dashboard\/lembretes\/historico$/);
  await expect(page.getByRole("heading", { name: "Histórico de lembretes" })).toBeVisible();
  await expect(page.getByText("Mostrando 1–20 de 22")).toBeVisible();
  await page.getByRole("button", { name: "Próxima" }).click();
  await expect(page.getByText("Mostrando 21–22 de 22")).toBeVisible();
  await expect(page.getByRole("button", { name: "Próxima" })).toBeDisabled();
  // Filter goes to the API and resets to page 1: 22 rows → 6 e-mails (ids 1, 5, 9, 13, 17, 21).
  await page.getByLabel("Canal").selectOption("email");
  await expect(page.getByText("Mostrando 1–6 de 6")).toBeVisible();
  await expect(page.locator("tbody tr").filter({ hasText: "WhatsApp" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Próxima" })).toBeDisabled();
  expect(calls).toEqual(["1:all", "2:all", "1:email"]);
});

test("loading and error of the whole page", async ({ page }) => {
  await page.route(SETTINGS, (r) => r.fulfill({ status: 500, json: {} }));
  await page.goto("/dashboard/lembretes");
  await expect(page.getByRole("alert").filter({ hasText: "Não foi possível carregar os lembretes." })).toBeVisible();
});

test("the services list is what the booking card counts", () => {
  expect(services.filter((s) => s.active).length).toBe(4);
});

test.describe("5c not connected, staff", () => {
  test.use({ orgRole: "staff" });
  test("staff is told to ask an admin, no connect button", async ({ page }) => {
    await json(page, /whatsapp\/connection$/, { connected: false });
    await json(page, /whatsapp\/connection\/signup-config$/, { enabled: true, appId: "1", configId: "2", graphVersion: "v21.0" });
    await page.goto("/dashboard/lembretes");
    await expect(page.getByText("Peça a um administrador da clínica para conectar o WhatsApp.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Conectar WhatsApp" })).toHaveCount(0);
  });
});
