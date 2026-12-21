'use client';

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

interface MonthlyStats { month: string; appointments: number }

export function MonthlyChart({ data, loading }: { data: MonthlyStats[]; loading?: boolean }) {
  const t = useTranslations("OverviewPage.monthly");
  const months = data.slice(-6);
  const max = Math.max(1, ...months.map((m) => m.appointments));
  const label = months.map((m) => `${m.month.toLowerCase()}: ${m.appointments}`).join(", ");

  return (
    <section className="rounded-xl border border-border bg-white" aria-labelledby="monthly-title">
      <div className="px-5 py-4"><h3 id="monthly-title" className="text-base font-semibold text-foreground">{t("title")}</h3></div>
      <div className="border-t border-border p-5">
        {loading ? (
          <Skeleton className="h-[200px] w-full" />
        ) : months.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">{t("none")}</p>
        ) : (
          <div role="img" aria-label={t("aria", { values: label })} className="flex h-[200px] items-end gap-3 border-b border-border">
            {months.map((m, i) => (
              <div key={`${m.month}-${i}`} className="flex h-full flex-1 flex-col justify-end gap-1.5 text-center" aria-hidden>
                <span className="text-[13px] font-semibold tabular-nums text-foreground">{m.appointments}</span>
                {m.appointments > 0 && (
                  <div
                    data-testid="monthly-bar"
                    className="rounded-t-md bg-primary"
                    style={{ height: `${(m.appointments / max) * 80}%`, minHeight: 4, ...(i === months.length - 1 ? { background: "#5EB8AE" } : {}) }}
                  />
                )}
                <span className="text-xs text-muted">{m.month.toLowerCase()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
