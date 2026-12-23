import api from "./apiService";

export interface ServiceItem {
  id: string;
  name: string;
  durationMin: number;
  /** BRL; null = not priced */
  price: number | null;
  active: boolean;
  onlineVisible?: boolean;
  hidePrice?: boolean;
  deposit?: ServiceDepositOverride | null;
  professionals: { id: string; name: string; workingHours?: WorkingRange[] }[];
}

/** null = follow the business setting; enabled false = never charge for this service. value in cents (fixed). */
export interface ServiceDepositOverride {
  enabled: boolean;
  kind?: "fixed" | "percent";
  value?: number;
}

/** weekday 0 (Sunday) – 6 (Saturday), "HH:mm" */
export interface WorkingRange {
  weekday: number;
  start: string;
  end: string;
}

export interface ServiceInput {
  name: string;
  durationMin: number;
  price?: number | null;
  active: boolean;
  onlineVisible?: boolean;
  hidePrice?: boolean;
  deposit?: ServiceDepositOverride | null;
  professionalIds: string[];
}

export async function fetchServices(): Promise<ServiceItem[]> {
  return (await api.get("/services")).data;
}

export async function createService(data: ServiceInput): Promise<ServiceItem> {
  return (await api.post("/services", data)).data;
}

export async function updateService(id: string, data: Partial<ServiceInput>): Promise<ServiceItem> {
  return (await api.patch(`/services/${id}`, data)).data;
}

export async function deleteService(id: string) {
  return (await api.delete(`/services/${id}`)).data;
}

export type WaState = "available" | "noHours" | "noProfessional" | "inactive";
/** "No WhatsApp" badge (contract rule): inactive, no professional, none with working hours, else available. */
export const whatsappState = (s: ServiceItem): WaState =>
  !s.active ? "inactive" : !s.professionals.length ? "noProfessional" : !s.professionals.some((p) => p.workingHours?.length) ? "noHours" : "available";
