import type { Page, Request } from "@playwright/test";

/** Mocks for the public pages (auth + backoffice-moved). Fixtures stay off the live path: only these tests import them. */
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

/** The in-page notice (Next adds its own role=alert route announcer, which getByRole("alert") would also hit). */
export const notice = (page: Page) => page.locator("[role=alert]:not(#__next-route-announcer__)");
