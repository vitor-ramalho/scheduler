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

  test.describe("calendar views", () => {
    const open = async (page: Page, view?: string) => {
      await page.goto("/dashboard/calendar");
      if (view) await page.getByRole("group", { name: "Visualização" }).getByRole("button", { name: view }).click();
      await page.getByRole("button", { name: /Ana Souza/ }).or(page.getByText(/^\d+ agendamentos?$/).first()).first().waitFor();
    };
    test("calendar-week", async ({ page }, info) => {
      await open(page);
      await shot(page, info.project.name, "calendar-week");
    });
    test("calendar-day", async ({ page }, info) => {
      await open(page, "Dia");
      await shot(page, info.project.name, "calendar-day");
    });
    test("calendar-month", async ({ page }, info) => {
      await open(page, "Mês");
      await shot(page, info.project.name, "calendar-month");
    });
    test.describe("no professionals", () => {
      test.use({ scenario: "empty" });
      test("calendar-no-professionals", async ({ page }, info) => {
        await page.goto("/dashboard/calendar");
        await page.getByText("Cadastre um profissional para começar a agendar").waitFor();
        await shot(page, info.project.name, "calendar-no-professionals");
      });
    });
  });

  test.describe("appointment detail states", () => {
    const openPanel = async (page: Page, name: RegExp = /Ana Souza/) => {
      await page.goto("/dashboard/calendar");
      await page.getByRole("group", { name: "Visualização" }).getByRole("button", { name: "Dia" }).click();
      await page.getByRole("button", { name }).click();
      await page.getByRole("dialog").waitFor();
      await page.waitForTimeout(600);
    };
    test("detail-admin", async ({ page }, info) => {
      await openPanel(page);
      await shot(page, info.project.name, "detail-admin");
    });
    test("detail-confirm-cancel", async ({ page }, info) => {
      await openPanel(page);
      await page.getByRole("button", { name: "Cancelar agendamento" }).click();
      await page.getByRole("alertdialog").waitFor();
      await page.waitForTimeout(400);
      await shot(page, info.project.name, "detail-confirm-cancel");
    });
    test("reschedule-dialog", async ({ page }, info) => {
      await openPanel(page);
      await page.getByRole("button", { name: "Remarcar" }).click();
      await page.getByRole("dialog", { name: "Remarcar agendamento" }).waitFor();
      await page.waitForTimeout(400);
      await shot(page, info.project.name, "reschedule-dialog");
    });
    test("reschedule-conflict", async ({ page }, info) => {
      await page.route(/localhost:3020\/api\/appointments\/a\d+\/details$/, (r) => r.fulfill({
        status: 409,
        json: { statusCode: 409, code: "APPOINTMENT_CONFLICT", message: "conflict", conflictStart: new Date(2026, 11, 18, 10, 30).toISOString() },
      }));
      await openPanel(page);
      await page.getByRole("button", { name: "Remarcar" }).click();
      const dlg = page.getByRole("dialog", { name: "Remarcar agendamento" });
      await dlg.getByRole("group", { name: "Horários livres neste dia" }).getByRole("button", { name: "17:00" }).click();
      await dlg.getByRole("button", { name: "Salvar" }).click();
      await dlg.getByRole("alert").waitFor();
      await shot(page, info.project.name, "reschedule-conflict");
    });
    test("calendar-show-cancelled", async ({ page }, info) => {
      await page.goto("/dashboard/calendar");
      await page.getByRole("button", { name: /Ana Souza/ }).waitFor();
      await page.getByRole("switch", { name: "Mostrar cancelados" }).click();
      await page.getByRole("button", { name: /Pedro Santos/ }).waitFor();
      await shot(page, info.project.name, "calendar-show-cancelled");
    });
    test.describe("staff", () => {
      test.use({ orgRole: "staff" });
      test("detail-staff", async ({ page }, info) => {
        await openPanel(page);
        await shot(page, info.project.name, "detail-staff");
      });
    });
    test.describe("cancelled", () => {
      test("detail-cancelled-admin", async ({ page }, info) => {
        await page.goto("/dashboard/calendar");
        await page.getByRole("group", { name: "Visualização" }).getByRole("button", { name: "Dia" }).click();
        await page.getByRole("switch", { name: "Mostrar cancelados" }).click();
        await page.getByRole("button", { name: /Pedro Santos/ }).click();
        await page.getByRole("dialog").waitFor();
        await page.waitForTimeout(600);
        await shot(page, info.project.name, "detail-cancelled-admin");
      });
    });
  });

  test("overview-monthly-zero", async ({ page }, info) => {
    await page.route(/localhost:3020\/api\/dashboard\/monthly-stats$/, (r) =>
      r.fulfill({ json: ["Jul", "Ago", "Set", "Out", "Nov", "Dez"].map((month, i) => ({ month, appointments: [0, 0, 4, 0, 12, 3][i] })) }));
    await page.goto("/dashboard");
    await page.getByRole("img", { name: /jul: 0/ }).waitFor();
    await shot(page, info.project.name, "overview-monthly-zero");
  });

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

  test.describe("appointment dialog states", () => {
    const dlgOpen = async (page: Page) => {
      await page.goto("/dashboard");
      await page.getByRole("button", { name: "Novo agendamento" }).click();
      const dlg = page.getByRole("dialog");
      await dlg.waitFor();
      return dlg;
    };
    test("appointment-dialog-new-client", async ({ page }, info) => {
      const dlg = await dlgOpen(page);
      await dlg.getByRole("button", { name: "+ Cliente novo" }).click();
      await dlg.getByLabel("Nome completo").waitFor();
      await shot(page, info.project.name, "appointment-dialog-new-client");
    });
    test("appointment-dialog-conflict", async ({ page }, info) => {
      const dlg = await dlgOpen(page);
      await dlg.getByRole("combobox", { name: "Buscar por nome, telefone ou CPF" }).fill("car");
      await dlg.getByRole("listbox").getByRole("option").first().click();
      await dlg.getByLabel("Horário", { exact: true }).fill("09:00");
      await dlg.getByRole("alert").waitFor();
      await shot(page, info.project.name, "appointment-dialog-conflict");
    });
  });

  test.describe("clients", () => {
    test("clients-search-no-results", async ({ page }, info) => {
      await page.goto("/dashboard/clients?q=zzzz");
      await page.getByText("Nenhum cliente encontrado").waitFor();
      await shot(page, info.project.name, "clients-search-no-results");
    });
    test("clients-dialog-new", async ({ page }, info) => {
      await page.goto("/dashboard/clients");
      await page.getByRole("button", { name: "Novo cliente" }).click();
      await page.getByRole("dialog").waitFor();
      await shot(page, info.project.name, "clients-dialog-new");
    });
    test("clients-confirm-delete", async ({ page }, info) => {
      await page.goto("/dashboard/clients");
      await page.getByRole("button", { name: "Excluir Ana Souza" }).click();
      await page.getByRole("alertdialog").waitFor();
      await shot(page, info.project.name, "clients-confirm-delete");
    });
  });

  test("professionals-dialog-new", async ({ page }, info) => {
    await page.goto("/dashboard/professionals");
    await page.getByRole("button", { name: "Novo profissional" }).click();
    await page.getByRole("dialog").waitFor();
    await shot(page, info.project.name, "professionals-dialog-new");
  });

  test.describe("palette", () => {
    const open = async (page: Page) => {
      await page.goto("/dashboard");
      await page.getByRole("button", { name: "Buscar", exact: true }).click();
      await page.getByRole("combobox").waitFor();
    };
    test("palette-empty", async ({ page }, info) => {
      await open(page);
      await shot(page, info.project.name, "palette-empty");
    });
    test("palette-results", async ({ page }, info) => {
      await open(page);
      await page.getByRole("combobox").fill("car");
      await page.getByRole("option").first().waitFor();
      await shot(page, info.project.name, "palette-results");
    });
    test("palette-no-results", async ({ page }, info) => {
      await open(page);
      await page.getByRole("combobox").fill("xyzw");
      await page.getByText("Nada encontrado").waitFor();
      await shot(page, info.project.name, "palette-no-results");
    });
    test.describe("loading", () => {
      test.use({ scenario: "loading" });
      test("palette-loading", async ({ page }, info) => {
        await open(page);
        await page.getByRole("combobox").fill("car");
        await page.locator("[role=group] .animate-pulse").first().waitFor();
        await shot(page, info.project.name, "palette-loading");
      });
    });
  });
});
