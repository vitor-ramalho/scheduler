import api from "./apiService";
import { useUserStore } from "../store/userStore";

export interface IUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: "admin" | "user";
  orgRole?: "admin" | "staff";
  organization?: {
    id: string;
    name: string;
    slug: string;
    identifier?: string;
    phone?: string;
    email?: string;
  };
}

/** Backend error code carried by API failures ({ code } in the body), e.g. ORGANIZATION_INACTIVE. */
export function apiErrorCode(error: unknown): string | undefined {
  return (error as { response?: { data?: { code?: string } } })?.response?.data?.code;
}

/** True when the request never got an HTTP response (offline, DNS, CORS, server down). */
export const isNetworkError = (error: unknown) => !(error as { response?: unknown })?.response;

// Errors are rethrown as-is (axios) so callers can read response.status / data.code.
export async function login(email: string, password: string) {
  const response = await api.post("/auth/login", { email, password });
  const { user, accessToken, refreshToken } = response.data;

  useUserStore.getState().setUser(user, accessToken, refreshToken);
  return user;
}

export async function logout() {
  // Local sign-out must not depend on the server (it may refuse a disabled organization).
  try {
    await api.post("/auth/logout");
  } catch {
    /* ignore: the session is dropped locally regardless */
  } finally {
    useUserStore.getState().clearUser();
    document.cookie = "accessToken=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;";
    document.cookie = "refreshToken=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;";
  }
}

export interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  organizationName: string;
  organizationIdentifier?: string;
  organizationPhone?: string;
  organizationEmail?: string;
}

export interface RegisterResult {
  status: "pending_activation";
  user: { id: string; email: string; firstName: string; lastName: string };
  organization: { id: string; name: string };
}

/** Creates the clinic disabled and does NOT log in (no tokens): an admin releases access in the softV backoffice (admin.softv.cloud). */
export async function register(data: RegisterData): Promise<RegisterResult> {
  const response = await api.post("/auth/register", data);
  return response.data;
}
