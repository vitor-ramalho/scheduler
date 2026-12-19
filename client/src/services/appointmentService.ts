import { AppointmentData } from '@/components/modals/CreateAppointmentModal';
import type { AppointmentStatus } from '@/components/ui/status-badge';
import api from './apiService';

export interface AppointmentItem {
  id: string;
  startDate: string;
  endDate: string;
  status?: AppointmentStatus;
  notes?: string | null;
}

export async function fetchAvailableTimeSlots(date: string, consultationType: string) {
  const response = await api.get(`/appointments/slots?date=${date}&type=${consultationType}`);
  return response.data;
}

export async function bookAppointment(appointmentData: AppointmentData) {
  const response = await api.post(`/appointments/${appointmentData.professionalId}`, appointmentData);
  return response.data;
}

export async function fetchProfessionalAppointments(professionalId: string): Promise<AppointmentItem[]> {
  const response = await api.get(`/appointments/${professionalId}`);
  return response.data;
}

export async function updateAppointmentDetails(
  id: string,
  body: { startDate?: string; endDate?: string; professionalId?: string; notes?: string },
): Promise<AppointmentItem> {
  return (await api.patch(`/appointments/${id}/details`, body)).data;
}

export async function updateAppointmentStatus(id: string, status: AppointmentStatus): Promise<AppointmentItem> {
  return (await api.patch(`/appointments/${id}/status`, { status })).data;
}

/** ISO start of the clashing appointment when the API answered 409 APPOINTMENT_CONFLICT, else undefined. */
export function conflictStartOf(err: unknown): string | undefined {
  const r = (err as { response?: { status?: number; data?: { code?: string; conflictStart?: string } } })?.response;
  return r?.status === 409 && r.data?.code === 'APPOINTMENT_CONFLICT' ? r.data.conflictStart : undefined;
}
