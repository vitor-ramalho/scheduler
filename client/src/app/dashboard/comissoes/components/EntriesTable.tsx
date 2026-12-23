"use client";

import { useLocale, useTranslations } from "next-intl";
import { Pill } from "@/components/ui/pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CommissionEntry } from "@/services/commissionService";
import { fmtDayMonthTime } from "@/utils/dateUtils";
import { cn } from "@/lib/utils";
import { fmtMoney, fmtPercent } from "../lib";
import { num, td, th } from "./ui";

/** Ledger lines of one professional (statement row expansion and print page). */
export function EntriesTable({ entries, caption }: { entries: CommissionEntry[]; caption: string }) {
  const t = useTranslations("Comissoes.entry");
  const locale = useLocale();
  return (
    <div className="relative overflow-x-auto">
      <Table className="min-w-[760px]">
        <caption className="sr-only">{caption}</caption>
        <TableHeader>
          <TableRow className="hover:bg-[#F9FBFB]">
            <TableHead className={th}>{t("date")}</TableHead>
            <TableHead className={th}>{t("kind")}</TableHead>
            <TableHead className={th}>{t("service")}</TableHead>
            <TableHead className={th}>{t("client")}</TableHead>
            <TableHead className={cn(th, "text-right")}>{t("base")}</TableHead>
            <TableHead className={cn(th, "text-right")}>{t("percent")}</TableHead>
            <TableHead className={cn(th, "text-right")}>{t("amount")}</TableHead>
            <TableHead className={th}>{t("status")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((e) => (
            <TableRow key={e.id} data-kind={e.kind}>
              <TableCell className={cn(td, "whitespace-nowrap")}>{fmtDayMonthTime(e.occurredAt, locale)}</TableCell>
              <TableCell className={td}>
                <span className="font-medium text-foreground">{t(`kinds.${e.kind}`)}</span>
                {e.kind === "ajuste" && e.reason && (
                  <span className="block text-[13px] text-muted">
                    {e.reason}{e.createdByName && ` · ${t("by", { name: e.createdByName })}`}
                  </span>
                )}
              </TableCell>
              <TableCell className={td}>
                {e.serviceName ?? "—"}
                {e.noPrice && <Pill tone="warn" className="ml-2" title={t("noPriceHelp")}>{t("noPrice")}</Pill>}
              </TableCell>
              <TableCell className={td}>{e.clientName ?? "—"}</TableCell>
              <TableCell className={cn(td, num)}>{e.kind === "ajuste" ? "—" : fmtMoney(e.baseCents)}</TableCell>
              <TableCell className={cn(td, num)}>{e.kind === "ajuste" ? "—" : fmtPercent(e.percent)}</TableCell>
              <TableCell className={cn(td, num, "font-semibold", e.amountCents < 0 ? "text-danger" : "text-foreground", e.reversed && "line-through")}>
                {fmtMoney(e.amountCents)}
              </TableCell>
              <TableCell className={cn(td, "space-x-1 whitespace-nowrap")}>
                <Pill tone={e.status === "pago" ? "ok" : "info"}>{t(`statuses.${e.status}`)}</Pill>
                {e.late && <Pill tone="warn">{t("late")}</Pill>}
                {e.reversed && <Pill tone="off">{t("reversed")}</Pill>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
