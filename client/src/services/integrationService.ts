import api from "./apiService";

export interface CaixaIntegration {
  configured: boolean;
  caixaBaseUrl: string;
  /** masked, e.g. "sk_live_ab1…"; the key itself is never returned */
  keyHint: string;
  enabled: boolean;
  loyaltyEnabled: boolean;
}

export type DeliveryStatus = "pending" | "delivered" | "failed";
export interface OsDeliveryRow {
  id: string;
  appointmentId: string;
  status: DeliveryStatus;
  attempts: number;
  osNumber: string | null;
  lastError: string | null;
  createdAt: string;
}

export async function fetchCaixaIntegration(): Promise<CaixaIntegration> {
  return (await api.get("/integrations/caixa")).data;
}
export async function saveCaixaIntegration(body: { caixaBaseUrl: string; key?: string; enabled: boolean; loyaltyEnabled: boolean }): Promise<CaixaIntegration> {
  return (await api.put("/integrations/caixa", body)).data;
}
export async function testCaixaIntegration(): Promise<{ ok: boolean; enabled: boolean }> {
  return (await api.post("/integrations/caixa/test")).data;
}
export async function fetchOsDeliveries(): Promise<OsDeliveryRow[]> {
  return (await api.get("/integrations/caixa/deliveries")).data;
}
