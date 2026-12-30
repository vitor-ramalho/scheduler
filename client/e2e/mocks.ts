import type { Page } from "@playwright/test";

export type Scenario = "filled" | "empty" | "loading" | "error";

export const NOW = new Date(2026, 11, 18, 8, 40); // local time, matches the approved prototype

const iso0 = (h: number, m = 0) => new Date(2026, 11, 18, h, m).toISOString();
const at = (h: number, m = 0, dayOffset = 0) => new Date(2026, 11, 18 + dayOffset, h, m).toISOString();

export const clients = [
  "Ana Souza", "Bruno Lima", "Carlos Dias", "Juliana Alves",
  "Mariana Rocha", "Pedro Santos", "Tais Lopes", "Nina Reis",
].map((name, i) => ({
  id: `c${i + 1}`,
  identifier: `1234567890${i}`,
  name,
  phone: `(11) 9${8000 + i}-000${i}`,
  email: `${name.split(" ")[0].toLowerCase()}@exemplo.com`,
}));

export const professionals = ["Dra. Carla Mendes", "Rafael Costa", "Dra. Lúcia Prado"].map((name, i) => ({
  id: `p${i + 1}`,
  name,
  email: `prof${i + 1}@exemplo.com`,
  phone: `(11) 3000-000${i}`,
  active: true,
  // only the first has working hours: the others show "sem expediente"
  workingHours: i === 0 ? [1, 2, 3, 4, 5].flatMap((weekday) => [{ weekday, start: "08:00", end: "12:00" }, { weekday, start: "14:00", end: "18:00" }]) : [],
}));

export const services = [
  { id: "s1", name: "Limpeza", durationMin: 30, price: 150.5, active: true, professionals: [professionals[0], professionals[1]] },
  { id: "s2", name: "Canal", durationMin: 90, price: null, active: true, professionals: [professionals[0]] },
  { id: "s3", name: "Clareamento", durationMin: 60, price: null, active: true, professionals: [professionals[1]] },
  { id: "s4", name: "Avaliação", durationMin: 20, price: null, active: true, professionals: [] },
  { id: "s5", name: "Ortodontia", durationMin: 45, price: null, active: false, professionals: [professionals[0]] },
];

