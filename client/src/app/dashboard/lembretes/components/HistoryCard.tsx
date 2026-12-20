"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ReminderLogRow } from "@/services/reminderService";
import Card from "./Card";
import HistoryRows from "./HistoryRows";

const CARD_ROWS = 5;

export default function HistoryCard({ rows, status, onRetry }: { rows: ReminderLogRow[]; status: "loading" | "error" | "ok"; onRetry: () => void }) {
  const t = useTranslations("Lembretes.history");
  return (
    <Card id="history" title={t("title")} aside={<Link href="/dashboard/lembretes/historico" className="inline-flex min-h-11 items-center text-[13px] font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary md:min-h-0">{t("seeAll")}</Link>}>
      {status === "loading" && <div aria-busy="true" className="space-y-2"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /></div>}
      {status === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-muted">{t("loadError")}<Button variant="outline" size="sm" onClick={onRetry}>{t("retry")}</Button></div>
      )}
      {status === "ok" && rows.length === 0 && <p className="text-sm text-muted">{t("empty")}</p>}
      {status === "ok" && rows.length > 0 && <HistoryRows rows={rows.slice(0, CARD_ROWS)} />}
    </Card>
  );
}
