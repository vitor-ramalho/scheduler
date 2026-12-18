'use client';

import { useCallback, useEffect, useState } from 'react';
import { dashboardService, DashboardStats, RecentAppointment, UpcomingAppointment, MonthlyStats } from '@/services/dashboardService';
import { StatsCards } from '@/components/dashboard/StatsCards';
import { RecentAppointments } from '@/components/dashboard/RecentAppointments';
import { UpcomingAppointments } from '@/components/dashboard/UpcomingAppointments';
import { MonthlyChart } from '@/components/dashboard/MonthlyChart';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [recentAppointments, setRecentAppointments] = useState<RecentAppointment[]>([]);
  const [upcomingAppointments, setUpcomingAppointments] = useState<UpcomingAppointment[]>([]);
  const [monthlyStats, setMonthlyStats] = useState<MonthlyStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [statsData, recentData, upcomingData, monthlyData] = await Promise.all([
        dashboardService.getDashboardStats(),
        dashboardService.getRecentAppointments(),
        dashboardService.getUpcomingAppointments(),
        dashboardService.getMonthlyStats(),
      ]);

      setStats(statsData);
      setRecentAppointments(recentData);
      setUpcomingAppointments(upcomingData);
      setMonthlyStats(monthlyData);
    } catch (err) {
      setError('Erro ao carregar dados do dashboard');
      console.error('Dashboard error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-16 w-64" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (error) {
    return <ErrorState title={error} onRetry={fetchDashboardData} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-600">Visão geral do seu negócio</p>
      </div>

      {stats && <StatsCards stats={stats} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <UpcomingAppointments appointments={upcomingAppointments} />
        <RecentAppointments appointments={recentAppointments} />
      </div>

      <MonthlyChart data={monthlyStats} />
    </div>
  );
}
