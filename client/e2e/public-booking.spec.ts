import { test, expect } from "@playwright/test";
import { mockPublicApi, type Replies } from "./public-mocks";
import { brandColors, contrastRatio, isMobileBR, maskPhoneBR } from "../src/lib/booking-format";

// Public booking link (/agendar/{slug}) and the booking page (/agendar/{slug}/r/{token}), API mocked.
const TOKEN = "A".repeat(43);
const SLUG = "barbearia-exemplo";
const day = (offset: number) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const D1 = day(1);
const DAYS = Array.from({ length: 14 }, (_, i) => day(i + 1)); // a full window: must not overflow on mobile
const slotAt = (h: number) => `${D1}T${String(h + 3).padStart(2, "0")}:00:00.000Z`; // 3 h = São Paulo offset

const profile = {
  slug: SLUG, name: "Barbearia Exemplo", address: "Rua das Flores, 100", phone: "11987654321", color: "#1E3A8A", logoUrl: null,
  description: "Corte e barba no centro.", timezone: "America/Sao_Paulo", cancelMinNoticeH: 2, deposit: null,
  services: [
    { id: "s1", name: "Corte masculino", durationMin: 30, price: 50, professionals: [{ id: "p1", name: "Bruno" }, { id: "p2", name: "Carla" }] },
    { id: "s2", name: "Barba", durationMin: 20, price: null, professionals: [{ id: "p1", name: "Bruno" }] },
  ],
};
const booking = (over: Record<string, unknown> = {}) => ({
  slug: SLUG, organization: { name: profile.name, address: profile.address, phone: profile.phone, color: profile.color, logoUrl: null, timezone: profile.timezone },
  status: "confirmado", start: slotAt(9), end: slotAt(9).replace("T12:00", "T12:30"),
  service: { id: "s1", name: "Corte masculino", durationMin: 30, price: 50 }, professional: { id: "p2", name: "Carla" },
  canChange: true, cancelMinNoticeH: 2, deposit: null, ...over,
});
const pendingDeposit = (over: Record<string, unknown> = {}) => ({
  amountCents: 2000, status: "aguardando", deadlineAt: new Date(Date.now() + 15 * 60_000).toISOString(), reported: false,
  brCode: "00020101021226580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865405" + "20.005802BR5917BARBEARIA EXEMPLO6009SAO PAULO62070503***6304ABCD",
  policyText: "Sinal devolvido se cancelar até 24 h antes.", refundMinNoticeH: 24, ...over,
});

const flowReplies = (over: Replies = {}): Replies => ({
  [`GET public/booking/${SLUG}`]: { json: profile },
  [`GET public/booking/${SLUG}/days`]: { json: { days: DAYS } },
  [`GET public/booking/${SLUG}/slots`]: { json: { slots: [{ start: slotAt(9), professionalId: "p2" }, { start: slotAt(10), professionalId: "p1" }] } },
  [`POST public/booking/${SLUG}/bookings`]: { status: 201, json: { token: TOKEN, status: "confirmado" } },
  [`GET public/booking/r/${TOKEN}`]: { json: booking() },
  ...over,
});

