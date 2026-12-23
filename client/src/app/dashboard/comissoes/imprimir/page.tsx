"use client";

import { Suspense, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchClosing, fetchPerformance, fetchStatement, type CommissionEntry, type PerformanceReport, type Totals } from "@/services/commissionService";
import { useUserStore } from "@/store/userStore";
import { useLoad } from "@/hooks/useLoad";
import { fmtDateTime } from "@/utils/dateUtils";
import { cn } from "@/lib/utils";
import { EntriesTable } from "../components/EntriesTable";
import { PerformanceAppointments } from "../components/PerformanceTable";
import { card } from "../components/ui";
import { fmtMoney, fmtYmd } from "../lib";

interface Section extends Totals { professionalName: string; entries: CommissionEntry[] }
interface Doc { title: string; subtitle: string; info?: string; sections: Section[] }

function PrintContent() {
  const t = useTranslations("Comissoes");
  const locale = useLocale();
  const q = useSearchParams();
  const closingId = q.get("closing");
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  const fetcher = useCallback(async (): Promise<Doc> => {
    if (closingId) {
      const c = await fetchClosing(closingId);
      return {
        title: t("print.closingTitle", { name: c.professionalName }),
        subtitle: t("print.period", { from: fmtYmd(c.periodFrom), to: fmtYmd(c.periodTo) }),
        info: t("print.paidInfo", { date: fmtYmd(c.paidAt), method: t(`pay.methods.${c.paymentMethod}`), by: c.paidByName ?? "—" }),
        sections: [c],
      };
    }
    const st = await fetchStatement(from, to);
    return {
      title: t("print.title"),
      subtitle: t("print.period", { from: fmtYmd(st.from), to: fmtYmd(st.to) }),
      sections: st.professionals.filter((p) => p.entries.length > 0),
    };
  }, [closingId, from, to, t]);
  const doc = useLoad<Doc | null>(fetcher, null);
  const now = fmtDateTime(new Date().toISOString(), locale);

  if (doc.status === "error") return <ErrorState title={t("print.loadError")} retryLabel={t("retry")} onRetry={() => doc.load()} />;
  if (!doc.data) return <div aria-busy="true"><Skeleton className="h-64 w-full rounded-xl" /></div>;
  const { title, subtitle, info, sections } = doc.data;
  return (
    <article className="space-y-6 print:space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-[22px] font-bold text-foreground">{title}</h2>
          <p className="text-sm text-muted">{subtitle}</p>
          {info && <p className="text-sm text-muted">{info}</p>}
          <p className="text-[13px] text-muted">{t("print.generatedAt", { date: `${now.date} ${now.time}` })}</p>
        </div>
        <Button className="print:hidden" onClick={() => window.print()}>
          <Printer className="mr-2 size-4" aria-hidden />{t("print.print")}
        </Button>
      </header>
      {sections.length === 0 && <p className={cn(card, "text-sm text-muted")}>{t("statement.noEntries")}</p>}
      {sections.map((s) => (
        <section key={s.professionalName} className="break-inside-avoid space-y-2 rounded-xl border border-border bg-white">
          <div className="flex flex-wrap justify-between gap-2 px-4 pt-3">
            <h3 className="text-[15px] font-bold text-foreground">{s.professionalName}</h3>
            <dl className="flex flex-wrap gap-x-4 text-sm">
              <div className="flex gap-1"><dt className="text-muted">{t("statement.appointments")}:</dt><dd>{s.appointments}</dd></div>
              <div className="flex gap-1"><dt className="text-muted">{t("statement.commission")}:</dt><dd>{fmtMoney(s.commissionCents)}</dd></div>
              <div className="flex gap-1"><dt className="text-muted">{t("statement.adjustments")}:</dt><dd>{fmtMoney(s.adjustmentsCents)}</dd></div>
              <div className="flex gap-1 font-bold"><dt>{t("statement.totalRow")}:</dt><dd>{fmtMoney(s.openCents + s.paidCents)}</dd></div>
            </dl>
          </div>
          <EntriesTable entries={s.entries} caption={s.professionalName} />
        </section>
      ))}
    </article>
  );
}