export const caixaIntegration = { configured: true, caixaBaseUrl: "https://caixa.exemplo.com.br/api", keyHint: "sk_live_ab1…", enabled: true, loyaltyEnabled: false };
export const osDeliveries = [
  { id: "d1", appointmentId: "a4", status: "delivered", attempts: 1, osNumber: "OS-000012", lastError: null, createdAt: iso0(15, 31) },
  { id: "d2", appointmentId: "a3", status: "pending", attempts: 2, osNumber: null, lastError: "HTTP 503", createdAt: iso0(14, 50) },
  { id: "d3", appointmentId: "a2", status: "failed", attempts: 1, osNumber: null, lastError: "HTTP 401", createdAt: iso0(11, 5) },
];
export const bookingSettings = {
  slug: "bem-estar", slugValid: true, link: "https://agendador.softv.cloud/agendar/bem-estar",
  booking: { publicEnabled: true, minNoticeMin: 120, maxDays: 14, bufferMin: 0, cancelMinNoticeH: 2, color: null, logoUrl: null, description: null },
  deposit: { enabled: false, kind: "fixed", value: 0, deadlineMin: 15, onlyNewClients: false, refundMinNoticeH: 24, policyText: null },
  pix: null,
};
const depositReport = { receivedCents: 0, receivedCount: 0, retainedCents: 0, retainedCount: 0, refundedCents: 0, refundedCount: 0 };
const bookingMetrics = {
  bySource: { agenda: 5, link_publico: 0, whatsapp: 0 },
  noShow: { withDeposit: 0, withDepositNoShow: 0, withoutDeposit: 2, withoutDepositNoShow: 1, withDepositRate: null, withoutDepositRate: 0.5 },
  medianMinutesToPay: null,
};
export const reminderSettings = { email: true, whatsapp: true, whatsappBooking: true, leadHours: [2, 24] };
export const connection = {
  connected: true,
  displayPhone: "+55 11 3456-7890",
  templates: { lembrete_consulta: { status: "APPROVED" }, confirmacao_agendamento: { status: "APPROVED" } },
};
const iso = (h: number, m = 0, dayOffset = 0) => new Date(2026, 11, 18 + dayOffset, h, m).toISOString();
export const history = [
  { id: "h1", appointmentId: "a1", appointmentStart: iso(9, 0, 3), clientName: "Ana Souza", channel: "whatsapp", kind: "lembrete_24h", status: "respondido", attempts: 1, error: null, response: "Confirmar", updatedAt: iso(9, 0, 2) },
  { id: "h2", appointmentId: "a1", appointmentStart: iso(9, 0, 3), clientName: "Ana Souza", channel: "email", kind: "lembrete_24h", status: "enviado", attempts: 1, error: null, response: null, updatedAt: iso(9, 0, 2) },
  { id: "h3", appointmentId: "a2", appointmentStart: iso(8, 0, 3), clientName: "João Reis", channel: "whatsapp", kind: "lembrete_24h", status: "lido", attempts: 1, error: null, response: null, updatedAt: iso(8, 0, 2) },
  { id: "h4", appointmentId: "a3", appointmentStart: iso(7, 0, 3), clientName: "Bia Rocha", channel: "whatsapp", kind: "lembrete_24h", status: "falhou", attempts: 3, error: "Número sem WhatsApp", response: null, updatedAt: iso(7, 0, 2) },
];
export const handoffRows = [{ waId: "5511912345678", clientName: "Pedro Lima", handoffUntil: iso(10, 12, 1), updatedAt: iso(10, 12) }];
export const preview = {
  sample: false,
  appointment: { id: "a1", clientName: "Ana Souza", startDate: iso(9, 0, 3) },
  email: { subject: "Lembrete da sua consulta - Clínica Bem Estar", text: "Olá Ana Souza,\nLembramos da sua consulta.\nProfissional: Dra. Carla Mendes\nData: segunda-feira, 21 de dezembro de 2026\nHorário: 09:00\nLocal: Clínica Bem Estar" },
  whatsapp: { template: "lembrete_consulta", body: "Olá Ana Souza, lembrete da sua consulta de Limpeza com Dra. Carla Mendes em segunda-feira, 21 de dezembro de 2026 às 09:00 na Clínica Bem Estar.", footer: "Responda SAIR para não receber mais.", buttons: ["Confirmar", "Não poderei ir"] },
};

// Commissions: Rafael has a late (previous-month) entry, a reversal and an adjustment; Carla is fully paid.
const entry = (o: Record<string, unknown>) => ({
  appointmentId: "a4", serviceName: "Limpeza", clientName: "Juliana Alves", baseCents: 15050, percent: 40, amountCents: 6020,
  reason: null, reversalOfId: null, reversed: false, closingId: null, createdAt: at(16), createdByName: null,
  status: "aberto", late: false, noPrice: false, kind: "servico", ...o,
});
const perfAppt = (appointmentId: string, startDate: string, status: string, priceCents: number | null, serviceName = "Limpeza") =>
  ({ appointmentId, startDate, status, priceCents, serviceName, clientName: "Ana Souza" });
export const performanceReport = {
  from: "2026-12-01", to: "2026-12-31",
  professionals: [
    { professionalId: "p1", professionalName: "Dra. Carla Mendes", realizados: 3, faltas: 1, cancelados: 1, revenueCents: 30100,
      averageTicketCents: 15050, unpriced: 1,
      appointments: [
        perfAppt("pa1", "2026-12-02T13:00:00.000Z", "realizado", 15050),
        perfAppt("pa2", "2026-12-03T13:00:00.000Z", "realizado", 15050),
        perfAppt("pa3", "2026-12-04T13:00:00.000Z", "realizado", null, "Avaliação"),
        perfAppt("pa4", "2026-12-05T13:00:00.000Z", "faltou", null),
        perfAppt("pa5", "2026-12-06T13:00:00.000Z", "cancelado", null),
      ] },
    { professionalId: "p2", professionalName: "Rafael Costa", realizados: 1, faltas: 0, cancelados: 0, revenueCents: 8000,
      averageTicketCents: 8000, unpriced: 0, appointments: [perfAppt("pb1", "2026-12-09T14:00:00.000Z", "realizado", 8000, "Canal")] },
  ],
  total: { realizados: 4, faltas: 1, cancelados: 1, revenueCents: 38100, averageTicketCents: 12700, unpriced: 1 },
};