test("books in four steps without an account and lands on the booking page", async ({ page }) => {
  const calls = await mockPublicApi(page, flowReplies());
  await page.goto(`/agendar/${SLUG}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Barbearia Exemplo");
  await expect(page.getByText("R$ 50,00")).toBeVisible();
  await page.getByRole("button", { name: /Corte masculino/ }).click();
  await page.getByRole("button", { name: "Qualquer profissional" }).click();
  await expect(page.getByRole("button", { name: "09:00" })).toBeVisible();
  // the day strip scrolls inside its row, never widens the page
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.getByRole("button", { name: "09:00" }).click();
  await expect(page.getByText(/Corte masculino · Carla/)).toBeVisible();

  // consent is opt-in (never pre-ticked) and the phone is validated BR mobile
  await expect(page.getByLabel(/lembretes deste agendamento/)).not.toBeChecked();
  await page.getByLabel("Seu nome").fill("Ana Cliente");
  await page.getByRole("textbox", { name: "WhatsApp" }).fill("1133334444");
  await page.getByRole("button", { name: "Confirmar agendamento" }).click();
  await expect(page.getByText(/Informe um celular com DDD/)).toBeVisible();
  await page.getByRole("textbox", { name: "WhatsApp" }).fill("11987654321");
  await expect(page.getByRole("textbox", { name: "WhatsApp" })).toHaveValue("(11) 98765-4321");

  const req = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/bookings"));
  await page.getByRole("button", { name: "Confirmar agendamento" }).click();
  const body = (await req).postDataJSON();
  expect(body).toMatchObject({ serviceId: "s1", professionalId: "p2", start: slotAt(9), name: "Ana Cliente", consent: false, website: "" });
  await expect(page).toHaveURL(new RegExp(`/agendar/${SLUG}/r/${TOKEN}\\?novo=1$`));
  await expect(page.getByText("Agendamento feito!")).toBeVisible();
  await expect(page.getByText(/Guarde este link/)).toBeVisible();
  // the booking page never shows who booked (the token holder may have typed a stranger's phone)
  await expect(page.getByText("Ana Cliente")).toHaveCount(0);
  expect(calls).toContain(`GET public/booking/r/${TOKEN}`);
});

test("a slot taken meanwhile sends the client back to pick another time", async ({ page }) => {
  let slotCalls = 0;
  await mockPublicApi(page, flowReplies({
    [`GET public/booking/${SLUG}/slots`]: () => ({ json: { slots: slotCalls++ ? [{ start: slotAt(10), professionalId: "p1" }] : [{ start: slotAt(9), professionalId: "p2" }] } }),
    [`POST public/booking/${SLUG}/bookings`]: { status: 409, json: { code: "SLOT_TAKEN" } },
  }));
  await page.goto(`/agendar/${SLUG}`);
  await page.getByRole("button", { name: /Corte masculino/ }).click();
  await page.getByRole("button", { name: "Carla" }).click();
  await page.getByRole("button", { name: "09:00" }).click();
  await page.getByLabel("Seu nome").fill("Ana");
  await page.getByRole("textbox", { name: "WhatsApp" }).fill("11987654321");
  await page.getByRole("button", { name: "Confirmar agendamento" }).click();
  await expect(page.getByText(/acabou de ser reservado/)).toBeVisible();
  await expect(page.getByRole("button", { name: "09:00" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "10:00" })).toBeVisible();
});

test("unknown or switched-off link shows the not-found page", async ({ page }) => {
  await mockPublicApi(page, {});
  await page.goto("/agendar/nao-existe");
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
});

test("deposit: policy before the QR, copy-paste code, then Já paguei waits for the business", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const dep = pendingDeposit();
  await mockPublicApi(page, {
    [`GET public/booking/r/${TOKEN}`]: { json: booking({ status: "aguardando_sinal", deposit: dep }) },
    [`POST public/booking/r/${TOKEN}/paid`]: { json: booking({ status: "aguardando_sinal", deposit: { ...dep, reported: true, brCode: dep.brCode } }) },
  });
  await page.goto(`/agendar/${SLUG}/r/${TOKEN}`);
  await expect(page.getByText("Horário reservado — falta o sinal")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pague o sinal de R$ 20,00" })).toBeVisible();
  const policy = page.getByText("Sinal devolvido se cancelar até 24 h antes.");
  const qr = page.getByRole("img", { name: "QR Code Pix do sinal" });
  await expect(qr).toBeVisible();
  expect((await policy.boundingBox())!.y).toBeLessThan((await qr.boundingBox())!.y);
  await expect(page.getByLabel("Pix copia e cola")).toHaveValue(dep.brCode);
  await page.getByRole("button", { name: "Já paguei" }).click();
  await expect(page.getByText("Pagamento informado — aguardando conferência")).toBeVisible();
  await expect(page.getByRole("button", { name: "Já paguei" })).toHaveCount(0);
});

test("expired deposit releases the slot and offers to book again", async ({ page }) => {
  await mockPublicApi(page, {
    [`GET public/booking/r/${TOKEN}`]: { json: booking({ status: "cancelado", canChange: false, deposit: pendingDeposit({ status: "expirado", brCode: null }) }) },
  });
  await page.goto(`/agendar/${SLUG}/r/${TOKEN}`);
  await expect(page.getByText("O prazo do sinal acabou")).toBeVisible();
  await expect(page.getByRole("img", { name: "QR Code Pix do sinal" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Agendar de novo" })).toHaveAttribute("href", `/agendar/${SLUG}`);
});

test("cancel with confirmation; too late shows no change buttons", async ({ page }) => {
  await mockPublicApi(page, {
    [`GET public/booking/r/${TOKEN}`]: { json: booking() },
    [`POST public/booking/r/${TOKEN}/cancel`]: { json: booking({ status: "cancelado", canChange: false }) },
  });
  await page.goto(`/agendar/${SLUG}/r/${TOKEN}`);
  await page.getByRole("button", { name: "Cancelar agendamento" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar agendamento" }).click();
  await expect(page.getByText("Agendamento cancelado")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remarcar" })).toHaveCount(0);

  await page.unrouteAll();
  await mockPublicApi(page, { [`GET public/booking/r/${TOKEN}`]: { json: booking({ canChange: false }) } });
  await page.reload();
  await expect(page.getByText(/prazo para alterar pelo link já passou/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Remarcar" })).toHaveCount(0);
});

test("reschedule picks a new time from the token routes", async ({ page }) => {
  await mockPublicApi(page, {
    [`GET public/booking/r/${TOKEN}`]: { json: booking() },
    [`GET public/booking/r/${TOKEN}/days`]: { json: { days: [D1] } },
    [`GET public/booking/r/${TOKEN}/slots`]: { json: { slots: [{ start: slotAt(11), professionalId: "p2" }] } },
    [`POST public/booking/r/${TOKEN}/reschedule`]: (req) => ({ json: booking({ start: req.postDataJSON().start }) }),
  });
  await page.goto(`/agendar/${SLUG}/r/${TOKEN}`);
  await page.getByRole("button", { name: "Remarcar" }).click();
  await page.getByRole("button", { name: "11:00" }).click();
  await page.getByRole("button", { name: "Confirmar novo horário" }).click();
  await expect(page.getByText(/· 11:00/)).toBeVisible();
});

test("pure helpers: BR mobile mask/validation and brand text contrast", () => {
  expect(maskPhoneBR("11987654321")).toBe("(11) 98765-4321");
  expect(isMobileBR("(11) 98765-4321")).toBe(true);
  expect(isMobileBR("(11) 3333-4444")).toBe(false);
  expect(isMobileBR("(20) 98765-4321")).toBe(false); // DDD 20 does not exist
  for (const c of ["#FFFF00", "#1E3A8A", "#0F766E", "#777777", "not-a-colour"]) {
    const { bg, fg } = brandColors(c);
    expect(contrastRatio(bg, fg)).toBeGreaterThanOrEqual(4.5);
  }
});
