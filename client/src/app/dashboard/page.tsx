'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { dashboardService, DashboardStats, UpcomingAppointment, MonthlyStats } from '@/services/dashboardService';
import { StatsCards } from '@/components/dashboard/StatsCards';
import { UpcomingAppointments } from '@/components/dashboard/UpcomingAppointments';
import { MonthlyChart } from '@/components/dashboard/MonthlyChart';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { useUserStore } from '@/store/userStore';
import { useUiStore } from '@/store/uiStore';

export default function DashboardPage() {
  const t = useTranslations('OverviewPage');
  const user = useUserStore((s) => s.user);
  const openNewAppointment = useUiStore((s) => s.openNewAppointment);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [upcoming, setUpcoming] = useState<UpcomingAppointment[]>([]);
  const [monthly, setMonthly] = useState<MonthlyStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      setError(false);
      const [s, u, m] = await Promise.all([
        dashboardService.getDashboardStats(),
        dashboardService.getUpcomingAppointments(),
        dashboardService.getMonthlyStats(),
      ]);
      setStats(s);
      setUpcoming(u);
      setMonthly(m);
    } catch (err) {
      setError(true);
      console.error('Dashboard error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchDashboardData(); }, [fetchDashboardData]);

  const now = new Date();
  const hour = now.getHours();
  const greeting = t(hour < 12 ? 'greeting.morning' : hour < 18 ? 'greeting.afternoon' : 'greeting.evening');
  const date = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const today = upcoming.filter((a) => new Date(a.startDate).toDateString() === now.toDateString());
  const nextAppt = today.find((a) => new Date(a.startDate) > now);
  const nextTime = nextAppt && new Date(nextAppt.startDate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const inProgress = today.some((a) => new Date(a.startDate) <= now);
  const isEmpty = !loading && !error && !!stats && upcoming.length === 0 &&
    !stats.totalClients && !stats.totalProfessionals && !stats.todayAppointments && !stats.totalAppointments;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[24px] font-bold leading-tight text-foreground">
          {greeting}{user?.firstName ? `, ${user.firstName}` : ''}
        </p>
        <p className="mt-1 text-sm text-muted">{date.charAt(0).toUpperCase() + date.slice(1)}</p>
      </div>

      {error ? (
        <ErrorState title={t('error.title')} onRetry={fetchDashboardData} />
      ) : (
        <>
          <StatsCards stats={loading ? null : stats} nextTime={nextTime} inProgress={inProgress} empty={isEmpty} />
          {isEmpty ? (
            <EmptyState
              icon={<CalendarPlus aria-hidden />}
              title={t('empty.title')}
              description={t('empty.description')}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => openNewAppointment()}>{t('empty.create')}</Button>
                  <Button variant="outline" asChild><Link href="/dashboard/professionals?new=1">{t('empty.addProfessional')}</Link></Button>
                </div>
              }
            />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(340px,1fr))] items-start gap-4">
              <UpcomingAppointments appointments={today} loading={loading} />
              <MonthlyChart data={monthly} loading={loading} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
