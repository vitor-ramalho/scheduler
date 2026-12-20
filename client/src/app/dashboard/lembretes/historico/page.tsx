'use client'

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchReminderHistory, type ReminderHistoryPage } from "@/services/reminderService";
import HistoryRows from "../components/HistoryRows";

type Channel = "all" | "whatsapp" | "email";

/** Full reminder history ("Ver tudo"): paginated and filtered by channel on the API. */
export default function ReminderHistoryPage() {
  const t = useTranslations("Lembretes.full");
  const [page, setPage] = useState(1);
  const [channel, setChannel] = useState<Channel>("all");
  const [data, setData] = useState<ReminderHistoryPage>({ items: [], total: 0, pageSize: 20 });
  const [status, setStatus] = useState<"loading" | "error" | "ok">("loading");

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      setData(await fetchReminderHistory({ page, channel: channel === "all" ? undefined : channel }));
      setStatus("ok");
    } catch (err) {
      console.error("Error fetching reminder history:", err);
      setStatus("error");
    }
  }, [page, channel]);
  useEffect(() => { load(); }, [load]);

  const rows = data.items;
  const hasNext = page * data.pageSize < data.total;
  const from = (page - 1) * data.pageSize + 1;

  return (
    <div className="space-y-6">
      <Link href="/dashboard/lembretes" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary md:min-h-0">
        <ArrowLeft className="size-4" aria-hidden />{t("back")}
      </Link>
      <PageHeader
        title={t("title")}
        actions={
          <label className="flex items-center gap-2 text-sm">
            {t("channel")}
            <select value={channel} onChange={(e) => { setChannel(e.target.value as Channel); setPage(1); }} className="h-10 rounded-lg border border-input-border bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <option value="all">{t("all")}</option>
              <option value="whatsapp">{t("whatsapp")}</option>
              <option value="email">{t("email")}</option>
            </select>
          </label>
        }
      />

      {status === "error" && <ErrorState title={t("loadError")} onRetry={load} />}
      {status === "loading" && <div aria-busy="true" className="space-y-2 rounded-xl border border-border bg-white p-4"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /></div>}
      {status === "ok" && data.total === 0 && channel === "all" && <EmptyState title={t("emptyTitle")} description={t("empty")} />}

      {status === "ok" && (data.total > 0 || channel !== "all") && (
        <div className="rounded-xl border border-border bg-white px-3">
          {rows.length > 0 ? <HistoryRows rows={rows} /> : <p className="px-1 py-8 text-center text-sm text-muted">{t("noneInPage")}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-1 py-3 text-[13px] text-muted">
            <span>{rows.length ? t("showing", { from, to: from + rows.length - 1, total: data.total }) : t("pageEmpty")}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="max-md:min-h-11" disabled={page === 1} onClick={() => setPage(page - 1)}>{t("prev")}</Button>
              <Button variant="outline" size="sm" className="max-md:min-h-11" disabled={!hasNext} onClick={() => setPage(page + 1)}>{t("next")}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