// "Atendimentos por profissional" print: same layout as the closing, counts + revenue instead of commission.
function PerformancePrint({ from, to }: { from: string; to: string }) {
  const t = useTranslations("Comissoes");
  const locale = useLocale();
  const fetcher = useCallback(() => fetchPerformance(from, to), [from, to]);
  const rep = useLoad<PerformanceReport | null>(fetcher, null);
  const now = fmtDateTime(new Date().toISOString(), locale);
  if (rep.status === "error") return <ErrorState title={t("performance.loadError")} retryLabel={t("retry")} onRetry={() => rep.load()} />;
  if (!rep.data) return <div aria-busy="true"><Skeleton className="h-64 w-full rounded-xl" /></div>;
  const sections = rep.data.professionals.filter((p) => p.appointments.length > 0);
  const total = rep.data.total;
  const Facts = ({ v }: { v: typeof total }) => (
    <dl className="flex flex-wrap gap-x-4 text-sm">
      <div className="flex gap-1"><dt className="text-muted">{t("performance.realizados")}:</dt><dd>{v.realizados}</dd></div>
      <div className="flex gap-1"><dt className="text-muted">{t("performance.faltas")}:</dt><dd>{v.faltas}</dd></div>
      <div className="flex gap-1"><dt className="text-muted">{t("performance.cancelados")}:</dt><dd>{v.cancelados}</dd></div>
      <div className="flex gap-1"><dt className="text-muted">{t("performance.averageTicket")}:</dt><dd>{v.averageTicketCents === null ? "—" : fmtMoney(v.averageTicketCents)}</dd></div>
      <div className="flex gap-1 font-bold"><dt>{t("performance.revenue")}:</dt><dd>{fmtMoney(v.revenueCents)}</dd></div>
    </dl>
  );
  return (
    <article className="space-y-6 print:space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-[22px] font-bold text-foreground">{t("performance.printTitle")}</h2>
          <p className="text-sm text-muted">{t("print.period", { from: fmtYmd(rep.data.from), to: fmtYmd(rep.data.to) })}</p>
          <p className="text-[13px] text-muted">{t("print.generatedAt", { date: `${now.date} ${now.time}` })}</p>
        </div>
        <Button className="print:hidden" onClick={() => window.print()}>
          <Printer className="mr-2 size-4" aria-hidden />{t("print.print")}
        </Button>
      </header>
      {sections.length === 0 && <p className={cn(card, "text-sm text-muted")}>{t("performance.noAppointments")}</p>}
      {sections.map((s) => (
        <section key={s.professionalId} className="break-inside-avoid space-y-2 rounded-xl border border-border bg-white">
          <div className="flex flex-wrap justify-between gap-2 px-4 pt-3">
            <h3 className="text-[15px] font-bold text-foreground">{s.professionalName}</h3>
            <Facts v={s} />
          </div>
          <PerformanceAppointments appointments={s.appointments} caption={s.professionalName} />
        </section>
      ))}
      {sections.length > 0 && (
        <section className={cn(card, "flex flex-wrap justify-between gap-2")}>
          <h3 className="text-[15px] font-bold text-foreground">{t("statement.totalRow")}</h3>
          <Facts v={total} />
        </section>
      )}
    </article>
  );
}

function PrintRouter() {
  const q = useSearchParams();
  return q.get("report") === "atendimentos"
    ? <PerformancePrint from={q.get("from") ?? ""} to={q.get("to") ?? ""} />
    : <PrintContent />;
}

export default function ComissoesImprimirPage() {
  const t = useTranslations("Comissoes");
  const isAdmin = useUserStore((s) => s.user?.orgRole) === "admin";
  if (!isAdmin) return <p className={cn(card, "text-sm text-muted")}>{t("adminOnly")}</p>;
  return <Suspense><PrintRouter /></Suspense>;
}
