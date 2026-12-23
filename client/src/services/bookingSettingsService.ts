import api from "./apiService";

export type PixKeyType = "cpf" | "cnpj" | "email" | "phone" | "evp";
export interface BookingRules {
  publicEnabled: boolean;
  minNoticeMin: number;
  maxDays: number;
  bufferMin: number;
  cancelMinNoticeH: number;
  color: string | null;
  logoUrl: string | null;
  description: string | null;
}
export interface DepositRules {
  enabled: boolean;
  kind: "fixed" | "percent";
  value: number; // cents when fixed, 1-100 when percent
  deadlineMin: number;
  onlyNewClients: boolean;
  refundMinNoticeH: number;
  policyText: string | null;
}
export interface PixInfo {
  keyType: PixKeyType;
  key: string;
  merchantName: string;
  city: string;
}
export interface BookingSettingsView {
  slug: string;
  slugValid: boolean;
  link: string;
  booking: BookingRules;
  deposit: DepositRules;
  pix: PixInfo | null;
}
export type BookingSettingsPatch = Partial<BookingRules> & { slug?: string; deposit?: Partial<DepositRules>; pix?: PixInfo };

export interface DepositReport {
  receivedCents: number;
  receivedCount: number;
  retainedCents: number;
  retainedCount: number;
  refundedCents: number;
  refundedCount: number;
}
export interface BookingMetrics {
  bySource: Record<"agenda" | "link_publico" | "whatsapp", number>;
  noShow: { withDeposit: number; withDepositNoShow: number; withoutDeposit: number; withoutDepositNoShow: number; withDepositRate: number | null; withoutDepositRate: number | null };
  medianMinutesToPay: number | null;
}
export interface PendingDeposit {
  appointmentId: string;
  startDate: string;
  clientName: string;
  professionalName: string;
  serviceName: string | null;
  amountCents: number;
  customerReportedAt: string;
  deadlineAt: string;
}

export const fetchBookingSettings = async (): Promise<BookingSettingsView> => (await api.get("/booking-settings")).data;
export const saveBookingSettings = async (patch: BookingSettingsPatch): Promise<BookingSettingsView> => (await api.patch("/booking-settings", patch)).data;
export const fetchDepositReport = async (from: string, to: string): Promise<DepositReport> => (await api.get("/booking-settings/report", { params: { from, to } })).data;
export const fetchBookingMetrics = async (from: string, to: string): Promise<BookingMetrics> => (await api.get("/booking-settings/metrics", { params: { from, to } })).data;
export const fetchPendingDeposits = async (): Promise<PendingDeposit[]> => (await api.get("/booking-settings/pending-deposits")).data;
