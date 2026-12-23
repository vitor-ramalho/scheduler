"use client";

import { Fragment, useCallback, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Download, Printer, Wallet } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchStatement, type ProfessionalStatement, type Statement } from "@/services/commissionService";
import { useLoad } from "@/hooks/useLoad";
import { fmtDayMonthTime } from "@/utils/dateUtils";
import { cn } from "@/lib/utils";
import { buildCsv, downloadFile, fmtMoney, type Period } from "../lib";
import { AdjustDialog } from "./AdjustDialog";
import { EntriesTable } from "./EntriesTable";
import { PayDialog } from "./PayDialog";
import { PeriodPicker } from "./PeriodPicker";
import { card, num, td, th } from "./ui";

const ROW_TONE: Record<string, PillTone> = { aberto: "info", pago: "ok", parcial: "warn" };
const rowStatus = (p: ProfessionalStatement) => {
  const paid = p.entries.some((e) => e.status === "pago");
  return p.openCount === 0 ? (paid ? "pago" : null) : paid ? "parcial" : "aberto";
};

export function useCommissionCsv() {
  const t = useTranslations("Comissoes");
  const locale = useLocale();
  return (rows: Pick<ProfessionalStatement, "professionalName" | "entries">[], from: string, to: string) =>
    downloadFile(
      t("csv.file", { from, to }),
      buildCsv(rows, {
        header: t.raw("csv.header") as string[],
        total: t("csv.total"),
        kind: (k) => t(`entry.kinds.${k}`),
        status: (s) => t(`entry.statuses.${s}`),
        date: (iso) => fmtDayMonthTime(iso, locale),
      }),
    );
}

