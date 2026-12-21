'use client';

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

interface StatsCardsProps {
  stats: { totalClients: number; totalProfessionals: number; todayAppointments: number; totalAppointments: number; noShowsThisMonth?: number } | null;
  /** HH:MM of the next appointment today, if any. */
  nextTime?: string;
  /** An appointment today has started and not ended yet (the API only returns ones not over). */
  inProgress?: boolean;
  empty?: boolean;
}

export function StatsCards({ stats, nextTime, inProgress, empty }: StatsCardsProps) {
  const t = useTranslations("OverviewPage.kpi");
  const cards = [
    { key: "today", value: stats?.todayAppointments, hint: nextTime ? t("hint.next", { time: nextTime }) : inProgress ? t("hint.inProgress") : t("hint.none") },
    { key: "total", value: stats?.totalAppointments, hint: t("hint.total") },
    { key: "clients", value: stats?.totalClients, hint: t("hint.clients") },
    { key: "professionals", value: stats?.totalProfessionals, hint: t("hint.professionals") },
    { key: "noShows", value: stats ? (stats.noShowsThisMonth ?? 0) : undefined, hint: t("hint.noShows") },
  ];

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
      {cards.map((c) => (
        <div key={c.key} className="rounded-xl border border-border bg-white p-5">
          <p className="text-[13px] font-medium text-muted">{t(`label.${c.key}`)}</p>
          {c.value === undefined ? (
            <Skeleton className="mt-2 h-8 w-20" />
          ) : (
            <p className="mt-1 text-[30px] font-bold leading-tight text-foreground">{c.value.toLocaleString("pt-BR")}</p>
          )}
          <p className="mt-1 text-xs text-muted">{c.value === undefined ? "\u00a0" : empty ? t("hint.empty") : c.hint}</p>
        </div>
      ))}
    </div>
  );
}