export const commissionStatement = {
  from: "2026-12-01", to: "2026-12-31",
  professionals: [
    { professionalId: "p1", professionalName: "Dra. Carla Mendes", enabled: true, appointments: 1, baseCents: 15050, commissionCents: 6020,
      adjustmentsCents: 0, openCents: 0, paidCents: 6020, openCount: 0,
      entries: [entry({ id: "e1", closingId: "cl1", status: "pago" })] },
    { professionalId: "p2", professionalName: "Rafael Costa", enabled: true, appointments: 2, baseCents: 15050, commissionCents: 4515,
      adjustmentsCents: -500, openCents: 4015, paidCents: 0, openCount: 5,
      entries: [
        entry({ id: "e2", occurredAt: at(10, 0, -20), percent: 30, amountCents: 4515, late: true }),
        entry({ id: "e3", occurredAt: at(11), percent: 30, amountCents: 4515, reversed: true, clientName: "Bruno Lima" }),
        entry({ id: "e4", occurredAt: at(11), kind: "estorno", baseCents: -15050, percent: 30, amountCents: -4515, reversalOfId: "e3", clientName: "Bruno Lima" }),
        entry({ id: "e5", occurredAt: at(14), serviceName: "Canal", baseCents: 0, percent: 30, amountCents: 0, noPrice: true, clientName: "Carlos Dias" }),
        entry({ id: "e6", occurredAt: at(17), kind: "ajuste", appointmentId: null, serviceName: null, clientName: null, baseCents: 0, percent: 0,
          amountCents: -500, reason: "Desconto; produto \"X\"", createdByName: "Marina Alves" }),
      ] },
  ],
};
export const commissionRules = [
  { professionalId: "p1", professionalName: "Dra. Carla Mendes", enabled: true, defaultPercent: 40, overrides: [{ serviceId: "s2", percent: 50 }] },
  { professionalId: "p2", professionalName: "Rafael Costa", enabled: true, defaultPercent: 30, overrides: [] },
  { professionalId: "p3", professionalName: "Dra. Lúcia Prado", enabled: false, defaultPercent: 0, overrides: [] },
];
export const commissionClosings = [
  { id: "cl1", professionalId: "p1", professionalName: "Dra. Carla Mendes", periodFrom: "2026-11-01", periodTo: "2026-11-30", totalCents: 6020,
    paidAt: "2026-12-05", paymentMethod: "pix", note: null, paidByName: "Marina Alves", createdAt: at(9, 0, -13) },
];

type Appt = { id: string; clientId: string; startDate: string; endDate: string; status: string; notes: string | null; client: (typeof clients)[number] };
// a1 agendado (with notes) · a2 confirmado · a3 faltou (45 min) · a4 realizado · a5 next day · a6 cancelado (hidden by default)
const appointments: Appt[] = [
  { id: "a1", clientId: "c1", startDate: at(9), endDate: at(9, 30), status: "agendado", notes: "Trazer exames anteriores.", client: clients[0] },
  { id: "a2", clientId: "c2", startDate: at(10, 30), endDate: at(11), status: "confirmado", notes: null, client: clients[1] },
  { id: "a3", clientId: "c3", startDate: at(14), endDate: at(14, 45), status: "faltou", notes: null, client: clients[2] },
  { id: "a4", clientId: "c4", startDate: at(15, 30), endDate: at(16), status: "realizado", notes: null, client: clients[3] },
  { id: "a5", clientId: "c5", startDate: at(9, 0, 1), endDate: at(9, 30, 1), status: "agendado", notes: null, client: clients[4] },
  { id: "a6", clientId: "c6", startDate: at(11, 30), endDate: at(12), status: "cancelado", notes: null, client: clients[5] },
];

const dashAppt = (a: Appt, p: number) => ({
  id: a.id, clientName: a.client.name, professionalName: professionals[p % 3].name,
  startDate: a.startDate, endDate: a.endDate, status: a.status,
});

