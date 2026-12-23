"use client";

import { Fragment, useCallback, useState } from "react";
import Link from "next/link";
import { BarChart3, ChevronDown, ChevronRight, Download, Printer } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Pill } from "@/components/ui/pill";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchPerformance, type PerformanceReport, type PerformanceTotals } from "@/services/commissionService";
import { useLoad } from "@/hooks/useLoad";
import { fmtDayMonthTime } from "@/utils/dateUtils";
import { cn } from "@/lib/utils";
import { buildPerformanceCsv, downloadFile, fmtMoney, type Period } from "../lib";
import { PerformanceAppointments } from "./PerformanceTable";
import { PeriodPicker } from "./PeriodPicker";
import { num, td, th } from "./ui";

function Cells({ v, testId }: { v: PerformanceTotals; testId?: string }) {
  const t = useTranslations("Comissoes.performance");
  return (
    <>
      <TableCell className={cn(td, num)}>{v.realizados}</TableCell>
      <TableCell className={cn(td, num)}>{v.faltas}</TableCell>
      <TableCell className={cn(td, num)}>{v.cancelados}</TableCell>
      <TableCell className={cn(td, num, "font-semibold text-foreground")} data-testid={testId}>
        {fmtMoney(v.revenueCents)}
        {v.unpriced > 0 && <Pill tone="warn" className="ml-2" title={t("noPriceHelp")}>{t("unpricedCount", { count: v.unpriced })}</Pill>}
      </TableCell>
      <TableCell className={cn(td, num)}>{v.averageTicketCents === null ? "—" : fmtMoney(v.averageTicketCents)}</TableCell>
    </>
  );
}

export function usePerformanceCsv() {
  const t = useTranslations("Comissoes.performance");
  const locale = useLocale();
  return (r: PerformanceReport) =>
    downloadFile(
      t("csv.file", { from: r.from, to: r.to }),
      buildPerformanceCsv(
        r.professionals.map((p) => ({ professionalName: p.professionalName, appointments: p.appointments, totals: p })),
        r.total,
        {
          header: t.raw("csv.header") as string[],
          total: t("csv.total"),
          status: (s) => t(`statuses.${s}`),
          date: (iso) => fmtDayMonthTime(iso, locale),
          counts: (v) => t("csv.counts", { realizados: v.realizados, faltas: v.faltas, cancelados: v.cancelados }),
        },
      ),
    );
}

export function PerformanceTab({ period, onPeriod }: { period: Period; onPeriod: (p: Period) => void }) {
  const t = useTranslations("Comissoes");
  const fetcher = useCallback(() => fetchPerformance(period.from, period.to), [period.from, period.to]);
  const rep = useLoad<PerformanceReport | null>(fetcher, null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const exportCsv = usePerformanceCsv();
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const rows = rep.data?.professionals ?? [];
  const empty = rows.every((p) => p.appointments.length === 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PeriodPicker value={period} onChange={onPeriod} />
        {rep.status === "ok" && rep.data && rows.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={empty} onClick={() => rep.data && exportCsv(rep.data)}>
              <Download className="mr-2 size-4" aria-hidden />{t("statement.export")}
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/dashboard/comissoes/imprimir?report=atendimentos&from=${period.from}&to=${period.to}`} target="_blank">
                <Printer className="mr-2 size-4" aria-hidden />{t("statement.print")}
              </Link>
            </Button>
          </div>
        )}
      </div>
      <p className="text-[13px] text-muted">{t("performance.help")}</p>

      {rep.status === "loading" && <div aria-busy="true"><Skeleton className="h-48 w-full rounded-xl" /></div>}
      {rep.status === "error" && <ErrorState title={t("performance.loadError")} retryLabel={t("retry")} onRetry={() => rep.load()} />}
      {rep.status === "ok" && rows.length === 0 && (
        <EmptyState icon={<BarChart3 />} title={t("performance.emptyTitle")} description={t("performance.emptyBody")} />
      )}
      {rep.status === "ok" && rep.data && rows.length > 0 && (
        <>
          {empty && <p className="rounded-xl border border-border bg-white p-4 text-sm text-muted">{t("performance.noAppointments")}</p>}
          <div className="relative overflow-x-auto rounded-xl border border-border bg-white">
            <Table className="min-w-[760px]">
              <TableHeader>
                <TableRow className="hover:bg-[#F9FBFB]">
                  <TableHead className={th}>{t("statement.professional")}</TableHead>
                  <TableHead className={cn(th, "text-right")}>{t("performance.realizados")}</TableHead>
                  <TableHead className={cn(th, "text-right")}>{t("performance.faltas")}</TableHead>
                  <TableHead className={cn(th, "text-right")}>{t("performance.cancelados")}</TableHead>
                  <TableHead className={cn(th, "text-right")}>{t("performance.revenue")}</TableHead>
                  <TableHead className={cn(th, "text-right")}>{t("performance.averageTicket")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => {
                  const expanded = open.has(p.professionalId);
                  return (
                    <Fragment key={p.professionalId}>
                      <TableRow data-professional={p.professionalName}>
                        <TableCell className={td}>
                          <button type="button" onClick={() => toggle(p.professionalId)} aria-expanded={expanded}
                            aria-label={t(expanded ? "performance.collapse" : "performance.expand", { name: p.professionalName })}
                            className="flex min-h-11 items-center gap-1 font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-primary">
                            {expanded ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
                            {p.professionalName}
                          </button>
                        </TableCell>
                        <Cells v={p} />
                      </TableRow>
                      {expanded && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={6} className="bg-ground/40 p-0">
                            {p.appointments.length ? <PerformanceAppointments appointments={p.appointments} caption={p.professionalName} />
                              : <p className="px-4 py-3 text-sm text-muted">{t("performance.noAppointments")}</p>}
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
                <TableRow className="hover:bg-transparent font-bold">
                  <TableCell className={td}>{t("statement.totalRow")}</TableCell>
                  <Cells v={rep.data.total} testId="revenue-total" />
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
