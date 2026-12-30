import { test, expect } from "./fixtures";

const API = /localhost:3020\/api\/integrations\/caixa$/;

test("configured: masked key, enabled, deliveries with OS number and status", async ({ page }) => {
  await page.goto("/dashboard/integracoes");
  await expect(page.getByRole("heading", { name: "Integração softV Caixa", level: 2 })).toBeVisible();
  await expect(page.getByText("Configurada. Chave atual: sk_live_ab1…")).toBeVisible();
  await expect(page.getByLabel("Endereço do softV Caixa")).toHaveValue("https://caixa.exemplo.com.br/api");
  await expect(page.getByLabel("Chave de integração")).toHaveValue(""); // the key is never shown
  await expect(page.getByRole("switch", { name: "Enviar ordens de serviço" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("switch", { name: "Enviar pontos de fidelidade" })).toHaveAttribute("aria-checked", "false");
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Entregue");
  await expect(rows.nth(0)).toContainText("OS-000012");
  await expect(rows.nth(1)).toContainText("Pendente");
  await expect(rows.nth(1)).toContainText("HTTP 503");
  await expect(rows.nth(2)).toContainText("Falhou");
  await expect(page.getByRole("button", { name: "Verificar configuração" })).toBeVisible();
});

test("turning on loyalty points PUTs loyaltyEnabled with the same key", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route(API, (r) => {
    if (r.request().method() !== "PUT") return r.fallback();
    bodies.push(r.request().postDataJSON());
    return r.fulfill({ json: { configured: true, caixaBaseUrl: "https://caixa.exemplo.com.br/api", keyHint: "sk_live_ab1…", enabled: true, loyaltyEnabled: true } });
  });
  await page.goto("/dashboard/integracoes");
  const loyalty = page.getByRole("switch", { name: "Enviar pontos de fidelidade" });
  await loyalty.click();
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Integração salva")).toBeVisible();
  await expect(loyalty).toHaveAttribute("aria-checked", "true");
  expect(bodies).toEqual([{ caixaBaseUrl: "https://caixa.exemplo.com.br/api", enabled: true, loyaltyEnabled: true }]);
});

test.describe("not configured", () => {
  test.use({ scenario: "empty" });

  test("validates, then PUTs url + key and shows the masked result", async ({ page }) => {
    const bodies: unknown[] = [];
    await page.route(API, (r) => {
      if (r.request().method() !== "PUT") return r.fallback();
      bodies.push(r.request().postDataJSON());
      return r.fulfill({ json: { configured: true, caixaBaseUrl: "https://c.example/api", keyHint: "sk_live_zz9…", enabled: true, loyaltyEnabled: false } });
    });
    await page.goto("/dashboard/integracoes");
    await expect(page.getByText(/^Não configurada/)).toBeVisible();
    await expect(page.getByText("Nenhuma ordem de serviço enviada ainda.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Verificar configuração" })).toHaveCount(0);

    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Informe o endereço do softV Caixa.")).toBeVisible();
    await expect(page.getByText("Informe a chave de integração.")).toBeVisible();
    expect(bodies).toHaveLength(0);

    await page.getByLabel("Endereço do softV Caixa").fill("https://c.example/api");
    await page.getByLabel("Chave de integração").fill("sk_live_zz9secret");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Integração salva")).toBeVisible();
    await expect(page.getByText("Configurada. Chave atual: sk_live_zz9…")).toBeVisible();
    expect(bodies).toEqual([{ caixaBaseUrl: "https://c.example/api", enabled: true, loyaltyEnabled: false, key: "sk_live_zz9secret" }]);
  });
});

test.describe("staff", () => {
  test.use({ orgRole: "staff" });

  test("sees only the ask-an-admin notice and never calls the API", async ({ page, hits }) => {
    await page.goto("/dashboard/integracoes");
    await expect(page.getByText("Só administradores da clínica configuram esta integração.")).toBeVisible();
    await expect(page.getByLabel("Chave de integração")).toHaveCount(0);
    expect(hits["integrations/caixa"]).toBeUndefined();
  });
});

test("the sidebar links to the page", async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Integrações" }).click();
  await expect(page).toHaveURL(/\/dashboard\/integracoes$/);
});
