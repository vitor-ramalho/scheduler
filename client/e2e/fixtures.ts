import { test as base, expect } from "@playwright/test";
import { mockApi, NOW, type Scenario } from "./mocks";

const user = {
  id: "u1", email: "marina@clinica.com", firstName: "Marina", lastName: "Alves", role: "user", orgRole: "admin",
  organization: { id: "o1", name: "Clínica Bem Estar", slug: "bem-estar", plan: "pro", enabled: true },
};

type Fixtures = {
  /** Logged-in page with the API mocked. Choose the scenario with `test.use({ scenario })`. */
  scenario: Scenario;
  /** Clinic role of the logged-in user. */
  orgRole: "admin" | "staff";
  hits: Record<string, number>;
};

export const test = base.extend<Fixtures>({
  scenario: ["filled", { option: true }],
  orgRole: ["admin", { option: true }],
  hits: [async ({ page, scenario, orgRole }, use) => {
    // The app's "logged in" = accessToken + user in localStorage (useUserStore/useAuth); no cookie, no profile call.
    await page.addInitScript((u) => {
      localStorage.setItem("accessToken", "e2e-access");
      localStorage.setItem("refreshToken", "e2e-refresh");
      localStorage.setItem("user", JSON.stringify(u));
    }, { ...user, orgRole });
    // Next dev indicator sits over the sidebar's bottom button and into screenshots; hide it (dev-only chrome).
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const st = document.createElement("style");
        st.textContent = "nextjs-portal{display:none!important}";
        document.head.append(st);
      });
    });
    await page.clock.setFixedTime(NOW);
    await use(await mockApi(page, scenario));
  }, { auto: true }],
});

export { expect };