const filled: Record<string, unknown> = {
  "booking-settings": bookingSettings,
  "booking-settings/report": depositReport,
  "booking-settings/metrics": bookingMetrics,
  "dashboard/stats": { todayAppointments: 5, totalAppointments: 1284, totalClients: 214, totalProfessionals: 3, noShowsThisMonth: 7 },
  "dashboard/recent-appointments": appointments.slice(0, 5).map(dashAppt),
  "dashboard/upcoming-appointments": appointments.slice(0, 4).map(dashAppt),
  "dashboard/monthly-stats": ["Jul", "Ago", "Set", "Out", "Nov", "Dez"].map((month, i) => ({ month, appointments: 80 + i * 17 })),
  clients,
  professionals,
  services,
  "integrations/caixa": caixaIntegration,
  "integrations/caixa/deliveries": osDeliveries,
  "reminders/settings": reminderSettings,
  "reminders/preview": preview,
  "reminders/history": { items: history, total: history.length, pageSize: 20 },
  "whatsapp/connection": connection,
  "whatsapp/conversations": handoffRows,
  "commissions/statement": commissionStatement,
  "commissions/rules": commissionRules,
  "commissions/settings": { enabled: true, includeRetainedDeposit: false },
  "commissions/closings": commissionClosings,
  performance: performanceReport,
};

const empty: Record<string, unknown> = {
  "booking-settings": bookingSettings,
  "booking-settings/report": depositReport,
  "booking-settings/metrics": bookingMetrics,
  "dashboard/stats": { todayAppointments: 0, totalAppointments: 0, totalClients: 0, totalProfessionals: 0, noShowsThisMonth: 0 },
  "dashboard/recent-appointments": [],
  "dashboard/upcoming-appointments": [],
  "dashboard/monthly-stats": [],
  clients: [],
  professionals: [],
  services: [],
  "integrations/caixa": { configured: false, caixaBaseUrl: "", keyHint: "", enabled: false, loyaltyEnabled: false },
  "integrations/caixa/deliveries": [],
  "reminders/settings": { email: true, whatsapp: false, whatsappBooking: false, leadHours: [24] },
  "reminders/preview": { ...preview, sample: true, appointment: null },
  "reminders/history": { items: [], total: 0, pageSize: 20 },
  "whatsapp/connection": { connected: false },
  "whatsapp/conversations": [],
  "commissions/statement": { from: "2026-12-01", to: "2026-12-31", professionals: [] },
  "commissions/rules": [],
  "commissions/settings": { enabled: false, includeRetainedDeposit: false },
  "commissions/closings": [],
  performance: { from: "2026-12-01", to: "2026-12-31", professionals: [], total: { realizados: 0, faltas: 0, cancelados: 0, revenueCents: 0, averageTicketCents: null, unpriced: 0 } },
};

/** Intercepts every backend call (NEXT_PUBLIC_API_URL host) so no real API is needed. Returns the per-path request counter. */
export async function mockApi(page: Page, scenario: Scenario) {
  const hits: Record<string, number> = {};
  const data = scenario === "empty" ? empty : filled;
  const appts: Appt[] = structuredClone(appointments); // per-test state: PATCHes below mutate it
  await page.route(/localhost:3020\/api\//, async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\//, "");
    hits[path] = (hits[path] ?? 0) + 1;
    const patch = path.match(/^appointments\/([^/]+)\/(details|status)$/);
    if (route.request().method() === "PATCH" && patch) {
      const a = appts.find((x) => x.id === patch[1]);
      if (!a) return route.fulfill({ status: 404, json: { statusCode: 404 } });
      Object.assign(a, route.request().postDataJSON());
      return route.fulfill({ json: { ...a, clientName: a.client.name, professionalName: professionals[0].name } });
    }
    // creates echo the body plus an id, like the real API; anything else non-GET is an empty ack
    if (route.request().method() === "POST" && (path === "clients" || path.startsWith("appointments/"))) {
      return route.fulfill({ json: { id: path === "clients" ? "c-new" : "a-new", ...route.request().postDataJSON() } });
    }
    if (route.request().method() !== "GET") return route.fulfill({ json: {} });
    if (scenario === "loading") return; // never answered: stays pending
    if (scenario === "error") return route.fulfill({ status: 500, json: { message: "boom" } });
    if (path === "appointments/p1") return route.fulfill({ json: appts });
    return route.fulfill({ json: data[path] ?? [] });
  });
  return hits;
}
