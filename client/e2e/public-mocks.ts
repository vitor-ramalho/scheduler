import type { Page, Request } from "@playwright/test";

/** Mocks for the public pages (auth + backoffice). Fixtures stay off the live path: only these tests import them. */
export type Reply = { status?: number; json?: unknown } | "abort" | "pending";
export type Replies = Record<string, Reply | ((req: Request) => Reply)>;

/** Keys look like "POST auth/login". Anything unmatched answers 404 so a stray call is visible. */
export async function mockPublicApi(page: Page, replies: Replies) {
  const calls: string[] = [];
  await page.route(/localhost:3020\/api\//, async (route) => {
    const req = route.request();
    const key = `${req.method()} ${new URL(req.url()).pathname.replace(/^\/api\//, "")}`;
    calls.push(key);
    const found = replies[key];
    const reply = typeof found === "function" ? found(req) : found;
    if (reply === "abort") return route.abort("failed");
    if (reply === "pending") return;
    return route.fulfill({ status: reply?.status ?? (reply ? 200 : 404), json: reply?.json ?? {} });
  });
  return calls;
}

export const ORG_INACTIVE = { status: 403, json: { statusCode: 403, code: "ORGANIZATION_INACTIVE", message: "Organization is inactive" } };

export const sessionUser = {
  id: "u1", email: "marina@clinica.com", firstName: "Marina", lastName: "Alves", role: "user", orgRole: "admin",
  organization: { id: "o1", name: "Clínica Bem Estar", slug: "bem-estar", enabled: true },
};
export const adminUser = {
  id: "a1", email: "admin@agendador.test", firstName: "Ada", lastName: "Dmin", role: "admin",
  organization: { id: "o0", name: "Plataforma", slug: "plataforma", enabled: true },
};

/** "Logged in" = accessToken + user in localStorage (same as the app's useUserStore). */
export async function loginAs(page: Page, user: typeof sessionUser | typeof adminUser) {
  await page.addInitScript((u) => {
    localStorage.setItem("accessToken", "e2e-access");
    localStorage.setItem("refreshToken", "e2e-refresh");
    localStorage.setItem("user", JSON.stringify(u));
  }, user);
}

const org = (n: number, name: string, extra: Record<string, unknown> = {}) => ({
  id: `org${n}`, name, slug: name.toLowerCase().replace(/[^a-z]+/g, "-"), identifier: `1234567800019${n}`,
  phone: `(11) 9000${n}-000${n}`, email: `contato@exemplo-${n}.test`, enabled: true,
  createdAt: `2026-12-${10 + n}T12:00:00.000Z`, updatedAt: `2026-12-${10 + n}T12:00:00.000Z`,
  usersCount: n, clientsCount: n * 10, appointmentsCount: n * 100, ...extra,
});

// API order is createdAt DESC: the newest sign-up (still pending = disabled) comes first.
export const organizations = () => [
  org(3, "Clínica Exemplo Leste", { enabled: false, email: "oi@exemplo-leste.test", slug: "clinica-exemplo-leste" }),
  org(2, "Consultório Exemplo Sul", { email: "", slug: "consultorio-exemplo-sul" }),
  org(1, "Clínica Exemplo Norte", { email: "contato@exemplo-norte.test", slug: "clinica-exemplo-norte" }),
];

/** Stateful backoffice backend: PATCH enable/disable change what the next GET returns. */
export function backofficeReplies(initial = organizations()): Replies {
  const orgs = initial;
  const stats = () => ({
    totalOrganizations: orgs.length,
    enabledOrganizations: orgs.filter((o) => o.enabled).length,
    disabledOrganizations: orgs.filter((o) => !o.enabled).length,
    totalUsers: orgs.reduce((n, o) => n + o.usersCount, 0),
    totalAppointments: orgs.reduce((n, o) => n + o.appointmentsCount, 0),
  });
  const patch = (enabled: boolean) => (req: Request): Reply => {
    const id = new URL(req.url()).pathname.split("/").at(-2);
    const o = orgs.find((x) => x.id === id);
    if (o) o.enabled = enabled;
    return { json: { message: "ok", organization: o } };
  };
  const out: Replies = {
    "GET backoffice/stats": () => ({ json: stats() }),
    "GET backoffice/organizations": () => ({ json: orgs }),
  };
  for (const o of orgs) {
    out[`PATCH backoffice/organizations/${o.id}/disable`] = patch(false);
    out[`PATCH backoffice/organizations/${o.id}/enable`] = patch(true);
  }
  return out;
}

/** The in-page notice (Next adds its own role=alert route announcer, which getByRole("alert") would also hit). */
export const notice = (page: Page) => page.locator("[role=alert]:not(#__next-route-announcer__)");
