"use client";

import { useLocale, useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { Skeleton } from "@/components/ui/skeleton";
import type { HandoffConversation } from "@/services/reminderService";
import { addDays, fmtTime, fmtWaId, isSameDay } from "@/utils/dateUtils";
import Card from "./Card";

export default function HandoffCard({ rows, status, releasing, onRelease, onRetry }: {
  rows: HandoffConversation[];
  status: "loading" | "error" | "ok";
  releasing: string | null;
  onRelease: (waId: string) => void;
  onRetry: () => void;
}) {
  const t = useTranslations("Lembretes.handoff");
  const locale = useLocale();

  const back = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    const now = new Date();
    const time = fmtTime(d);
    if (isSameDay(d, now)) return t("backToday", { time });
    if (isSameDay(d, addDays(now, 1))) return t("backTomorrow", { time });
    return t("backDate", { time, date: d.toLocaleDateString(locale, { day: "2-digit", month: "2-digit" }) });
  };

  return (
    <Card id="handoff" title={t("title")} aside={status === "ok" && rows.length > 0 && <Pill tone="warn" aria-label={t("count", { count: rows.length })}>{rows.length}</Pill>}>
      {status === "loading" && <div aria-busy="true"><Skeleton className="h-10 w-full" /></div>}
      {status === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-muted">{t("loadError")}<Button variant="outline" size="sm" onClick={onRetry}>{t("retry")}</Button></div>
      )}
      {status === "ok" && rows.length === 0 && <p className="text-sm text-muted">{t("empty")}</p>}
      {status === "ok" && rows.map((r) => (
        <div key={r.waId} className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 py-2 text-[13px]">
          <span className="min-w-[14rem] flex-1">
            <b>{r.clientName ?? t("unknown")}</b> · {fmtWaId(r.waId)}
            <small className="block text-muted">{t("asked", { time: fmtTime(new Date(r.updatedAt)) })} · {t("back", { when: back(r.handoffUntil) })}</small>
          </span>
          <Button variant="outline" className="max-md:min-h-11" disabled={releasing === r.waId} onClick={() => onRelease(r.waId)}>
            {releasing === r.waId && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
            {t("release")}
          </Button>
        </div>
      ))}
    </Card>
  );
}
