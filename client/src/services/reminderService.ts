import api from "./apiService";

export interface ReminderSettings {
  email: boolean;
  whatsapp: boolean;
  whatsappBooking: boolean;
  leadHours: number[];
}

export type TemplateStatus = "APPROVED" | "PENDING" | "REJECTED" | "ERROR" | string;
export interface TemplateState {
  status: TemplateStatus;
  reason?: string | null;
}
export interface WhatsappConnection {
  connected: boolean;
  displayPhone?: string;
  templates?: Record<string, TemplateState>;
}

export interface ReminderPreview {
  sample: boolean;
  appointment: { id: string; clientName: string | null; startDate: string } | null;
  email: { subject: string; text: string };
  whatsapp: { template: string; body: string; footer: string; buttons: string[] };
}

export type ReminderStatusCode = "enviando" | "enviado" | "entregue" | "lido" | "falhou" | "respondido";
export interface ReminderLogRow {
  id: string;
  appointmentId: string;
  appointmentStart: string;
  clientName: string | null;
  channel: "email" | "whatsapp";
  kind: string; // lembrete_<N>h | confirmacao | optout
  status: ReminderStatusCode;
  attempts: number;
  error: string | null;
  response: string | null;
  updatedAt: string;
}

export interface HandoffConversation {
  waId: string;
  clientName: string | null;
  handoffUntil: string | null;
  updatedAt: string;
}

export interface ReminderHistoryPage {
  items: ReminderLogRow[];
  total: number;
  pageSize: number;
}

export async function fetchReminderSettings(): Promise<ReminderSettings> {
  return (await api.get("/reminders/settings")).data;
}
export async function patchReminderSettings(patch: Partial<ReminderSettings>): Promise<ReminderSettings> {
  return (await api.patch("/reminders/settings", patch)).data;
}
export async function fetchReminderPreview(): Promise<ReminderPreview> {
  return (await api.get("/reminders/preview")).data;
}
export async function fetchReminderHistory(
  opts: { page?: number; appointmentId?: string; channel?: "email" | "whatsapp" } = {},
): Promise<ReminderHistoryPage> {
  return (await api.get("/reminders/history", { params: opts })).data;
}
export type WhatsappSignupConfig = { enabled: false } | { enabled: true; appId: string; configId: string; graphVersion: string };

export async function fetchWhatsappSignupConfig(): Promise<WhatsappSignupConfig> {
  return (await api.get("/whatsapp/connection/signup-config")).data;
}

export async function connectWhatsappEmbedded(body: { code: string; phoneNumberId?: string; wabaId?: string }): Promise<WhatsappConnection> {
  return (await api.post("/whatsapp/connection/embedded-signup", body)).data;
}

export async function fetchWhatsappConnection(): Promise<WhatsappConnection> {
  return (await api.get("/whatsapp/connection")).data;
}
export async function fetchHandoffConversations(): Promise<HandoffConversation[]> {
  return (await api.get("/whatsapp/conversations", { params: { handoff: true } })).data;
}
export async function releaseConversation(waId: string) {
  return (await api.post(`/whatsapp/conversations/${encodeURIComponent(waId)}/release`)).data;
}
