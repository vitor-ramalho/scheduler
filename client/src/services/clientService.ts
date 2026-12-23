import api from "./apiService";

export interface Client {
  id?: string;
  identifier?: string | null;
  name: string;
  phone: string;
  email?: string | null;
  /** Write-only: the server records who/when/source of the consent. */
  whatsappConsent?: boolean;
  whatsappConsentAt?: string | null;
  whatsappConsentSource?: "recepcao" | "whatsapp" | null;
  /** Absent until the API ships the consenting user's name: the UI then omits the name. */
  whatsappConsentByName?: string | null;
  whatsappOptOutAt?: string | null;
}

export interface ClientDuplicate {
  field: "phone" | "email";
  existing: { id: string; name: string };
}

/** 409 CLIENT_DUPLICATE body, or undefined for any other error. */
export function duplicateOf(err: unknown): ClientDuplicate | undefined {
  const r = (err as { response?: { status?: number; data?: { code?: string; field?: "phone" | "email"; existing?: { id: string; name: string } } } })?.response;
  return r?.status === 409 && r.data?.code === "CLIENT_DUPLICATE" && r.data.field && r.data.existing
    ? { field: r.data.field, existing: r.data.existing }
    : undefined;
}

export async function getClientByIdentifier(identifier: string) {
  try {
    const response = await api.get(`/clients/search?identifier=${identifier}`);
    return response.data[0];
  } catch (error) {
    console.error("Error fetching client by identifier:", error);
    throw error;
  }
}

export async function addClient(clientData: Client) {
  const response = await api.post("/clients", clientData);
  return response.data;
}

export async function fetchClients(): Promise<Client[]> {
  const response = await api.get("/clients");
  return response.data;
}

export async function updateClient(clientId: string, clientData: Client) {
  const response = await api.patch(`/clients/${clientId}`, clientData);
  return response.data;
}

/** LGPD erase on request: keeps the history, wipes the personal data (admin only). */
export async function anonymizeClient(clientId: string): Promise<Client> {
  return (await api.post(`/clients/${clientId}/anonymize`)).data;
}

export async function deleteClient(clientId: string) {
  const response = await api.delete(`/clients/${clientId}`);
  return response.data;
}