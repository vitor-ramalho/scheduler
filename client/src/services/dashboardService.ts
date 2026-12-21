import api from './apiService';
import type { AppointmentStatus } from '@/components/ui/status-badge';

interface DashboardStats {
  totalClients: number;
  totalProfessionals: number;
  todayAppointments: number;
  totalAppointments: number;
  noShowsThisMonth?: number;
}

interface UpcomingAppointment {
  id: string;
  clientName: string;
  professionalName: string;
  startDate: string;
  endDate: string;
  status: AppointmentStatus;
}

interface MonthlyStats {
  month: string;
  appointments: number;
}

class DashboardService {
  async getDashboardStats(): Promise<DashboardStats> {
    const response = await api.get('/dashboard/stats');
    return response.data;
  }

  async getUpcomingAppointments(): Promise<UpcomingAppointment[]> {
    const response = await api.get('/dashboard/upcoming-appointments');
    return response.data;
  }

  async getMonthlyStats(): Promise<MonthlyStats[]> {
    const response = await api.get('/dashboard/monthly-stats');
    return response.data;
  }
}

export const dashboardService = new DashboardService();
export type { DashboardStats, UpcomingAppointment, MonthlyStats };