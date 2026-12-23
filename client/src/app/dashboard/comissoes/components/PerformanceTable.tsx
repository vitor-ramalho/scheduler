"use client";

import { useLocale, useTranslations } from "next-intl";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PerformanceAppointment } from "@/services/commissionService";
import { fmtDayMonthTime } from "@/utils/dateUtils";
import { cn } from "@/lib/utils";
import { fmtMoney } from "../lib";
import { num, td, th } from "./ui";

const TONE: Record<PerformanceAppointment["status"], PillTone> = { realizado: "ok", faltou: "warn", cancelado: "off" };

/** Appointments of one professional (report row expansion and print page). */
export function PerformanceAppointments({ appointments, caption }: { appointments: PerformanceAppointment[]; caption: string }) {
  const t = useTranslations("Comissoes.performance");
  const locale = useLocale();
  return (
    <div className="relative overflow-x-auto">
      <Table className="min-w-[640px]">
        <caption className="sr-only">{caption}</caption>
        <TableHeader>
          <TableRow className="hover:bg-[#F9FBFB]">
            <TableHead className={th}>{t("date")}</TableHead>
            <TableHead className={th}>{t("service")}</TableHead>
            <TableHead className={th}>{t("client")}</TableHead>
            <TableHead className={th}>{t("status")}</TableHead>
            <TableHead className={cn(th, "text-right")}>{t("price")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {appointments.map((a) => (
            <TableRow key={a.appointmentId} data-status={a.status}>
              <TableCell className={cn(td, "whitespace-nowrap")}>{fmtDayMonthTime(a.startDate, locale)}</TableCell>
              <TableCell className={td}>{a.serviceName ?? "—"}</TableCell>
              <TableCell className={td}>{a.clientName ?? "—"}</TableCell>
              <TableCell className={td}><Pill tone={TONE[a.status]}>{t(`statuses.${a.status}`)}</Pill></TableCell>
              <TableCell className={cn(td, num)}>
                {a.status !== "realizado" ? "—" : a.priceCents === null
                  ? <Pill tone="warn" title={t("noPriceHelp")}>{t("noPrice")}</Pill>
                  : fmtMoney(a.priceCents)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
