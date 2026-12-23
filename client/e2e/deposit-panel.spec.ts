import { test, expect } from "./fixtures";
import { clients } from "./mocks";

// Agenda side of the Pix deposit: an appointment booked by the public link waiting for "já paguei" to be checked.
const at = (h: number, m = 0) => new Date(2026, 11, 18, h, m).toISOString();
const pending = {
  id: "a9", clientId: "c7", startDate: at(16, 30), endDate: at(17), status: "aguardando_sinal", notes: null, source: "link_publico",
  client: clients[6], service: { id: "s1", name: "Limpeza", durationMin: 30, price: 150.5 },
  deposit: { amountCents: 3000, status: "aguardando", customerReportedAt: at(8, 30), deadlineAt: at(15, 30), confirmedAt: null },
};

test("reported deposit is highlighted; any user confirms it and the slot becomes confirmado", async ({ page }) => {
  let confirmed = 0;
  await page.route(/localhost:3020\/api\/appointments\/p1$/, (r) => r.fulfill({ json: [pending] }));
  await page.route(/localhost:3020\/api\/booking-settings\/pending-deposits$/, (r) =>
    r.fulfill({ json: confirmed ? [] : [{ appointmentId: "a9", startDate: pending.startDate, clientName: "Tais Lopes", professionalName: "Dra. Carla Mendes", serviceName: "Limpeza", amountCents: 3000, customerReportedAt: at(8, 30), deadlineAt: at(15, 30) }] }));
  await page.route(/localhost:3020\/api\/appointments\/a9\/deposit\/confirm$/, (r) => {
    confirmed++;
    return r.fulfill({ json: { ...pending.deposit, status: "pago", confirmedAt: at(8, 40) } });
  });

  await page.goto("/dashboard/calendar");
  await expect(page.getByRole("status").filter({ hasText: "1 sinal aguardando conferência" })).toContainText("Tais Lopes");
  await page.getByRole("group", { name: "Visualização" }).getByRole("button", { name: "Dia" }).click();
  await page.getByRole("button", { name: /Tais Lopes/ }).click();
  const p = page.getByRole("dialog", { name: "Tais Lopes" });
  await expect(p).toContainText("Link público");
  await expect(p).toContainText("Cliente disse que pagou R$ 30,00");
  await expect(p.getByRole("radiogroup", { name: "Status" })).toHaveCount(0); // aguardando_sinal only moves through the deposit
  await p.getByRole("button", { name: "Confirmar sinal" }).click();
  await expect(p).toContainText("Sinal pago R$ 30,00");
  await expect(p).toContainText("Falta R$ 120,50 no balcão");
  expect(confirmed).toBe(1);
  await expect(page.getByText("1 sinal aguardando conferência")).toHaveCount(0); // banner refreshes after the confirm
});
