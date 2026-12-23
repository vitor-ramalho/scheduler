import axios from "axios";

// No auth interceptor on purpose: the public page must never send a panel session.
const pub = axios.create({ baseURL: `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000"}/api/public/booking` });

export interface PublicService {
  id: string;
  name: string;
  durationMin: number;
  price: number | null; // reais; null = hidden or not priced
  professionals: { id: string; name: string }[];
}
export interface PublicProfile {
  slug: string;
  name: string;
  address: string | null;
  phone: string | null;
  color: string | null;
  logoUrl: string | null;
  description: string | null;
  timezone: string;
  cancelMinNoticeH: number;
  deposit: { policyText: string | null; refundMinNoticeH: number } | null;
  services: PublicService[];
}
export interface Slot {
  start: string;
  professionalId: string;
}
export type DepositStatus = "aguardando" | "pago" | "expirado" | "devolvido" | "retido";
export interface PublicBooking {
  slug: string;
  organization: { name: string; address: string | null; phone: string | null; color: string | null; logoUrl: string | null; timezone: string };
  status: "agendado" | "confirmado" | "realizado" | "faltou" | "cancelado" | "aguardando_sinal";
  start: string;
  end: string;
  service: { id: string; name: string; durationMin: number; price: number | null } | null;
  professional: { id: string; name: string };
  canChange: boolean;
  cancelMinNoticeH: number;
  deposit: {
    amountCents: number;
    status: DepositStatus;
    deadlineAt: string;
    reported: boolean;
    brCode: string | null;
    policyText: string | null;
    refundMinNoticeH: number;
  } | null;
}

export const fetchProfile = async (slug: string): Promise<PublicProfile> => (await pub.get(`/${encodeURIComponent(slug)}`)).data;
export const fetchDays = async (slug: string, serviceId: string, professionalId: string): Promise<string[]> =>
  (await pub.get(`/${encodeURIComponent(slug)}/days`, { params: { serviceId, professionalId } })).data.days;
export const fetchSlots = async (slug: string, serviceId: string, professionalId: string, date: string): Promise<Slot[]> =>
  (await pub.get(`/${encodeURIComponent(slug)}/slots`, { params: { serviceId, professionalId, date } })).data.slots;
export const createBooking = async (
  slug: string,
  body: { serviceId: string; professionalId: string; start: string; name: string; phone: string; email?: string; consent: boolean; website: string },
): Promise<{ token: string; status: string }> => (await pub.post(`/${encodeURIComponent(slug)}/bookings`, body)).data;

const r = (token: string) => `/r/${encodeURIComponent(token)}`;
export const fetchBooking = async (token: string): Promise<PublicBooking> => (await pub.get(r(token))).data;
export const reportPaid = async (token: string): Promise<PublicBooking> => (await pub.post(`${r(token)}/paid`)).data;
export const cancelBooking = async (token: string): Promise<PublicBooking> => (await pub.post(`${r(token)}/cancel`)).data;
export const fetchRescheduleDays = async (token: string): Promise<string[]> => (await pub.get(`${r(token)}/days`)).data.days;
export const fetchRescheduleSlots = async (token: string, date: string): Promise<Slot[]> =>
  (await pub.get(`${r(token)}/slots`, { params: { date } })).data.slots;
export const rescheduleBooking = async (token: string, start: string): Promise<PublicBooking> =>
  (await pub.post(`${r(token)}/reschedule`, { start })).data;

/** API error code (SLOT_TAKEN, DUPLICATE_BOOKING, RATE_LIMITED, TOO_LATE, …) or the HTTP status. */
export function errorCode(err: unknown): string {
  const res = (err as { response?: { status?: number; data?: { code?: string } } })?.response;
  if (!res) return "NETWORK";
  return res.data?.code ?? (res.status === 429 ? "RATE_LIMITED" : String(res.status));
}