export function StatementTab({ period, onPeriod, onConfigure }: { period: Period; onPeriod: (p: Period) => void; onConfigure: () => void }) {
  const t = useTranslations("Comissoes");
  const fetcher = useCallback(() => fetchStatement(period.from, period.to), [period.from, period.to]);
  const st = useLoad<Statement | null>(fetcher, null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [adjusting, setAdjusting] = useState<{ id: string; name: string } | null>(null);
  const [paying, setPaying] = useState<ProfessionalStatement | null>(null);
  const exportCsv = useCommissionCsv();
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const rows = st.data?.professionals ?? [];
  const sumOf = (k: "appointments" | "baseCents" | "commissionCents" | "adjustmentsCents" | "openCents") => rows.reduce((a, p) => a + p[k], 0);
  const noEntries = rows.every((p) => p.entries.length === 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PeriodPicker value={period} onChange={onPeriod} />
        {st.status === "ok" && rows.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={noEntries} onClick={() => exportCsv(rows, period.from, period.to)}>
              <Download className="mr-2 size-4" aria-hidden />{t("statement.export")}
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/dashboard/comissoes/imprimir?from=${period.from}&to=${period.to}`} target="_blank">
                <Printer className="mr-2 size-4" aria-hidden />{t("statement.print")}
              </Link>
            </Button>
          </div>
        )}
      </div>

      {st.status === "loading" && <div aria-busy="true"><Skeleton className="h-48 w-full rounded-xl" /></div>}
      {st.status === "error" && <ErrorState title={t("loadError")} retryLabel={t("retry")} onRetry={() => st.load()} />}
      {st.status === "ok" && rows.length === 0 && (
        <EmptyState icon={<Wallet />} title={t("statement.emptyTitle")} description={t("statement.emptyBody")}
          action={<Button onClick={onConfigure}>{t("statement.configure")}</Button>} />
      )}
      {st.status === "ok" && rows.length > 0 && (
        <>
          {noEntries && <p className={cn(card, "text-sm text-muted")}>{t("statement.noEntries")}</p>}
          <div className="relative overflow-x-auto rounded-xl border border-border bg-white">
            <Table className="min-w-[900px]">
              <TableHeader>
                <TableRow className="hover:bg-[#F9FBFB]">
                  <TableHead className={th}>{t("statement.professional")}</TableHead>
                  <TableHead className={cn(th, "text-right")}>{t("statement.appointments")}</TableHead>
                  <TableHead className={cn(th, "text-right")}>{t("statement.base")}</TableHead>
                  <TableHead className={cn(th, "text-right")}>{t("statement.commission")}</TableHead>
                  <TableHead className={cn(th, "text-right")}>{t("statement.adjustments")}</TableHead>
                  <TableHead className={cn(th, "text-right")}>{t("statement.toPay")}</TableHead>
                  <TableHead className={th}>{t("statement.status")}</TableHead>
                  <TableHead className={th}><span className="sr-only">{t("statement.actions")}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => {
                  const expanded = open.has(p.professionalId);
                  const status = rowStatus(p);
                  const late = p.entries.filter((e) => e.late).length;
                  return (
                    <Fragment key={p.professionalId}>
                      <TableRow data-professional={p.professionalName}>
                        <TableCell className={td}>
                          <button type="button" onClick={() => toggle(p.professionalId)} aria-expanded={expanded}
                            aria-label={t(expanded ? "statement.collapse" : "statement.expand", { name: p.professionalName })}
                            className="flex min-h-11 items-center gap-1 font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-primary">
                            {expanded ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
                            {p.professionalName}
                          </button>
                          {late > 0 && <Pill tone="warn" title={t("statement.lateHelp")}>{t("statement.lateCount", { count: late })}</Pill>}
                        </TableCell>
                        <TableCell className={cn(td, num)}>{p.appointments}</TableCell>
                        <TableCell className={cn(td, num)}>{fmtMoney(p.baseCents)}</TableCell>
                        <TableCell className={cn(td, num)}>{fmtMoney(p.commissionCents)}</TableCell>
                        <TableCell className={cn(td, num)}>{fmtMoney(p.adjustmentsCents)}</TableCell>
                        <TableCell className={cn(td, num, "font-bold text-foreground")} data-testid="to-pay">{fmtMoney(p.openCents)}</TableCell>
                        <TableCell className={td}>{status && <Pill tone={ROW_TONE[status]}>{t(`statement.rowStatus.${status}`)}</Pill>}</TableCell>
                        <TableCell className={cn(td, "whitespace-nowrap text-right")}>
                          <Button variant="outline" size="sm" className="mr-2" onClick={() => setAdjusting({ id: p.professionalId, name: p.professionalName })}>
                            {t("statement.adjust")}
                          </Button>
                          <Button size="sm" disabled={p.openCount === 0} onClick={() => setPaying(p)}>{t("statement.markPaid")}</Button>
                        </TableCell>
                      </TableRow>
                      {expanded && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={8} className="bg-ground/40 p-0">
                            {p.entries.length ? <EntriesTable entries={p.entries} caption={p.professionalName} />
                              : <p className="px-4 py-3 text-sm text-muted">{t("statement.noEntries")}</p>}
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
                <TableRow className="hover:bg-transparent font-bold">
                  <TableCell className={td}>{t("statement.totalRow")}</TableCell>
                  <TableCell className={cn(td, num)}>{sumOf("appointments")}</TableCell>
                  <TableCell className={cn(td, num)}>{fmtMoney(sumOf("baseCents"))}</TableCell>
                  <TableCell className={cn(td, num)}>{fmtMoney(sumOf("commissionCents"))}</TableCell>
                  <TableCell className={cn(td, num)}>{fmtMoney(sumOf("adjustmentsCents"))}</TableCell>
                  <TableCell className={cn(td, num)} data-testid="to-pay-total">{fmtMoney(sumOf("openCents"))}</TableCell>
                  <TableCell className={td} colSpan={2} />
                </TableRow>
              </TableBody>
            </Table>
          </div>
          {rows.some((p) => p.entries.some((e) => e.late)) && <p className="text-[13px] text-muted">{t("statement.lateHelp")}</p>}
        </>
      )}

      <AdjustDialog target={adjusting} onClose={() => setAdjusting(null)} onDone={() => { setAdjusting(null); st.load(true); }} />
      <PayDialog target={paying} period={period} onClose={() => setPaying(null)} onDone={() => { setPaying(null); st.load(true); }} />
    </div>
  );
}
