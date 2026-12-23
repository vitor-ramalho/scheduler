"use client";

import Link from "next/link";
import { History, Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchClosings, type Closing } from "@/services/commissionService";
import { useLoad } from "@/hooks/useLoad";
import { cn } from "@/lib/utils";
import { fmtMoney, fmtYmd } from "../lib";
import { num, td, th } from "./ui";

export function HistoryTab() {
  const t = useTranslations("Comissoes");
  const closings = useLoad<Closing[]>(fetchClosings, []);
  if (closings.status === "loading") return <div aria-busy="true"><Skeleton className="h-32 w-full rounded-xl" /></div>;
  if (closings.status === "error") return <ErrorState title={t("loadError")} retryLabel={t("retry")} onRetry={() => closings.load()} />;
  if (!closings.data.length) return <EmptyState icon={<History />} title={t("history.emptyTitle")} description={t("history.emptyBody")} />;
  return (
    <div className="relative overflow-x-auto rounded-xl border border-border bg-white">
      <Table className="min-w-[760px]">
        <TableHeader>
          <TableRow className="hover:bg-[#F9FBFB]">
            <TableHead className={th}>{t("history.paidAt")}</TableHead>
            <TableHead className={th}>{t("history.professional")}</TableHead>
            <TableHead className={th}>{t("history.period")}</TableHead>
            <TableHead className={cn(th, "text-right")}>{t("history.total")}</TableHead>
            <TableHead className={th}>{t("history.method")}</TableHead>
            <TableHead className={th}>{t("history.paidBy")}</TableHead>
            <TableHead className={th}><span className="sr-only">{t("history.print")}</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {closings.data.map((c) => (
            <TableRow key={c.id}>
              <TableCell className={td}>{fmtYmd(c.paidAt)}</TableCell>
              <TableCell className={cn(td, "font-semibold text-foreground")}>{c.professionalName}</TableCell>
              <TableCell className={td}>{t("period.range", { from: fmtYmd(c.periodFrom), to: fmtYmd(c.periodTo) })}</TableCell>
              <TableCell className={cn(td, num, "font-semibold")}>{fmtMoney(c.totalCents)}</TableCell>
              <TableCell className={td}>{t(`pay.methods.${c.paymentMethod}`)}</TableCell>
              <TableCell className={td}>{c.paidByName ?? "—"}</TableCell>
              <TableCell className={cn(td, "text-right")}>
                <Button variant="ghost" size="icon" asChild>
                  <Link href={`/dashboard/comissoes/imprimir?closing=${c.id}`} target="_blank" aria-label={t("history.printOf", { name: c.professionalName })}>
                    <Printer className="size-4" aria-hidden />
                  </Link>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
