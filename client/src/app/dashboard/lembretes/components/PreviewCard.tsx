"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import type { ReminderPreview } from "@/services/reminderService";
import { cn } from "@/lib/utils";
import Card from "./Card";

type Tab = "whatsapp" | "email";

export default function PreviewCard({ preview, status, onRetry }: { preview: ReminderPreview | null; status: "loading" | "error" | "ok"; onRetry: () => void }) {
  const t = useTranslations("Lembretes.preview");
  const [tab, setTab] = useState<Tab>("whatsapp");
  const format = useFormatter();
  const a = preview?.appointment;
  const subtitle = !preview
    ? null
    : a?.clientName
      ? t("nextWith", {
          name: a.clientName,
          when: format.dateTime(new Date(a.startDate), { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
        })
      : preview.sample ? t("example") : t("next");
  return (
    <Card id="preview" title={t("title")} aside={subtitle && <span className="text-[13px] text-muted">{subtitle}</span>}>
      {status === "loading" && <div aria-busy="true" className="space-y-2"><Skeleton className="h-8 w-40" /><Skeleton className="h-24 w-full" /></div>}
      {status === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-muted">
          {t("loadError")}<Button variant="outline" size="sm" onClick={onRetry}>{t("retry")}</Button>
        </div>
      )}
      {preview && (
        <>
          <div role="tablist" aria-label={t("tabs")} className="mb-2.5 inline-flex rounded-lg bg-skeleton p-0.5">
            {(["whatsapp", "email"] as const).map((k) => (
              <button
                key={k}
                role="tab"
                type="button"
                id={`preview-tab-${k}`}
                aria-selected={tab === k}
                aria-controls="preview-panel"
                onClick={() => setTab(k)}
                className={cn("min-h-11 rounded-md px-3.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-primary md:min-h-8", tab === k ? "bg-white text-foreground shadow-sm" : "text-muted")}
              >
                {t(`tab.${k}`)}
              </button>
            ))}
          </div>
          <div id="preview-panel" role="tabpanel" aria-labelledby={`preview-tab-${tab}`}>
            {tab === "whatsapp" ? (
              <div className="flex flex-col gap-1.5 rounded-xl bg-ground p-3">
                <div className="max-w-[88%] rounded-lg border border-border bg-white px-2.5 py-2 text-[13px] leading-snug">
                  {preview.whatsapp.body}
                  <small className="mt-1 block text-muted">{preview.whatsapp.footer}</small>
                </div>
                {preview.whatsapp.buttons.map((b) => (
                  <div key={b} className="max-w-[88%] rounded-lg border border-border bg-white py-1.5 text-center text-[13px] font-semibold text-primary">{b}</div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl bg-ground p-3 text-[13px] leading-snug">
                <p className="font-semibold">{preview.email.subject}</p>
                <p className="mt-1.5 whitespace-pre-line">{preview.email.text}</p>
              </div>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
