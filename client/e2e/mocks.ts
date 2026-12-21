import type { Page } from "@playwright/test";

export type Scenario = "filled" | "empty" | "loading" | "error";

export const NOW = new Date(2026, 11, 18, 8, 40); // local time, matches the approved prototype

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
}));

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
  "dashboard/stats": { todayAppointments: 5, totalAppointments: 1284, totalClients: 214, totalProfessionals: 3, noShowsThisMonth: 7 },
  "dashboard/recent-appointments": appointments.slice(0, 5).map(dashAppt),
  "dashboard/upcoming-appointments": appointments.slice(0, 4).map(dashAppt),
  "dashboard/monthly-stats": ["Jul", "Ago", "Set", "Out", "Nov", "Dez"].map((month, i) => ({ month, appointments: 80 + i * 17 })),
  clients,
  professionals,
};

const empty: Record<string, unknown> = {
  "dashboard/stats": { todayAppointments: 0, totalAppointments: 0, totalClients: 0, totalProfessionals: 0, noShowsThisMonth: 0 },
  "dashboard/recent-appointments": [],
  "dashboard/upcoming-appointments": [],
  "dashboard/monthly-stats": [],
  clients: [],
  professionals: [],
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
