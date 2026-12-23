import api from "./apiService";

export type EntryKind = "servico" | "estorno" | "ajuste" | "sinal_retido";
export type PaymentMethod = "pix" | "dinheiro" | "transferencia" | "outro";
export const PAYMENT_METHODS: PaymentMethod[] = ["pix", "dinheiro", "transferencia", "outro"];

/** Money is always integer cents; percent is a number with up to 2 decimals. */
export interface CommissionEntry {
  id: string;
  appointmentId: string | null;
  kind: EntryKind;
  serviceName: string | null;
  clientName: string | null;
  baseCents: number;
  percent: number;
  amountCents: number;
  occurredAt: string;
  reason: string | null;
  reversalOfId: string | null;
  reversed: boolean;
  closingId: string | null;
  createdAt: string;
  createdByName: string | null;
  status: "aberto" | "pago";
  late: boolean;
  noPrice: boolean;
}

export interface Totals {
  appointments: number;
  baseCents: number;
  commissionCents: number;
  adjustmentsCents: number;
  openCents: number;
  paidCents: number;
  openCount: number;
}

export interface ProfessionalStatement extends Totals {
  professionalId: string;
  professionalName: string;
  enabled: boolean;
  entries: CommissionEntry[];
}

export interface Statement {
  from: string;
  to: string;
  professionals: ProfessionalStatement[];
}

export interface CommissionRule {
  professionalId: string;
  professionalName: string;
  enabled: boolean;
  defaultPercent: number;
  overrides: { serviceId: string; percent: number }[];
}

export interface Closing {
  id: string;
  professionalId: string;
  professionalName: string;
  periodFrom: string;
  periodTo: string;
  totalCents: number;
  paidAt: string;
  paymentMethod: PaymentMethod;
  note: string | null;
  paidByName: string | null;
  createdAt: string;
}

export type ClosingDetail = Closing & Totals & { entries: CommissionEntry[] };

export const fetchStatement = async (from: string, to: string): Promise<Statement> =>
  (await api.get("/commissions/statement", { params: { from, to } })).data;
export const fetchRules = async (): Promise<CommissionRule[]> => (await api.get("/commissions/rules")).data;
export const saveRule = async (professionalId: string, body: Omit<CommissionRule, "professionalId" | "professionalName">): Promise<CommissionRule> =>
  (await api.put(`/commissions/rules/${professionalId}`, body)).data;
/** `enabled` = "Usar comissão" (org switch, off by default). */
export interface CommissionSettings { enabled: boolean; includeRetainedDeposit: boolean }
export const fetchSettings = async (): Promise<CommissionSettings> => (await api.get("/commissions/settings")).data;
export const saveSettings = async (body: Partial<CommissionSettings>): Promise<CommissionSettings> =>
  (await api.put("/commissions/settings", body)).data;

/** "Atendimentos por profissional": always available, independent of the commission switch. */
export interface PerformanceAppointment {
  appointmentId: string;
  startDate: string;
  status: "realizado" | "faltou" | "cancelado";
  priceCents: number | null;
  serviceName: string | null;
  clientName: string | null;
}
export interface PerformanceTotals {
  realizados: number;
  faltas: number;
  cancelados: number;
  revenueCents: number;
  averageTicketCents: number | null;
  unpriced: number;
}
export interface ProfessionalPerformance extends PerformanceTotals {
  professionalId: string;
  professionalName: string;
  appointments: PerformanceAppointment[];
}
export interface PerformanceReport { from: string; to: string; professionals: ProfessionalPerformance[]; total: PerformanceTotals }
export const fetchPerformance = async (from: string, to: string): Promise<PerformanceReport> =>
  (await api.get("/performance", { params: { from, to } })).data;
export const createAdjustment = async (body: { professionalId: string; amountCents: number; reason: string }) =>
  (await api.post("/commissions/adjustments", body)).data;
export const createClosing = async (body: {
  professionalId: string; from: string; to: string; paidAt: string; paymentMethod: PaymentMethod; note?: string;
}): Promise<Closing> => (await api.post("/commissions/closings", body)).data;
export const fetchClosings = async (): Promise<Closing[]> => (await api.get("/commissions/closings")).data;
export const fetchClosing = async (id: string): Promise<ClosingDetail> => (await api.get(`/commissions/closings/${id}`)).data;
