import { test } from "./fixtures";
import { clients, connection, history, reminderSettings } from "./mocks";
import type { Page } from "@playwright/test";

// One capture per contract code (docs/specs/agendamento-whatsapp/contract/STATES.md): e2e/gallery/<project>/wa-<code>-<name>.png
const shot = async (page: Page, project: string, code: string, name: string) => {
  await page.waitForTimeout(500); // transitions / toasts settle
  await page.screenshot({ path: `e2e/gallery/${project}/wa-${code}-${name}.png`, fullPage: true });
};
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const get = (page: Page, re: RegExp, body: unknown) => page.route(re, (r) => (r.request().method() === "GET" ? r.fulfill({ json: body }) : r.fallback()));
const SETTINGS = /localhost:3020\/api\/reminders\/settings$/;

test.describe("@gallery whatsapp", () => {
  test("0a menu", async ({ page, isMobile }, info) => {
    await page.goto("/dashboard/lembretes");
    await page.getByRole("heading", { name: "Prévia" }).waitFor();
    if (isMobile) { await page.getByRole("button", { name: "Abrir menu" }).click(); await page.getByRole("dialog").waitFor(); }
    await shot(page, info.project.name, "0a", "menu");
  });

  test.describe("services", () => {
    test("1a list", async ({ page }, info) => {
      await page.goto("/dashboard/services");
      await page.getByText("Ortodontia").waitFor();
      await shot(page, info.project.name, "1a", "list");
    });
    test.describe("empty", () => {
      test.use({ scenario: "empty" });
      test("1b empty", async ({ page }, info) => {
        await page.goto("/dashboard/services");
        await page.getByText("Nenhum serviço cadastrado").waitFor();
        await shot(page, info.project.name, "1b", "empty");
      });
    });
    test.describe("loading", () => {
      test.use({ scenario: "loading" });
      test("1c loading", async ({ page }, info) => {
        await page.goto("/dashboard/services");
        await page.locator("tbody .animate-pulse").first().waitFor();
        await shot(page, info.project.name, "1c", "loading");
      });
    });
    test.describe("error", () => {
      test.use({ scenario: "error" });
      test("1d error", async ({ page }, info) => {
        await page.goto("/dashboard/services");
        await page.getByText("Não foi possível carregar os serviços.").waitFor();
        await shot(page, info.project.name, "1d", "error");
      });
    });
    const openNew = async (page: Page) => {
      await page.goto("/dashboard/services");
      await page.getByRole("button", { name: "Novo serviço" }).click();
      const dlg = page.getByRole("dialog", { name: "Novo serviço" });
      await dlg.waitFor();
      return dlg;
    };
    test("1e create dialog", async ({ page }, info) => {
      const dlg = await openNew(page);
      await dlg.getByLabel("Nome").fill("Limpeza");
      await dlg.getByLabel("Duração").selectOption("30");
      await dlg.getByRole("checkbox", { name: "Dra. Carla Mendes" }).check();
      await dlg.getByRole("checkbox", { name: "Rafael Costa" }).check();
      await shot(page, info.project.name, "1e", "dialog");
    });
    test("1f validation", async ({ page }, info) => {
      const dlg = await openNew(page);
      await dlg.getByRole("button", { name: "Salvar" }).click();
      await dlg.getByText("Escolha a duração.").waitFor();
      await shot(page, info.project.name, "1f", "validation");
    });
    test("1g delete", async ({ page }, info) => {
      await page.goto("/dashboard/services");
      await page.getByRole("button", { name: "Ações de Canal" }).click();
      await page.getByRole("menuitem", { name: "Excluir" }).click();
      await page.getByRole("alertdialog").waitFor();
      await shot(page, info.project.name, "1g", "delete");
    });
    test("1h saving", async ({ page }, info) => {
      await page.route(/localhost:3020\/api\/services$/, async (r) => {
        if (r.request().method() !== "POST") return r.fallback();
        await new Promise((res) => setTimeout(res, 4000));
        return r.fulfill({ json: {} });
      });
      const dlg = await openNew(page);
      await dlg.getByLabel("Nome").fill("Limpeza");
      await dlg.getByLabel("Duração").selectOption("30");
      await dlg.getByRole("button", { name: "Salvar" }).click();
      await dlg.getByRole("button", { name: "Salvando…" }).waitFor();
      await shot(page, info.project.name, "1h", "saving");
    });
    test("1h saved", async ({ page }, info) => {
      const dlg = await openNew(page);
      await dlg.getByLabel("Nome").fill("Limpeza");
      await dlg.getByLabel("Duração").selectOption("30");
      await dlg.getByRole("button", { name: "Salvar" }).click();
      await page.getByText("Serviço salvo").waitFor();
      await shot(page, info.project.name, "1h", "saved");
    });
    test("1h error", async ({ page }, info) => {
      await page.route(/localhost:3020\/api\/services$/, (r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, json: {} }) : r.fallback()));
      const dlg = await openNew(page);
      await dlg.getByLabel("Nome").fill("Limpeza");
      await dlg.getByLabel("Duração").selectOption("30");
      await dlg.getByRole("button", { name: "Salvar" }).click();
      await page.getByText("Não foi possível salvar.").waitFor();
      await shot(page, info.project.name, "1h", "error");
    });
  });

  test.describe("working hours", () => {
    const open = async (page: Page, name: string) => {
      await page.goto("/dashboard/professionals");
      await page.getByRole("button", { name: `Editar ${name}` }).click();
      const dlg = page.getByRole("dialog", { name: "Editar profissional" });
      await dlg.waitFor();
      return dlg;
    };
    test("2a filled", async ({ page }, info) => {
      await open(page, "Dra. Carla Mendes");
      await shot(page, info.project.name, "2a", "filled");
    });
    test("2b no hours", async ({ page }, info) => {
      await open(page, "Rafael Costa");
      await shot(page, info.project.name, "2b", "no-hours");
    });
    test("2c invalid", async ({ page }, info) => {
      const dlg = await open(page, "Rafael Costa");
      await dlg.getByRole("switch", { name: "segunda" }).click();
      await dlg.getByRole("button", { name: "Adicionar faixa em segunda" }).click();
      await dlg.getByLabel("Início de segunda").nth(1).selectOption("11:00");
      await dlg.getByRole("switch", { name: "terça" }).click();
      await dlg.getByLabel("Fim de terça").selectOption("07:00");
      await dlg.getByText("O fim precisa ser depois do início.").waitFor();
      await shot(page, info.project.name, "2c", "invalid");
    });
  });

  test.describe("client consent", () => {
    const withClient = (page: Page, patch: Record<string, unknown>) => get(page, /localhost:3020\/api\/clients$/, [{ ...clients[0], ...patch }, ...clients.slice(1)]);
    const edit = async (page: Page) => {
      await page.goto("/dashboard/clients");
      await page.getByRole("button", { name: "Editar Ana Souza" }).click();
      await page.getByRole("dialog", { name: "Editar cliente" }).waitFor();
    };
    test("3a default", async ({ page }, info) => {
      await page.goto("/dashboard/clients");
      await page.getByRole("button", { name: "Novo cliente" }).click();
      const dlg = page.getByRole("dialog");
      await dlg.getByLabel("Nome completo").fill("Ana Souza");
      await dlg.getByLabel("Telefone").fill("(11) 98765-4321");
      await shot(page, info.project.name, "3a", "default");
    });
    test("3b by reception", async ({ page }, info) => {
      await withClient(page, { whatsappConsentAt: at(18, 14, 3), whatsappConsentSource: "recepcao", whatsappConsentByName: "Marina Alves" });
      await edit(page);
      await shot(page, info.project.name, "3b", "reception");
    });
    test("3c by WhatsApp", async ({ page }, info) => {
      await withClient(page, { whatsappConsentAt: at(19, 9, 12), whatsappConsentSource: "whatsapp" });
      await edit(page);
      await shot(page, info.project.name, "3c", "whatsapp");
    });
    test("3d opted out", async ({ page }, info) => {
      await withClient(page, { whatsappConsentAt: at(10, 9), whatsappConsentSource: "recepcao", whatsappOptOutAt: at(20, 10, 40) });
      await edit(page);
      await shot(page, info.project.name, "3d", "opt-out");
    });
    test("3e duplicate", async ({ page }, info) => {
      await page.route(/localhost:3020\/api\/clients$/, (r) => (r.request().method() === "POST"
        ? r.fulfill({ status: 409, json: { statusCode: 409, code: "CLIENT_DUPLICATE", field: "phone", message: "dup", existing: { id: "c1", name: "Ana Souza" } } })
        : r.fallback()));
      await page.goto("/dashboard/clients");
      await page.getByRole("button", { name: "Novo cliente" }).click();
      const dlg = page.getByRole("dialog");
      await dlg.getByLabel("Nome completo").fill("Ana Souza");
      await dlg.getByLabel("Telefone").fill("(11) 98765-4321");
      await dlg.getByRole("button", { name: "Salvar cliente" }).click();
      await dlg.getByText("Abrir cadastro").waitFor();
      await shot(page, info.project.name, "3e", "duplicate");
    });
  });

  test.describe("agenda", () => {
    test("4a new appointment with a service", async ({ page }, info) => {
      await page.goto("/dashboard");
      await page.getByRole("button", { name: "Novo agendamento" }).click();
      const dlg = page.getByRole("dialog", { name: "Novo agendamento" });
      await dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" }).fill("ana");
      await dlg.getByRole("option").first().click();
      await dlg.getByLabel("Serviço").selectOption({ label: "Canal · 1 h 30 min" });
      await dlg.getByLabel("Horário", { exact: true }).fill("12:00");
      await dlg.getByTestId("appointment-summary").getByText(/pela duração do serviço/).waitFor();
      await shot(page, info.project.name, "4a", "new-with-service");
    });
    const whatsappDay = async (page: Page) => {
      const base = { clientId: "c1", status: "confirmado", notes: null, client: clients[0], service: { id: "s1", name: "Limpeza", durationMin: 30 }, createdAt: at(17, 9, 15) };
      await page.route(/localhost:3020\/api\/appointments\/p1$/, (r) => r.fulfill({ json: [
        { ...base, id: "a1", startDate: at(18, 9), endDate: at(18, 10), source: "whatsapp" },
        { ...base, id: "a2", client: clients[1], clientId: "c2", status: "agendado", service: { id: "s2", name: "Canal", durationMin: 90 }, startDate: at(18, 10, 30), endDate: at(18, 12), source: "agenda" },
      ] }));
      await page.route(/localhost:3020\/api\/reminders\/history/, (r) => r.fulfill({ json: { items: [
        { ...history[0], id: "r1", channel: "whatsapp", status: "entregue", response: null, updatedAt: at(17, 9) },
        { ...history[1], id: "r2", status: "enviado", updatedAt: at(17, 9) },
        { ...history[0], id: "r3", updatedAt: at(17, 10) },
      ], total: 3, pageSize: 20 } }));
      await page.goto("/dashboard/calendar");
      await page.getByRole("group", { name: "Visualização" }).getByRole("button", { name: "Dia" }).click();
    };
    test("4b event on the grid", async ({ page }, info) => {
      await whatsappDay(page);
      await page.getByRole("button", { name: /09:00 Ana Souza/ }).waitFor();
      await shot(page, info.project.name, "4b", "grid-event");
    });
    test("4c detail panel", async ({ page }, info) => {
      await whatsappDay(page);
      await page.getByRole("button", { name: /09:00 Ana Souza/ }).click();
      await page.getByRole("dialog").getByText("Cliente confirmou pelo WhatsApp").waitFor();
      await shot(page, info.project.name, "4c", "detail-panel");
    });
  });

  test.describe("lembretes", () => {
    const go = async (page: Page) => { await page.goto("/dashboard/lembretes"); await page.getByRole("heading", { name: "Histórico" }).waitFor(); };
    test("5a admin connected (5i on mobile)", async ({ page }, info) => { await go(page); await shot(page, info.project.name, "5a-5i", "connected"); });
    test("5b not connected", async ({ page }, info) => {
      await get(page, /whatsapp\/connection$/, { connected: false });
      await get(page, SETTINGS, { ...reminderSettings, whatsapp: false, whatsappBooking: false });
      await go(page);
      await shot(page, info.project.name, "5b", "not-connected");
    });
    test("5c templates pending / rejected", async ({ page }, info) => {
      await get(page, /whatsapp\/connection$/, { ...connection, templates: { lembrete_consulta: { status: "PENDING" }, confirmacao_agendamento: { status: "REJECTED", reason: "conteúdo promocional" } } });
      await go(page);
      await shot(page, info.project.name, "5c", "templates");
    });
    test("5c template error", async ({ page }, info) => {
      await get(page, /whatsapp\/connection$/, { ...connection, templates: { lembrete_consulta: { status: "ERROR", reason: "x" }, confirmacao_agendamento: { status: "APPROVED" } } });
      await go(page);
      await shot(page, info.project.name, "5c", "template-error");
    });
    test("5d booking without offerable service", async ({ page }, info) => {
      await get(page, /\/api\/services$/, []);
      await go(page);
      await shot(page, info.project.name, "5d", "no-service");
    });
    test.describe("staff", () => {
      test.use({ orgRole: "staff" });
      test("5e read-only", async ({ page }, info) => { await go(page); await shot(page, info.project.name, "5e", "staff"); });
    });
    test("5f save error", async ({ page }, info) => {
      await page.route(SETTINGS, (r) => (r.request().method() === "PATCH" ? r.fulfill({ status: 500, json: {} }) : r.fallback()));
      await go(page);
      await page.getByRole("switch", { name: "E-mail", exact: true }).click();
      await page.getByText("Não foi possível salvar. A configuração voltou ao que era.").waitFor();
      await shot(page, info.project.name, "5f", "save-error");
    });
    test("5g/5h empty history and conversations", async ({ page }, info) => {
      await get(page, /reminders\/history/, { items: [], total: 0, pageSize: 20 });
      await get(page, /whatsapp\/conversations/, []);
      await go(page);
      await shot(page, info.project.name, "5g-5h", "empty");
    });
    test("5j released", async ({ page }, info) => {
      await page.route(/whatsapp\/conversations\/.+\/release$/, (r) => r.fulfill({ json: { released: true } }));
      await go(page);
      await page.getByRole("button", { name: "Devolver ao robô" }).click();
      await page.getByText("Conversa devolvida ao robô").waitFor();
      await shot(page, info.project.name, "5j", "released");
    });
    test("chips limit hint", async ({ page }, info) => {
      await go(page);
      await page.getByRole("button", { name: "12 h", exact: true }).click();
      await page.getByRole("button", { name: "48 h", exact: true }).click();
      await page.getByText("Máximo de 3").waitFor();
      await shot(page, info.project.name, "5a", "chips-max");
    });
    test("preview e-mail tab", async ({ page }, info) => {
      await go(page);
      await page.getByRole("tab", { name: "E-mail" }).click();
      await shot(page, info.project.name, "5a", "preview-email");
    });
    test("5k full history", async ({ page }, info) => {
      const full = Array.from({ length: 20 }, (_, i) => ({ ...history[i % 4], id: `f${i}` }));
      await page.route(/reminders\/history\?page=\d+/, (r) => r.fulfill({ json: { items: full, total: 46, pageSize: 20 } }));
      await page.goto("/dashboard/lembretes/historico");
      await page.getByText("Mostrando 1–20 de 46").waitFor();
      await shot(page, info.project.name, "5k", "full-history");
    });
    test("5k empty", async ({ page }, info) => {
      await page.route(/reminders\/history\?page=\d+/, (r) => r.fulfill({ json: { items: [], total: 0, pageSize: 20 } }));
      await page.goto("/dashboard/lembretes/historico");
      await page.getByText("Nenhuma mensagem enviada ainda").waitFor();
      await shot(page, info.project.name, "5k", "empty");
    });
  });
});
