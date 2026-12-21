'use client';

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import type { UpcomingAppointment as Upcoming } from "@/services/dashboardService";

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function UpcomingAppointments({ appointments, loading }: { appointments: Upcoming[]; loading?: boolean }) {
  const t = useTranslations("OverviewPage.upcoming");
  const now = new Date();
  const nextIndex = appointments.findIndex((a) => new Date(a.startDate) > now);
  return (
    <section className="rounded-xl border border-border bg-white" aria-labelledby="upcoming-title">
      <div className="flex items-center justify-between px-5 py-4">
        <h3 id="upcoming-title" className="text-base font-semibold text-foreground">{t("title")}</h3>
        <Link href="/dashboard/calendar" className="text-[13px] font-medium text-primary-hover hover:underline">{t("seeAgenda")}</Link>
      </div>
      <ul className="border-t border-border" aria-busy={loading}>
        {loading && [0, 1, 2].map((n) => (
          <li key={n} className="flex items-center gap-3 px-5 py-3" aria-hidden>
            <Skeleton className="h-9 w-[52px]" />
            <div className="space-y-2"><Skeleton className="h-4 w-32" /><Skeleton className="h-3 w-24" /></div>
          </li>
        ))}
        {!loading && appointments.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">{t("none")}</li>}
        {!loading && appointments.map((a, i) => {
          const started = new Date(a.startDate) <= now;
          const isNext = i === nextIndex;
          const minutes = Math.round((new Date(a.endDate).getTime() - new Date(a.startDate).getTime()) / 60000);
          return (
            <li key={a.id} className="flex items-center gap-3 px-5 py-3">
              <span className={`flex h-9 w-[52px] shrink-0 items-center justify-center rounded-lg text-sm font-semibold tabular-nums ${started || isNext ? "bg-primary text-white" : "bg-primary-tint text-primary-hover"}`}>
                {hhmm(a.startDate)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-foreground">{a.clientName}</span>
                <span className="block truncate text-[13px] text-muted">{t("meta", { professional: a.professionalName, minutes })}</span>
              </span>
              <StatusBadge status={a.status ?? "agendado"} className="shrink-0" />
              {(started || isNext) && <span className="rounded-full bg-primary-tint px-2.5 py-0.5 text-xs font-semibold text-primary-hover">{t(started ? "inProgress" : "next")}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
