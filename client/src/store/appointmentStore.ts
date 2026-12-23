import api from '@/services/apiService';
import type { AppointmentStatus } from '@/components/ui/status-badge';
import { create } from 'zustand';
import type { AppointmentDepositInfo, AppointmentSource } from '@/services/appointmentService';

export interface Client { 
  identifier: string,
  name: string,
  phone: string,
  email: string,
}

interface Appointment {
  id: string;
  clientId: string;
  startDate: string; // ISO 8601 format
  endDate: string;   // ISO 8601 format
  status?: AppointmentStatus; // absent on just-created items: treated as agendado
  notes?: string | null;
  service?: { id: string; name: string; durationMin: number; price?: number | null } | null;
  source?: AppointmentSource;
  createdAt?: string;
  deposit?: AppointmentDepositInfo | null;
  client: Client
}

interface AppointmentState {
  appointments: Appointment[];
  loading: boolean;
  error: string | null;
  professionalId: string | null;
  fetchAppointments: (professionalId: string) => Promise<void>;
  /** Re-fetch the last loaded professional without the loading state (the grid stays drawn). */
  refresh: () => Promise<void>;
  patchAppointment: (id: string, patch: Partial<Appointment>) => void;
  setAppointment: (appointment: Appointment) => void;
  clearAppointment: () => void;
}

export const useAppointmentStore = create<AppointmentState>((set, get) => ({
  appointments: [],
  loading: false,
  error: null,
  professionalId: null,
  fetchAppointments: async (professionalId) => {
    set({ loading: true, error: null, professionalId });
    try {
      const response = await api.get(`/appointments/${professionalId}`);
      const data: Appointment[] = response.data;
      set({ appointments: data, loading: false });
    } catch {
      set({ error: "fetchFailed", loading: false }) // code, never raw axios text;
    }
  },
  refresh: async () => {
    const id = get().professionalId;
    if (!id) return;
    try {
      const response = await api.get(`/appointments/${id}`);
      if (get().professionalId === id) set({ appointments: response.data });
    } catch { /* keep what is on screen */ }
  },
  patchAppointment: (id, patch) =>
    set((state) => ({ appointments: state.appointments.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),
  setAppointment: (appointment) =>
    set((state) => ({
      appointments: [...state.appointments, appointment],
    })),
  clearAppointment: () => set({ appointments: [] }),
}));
