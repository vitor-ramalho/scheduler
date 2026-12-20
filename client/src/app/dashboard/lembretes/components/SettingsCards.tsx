"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Switch } from "@/components/ui/switch";
import type { ReminderSettings } from "@/services/reminderService";
import { cn } from "@/lib/utils";
import Card from "./Card";

export const LEAD_OPTIONS = [1, 2, 12, 24, 48] as const;
const MIN_LEADS = 1;
const MAX_LEADS = 3;

interface Props {
  settings: ReminderSettings;
  /** Optimistic save of one setting (the page reverts + toasts on error). */
  save: (patch: Partial<ReminderSettings>) => void;
  canEdit: boolean;
  connected: boolean;
  templatePending: boolean;
  availableServices: number;
  professionalsWithHours: number;
}

export function RemindersCard({ settings, save, canEdit, connected, templatePending }: Props) {
  const t = useTranslations("Lembretes.settings");
  const [hint, setHint] = useState<"max" | "min" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const flash = (h: "max" | "min") => {
    setHint(h);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHint(null), 3000);
  };
  const toggleLead = (h: number) => {
    const on = settings.leadHours.includes(h);
    if (on && settings.leadHours.length <= MIN_LEADS) return flash("min");
    if (!on && settings.leadHours.length >= MAX_LEADS) return flash("max");
    setHint(null);
    save({ leadHours: (on ? settings.leadHours.filter((x) => x !== h) : [...settings.leadHours, h]).sort((a, b) => a - b) });
  };

  const waDisabled = !canEdit || !connected;
  return (
    <Card id="settings" title={t("title")}>
      <Switch checked={settings.email} disabled={!canEdit} onCheckedChange={(v) => save({ email: v })} label={t("email")} />
      <Switch
        checked={settings.whatsapp}
        disabled={waDisabled}
        onCheckedChange={(v) => save({ whatsapp: v })}
        label={t("whatsapp")}
        hint={!connected ? t("connectHint") : settings.whatsapp && templatePending ? <span className="font-semibold text-status-faltou">{t("awaiting")}</span> : t("whatsappHint")}
      />
      <div role="group" aria-labelledby="lead-label" className="mt-3">
        <span id="lead-label" className="text-sm font-semibold">{t("lead")} <span className="font-normal text-muted">{t("leadMax")}</span></span>
        <div className="mt-2 flex flex-wrap gap-2">
          {LEAD_OPTIONS.map((h) => {
            const on = settings.leadHours.includes(h);
            return (
              <button
                key={h}
                type="button"
                aria-pressed={on}
                disabled={!canEdit}
                onClick={() => toggleLead(h)}
                className={cn(
                  "min-h-11 rounded-full border px-4 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-55 md:min-h-8 md:px-3.5",
                  on ? "border-primary bg-primary text-white" : "border-input-border bg-white text-foreground hover:bg-primary-tint",
                )}
              >
                {t("hours", { hours: h })}
              </button>
            );
          })}
        </div>
        <p role="status" className="mt-1.5 min-h-5 text-[13px] text-status-faltou">{hint ? t(hint === "max" ? "max" : "min") : ""}</p>
      </div>
      {!canEdit && <p className="mt-1 text-[13px] text-muted">{t("staffOnly")}</p>}
    </Card>
  );
}

export function BookingCard({ settings, save, canEdit, connected, availableServices, professionalsWithHours }: Props) {
  const t = useTranslations("Lembretes.booking");
  return (
    <Card id="booking" title={t("title")}>
      <Switch
        checked={settings.whatsappBooking}
        disabled={!canEdit || !connected}
        onCheckedChange={(v) => save({ whatsappBooking: v })}
        label={t("label")}
        hint={!connected ? t("connectHint") : undefined}
      />
      {settings.whatsappBooking && availableServices > 0 && (
        <p className="mt-1 text-[13px] text-muted">
          {t("counts", { services: availableServices, professionals: professionalsWithHours })}{" "}
          <Link href="/dashboard/services" className="font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">{t("viewServices")}</Link>
        </p>
      )}
      {settings.whatsappBooking && availableServices === 0 && (
        <p role="note" className="mt-2 flex items-start gap-2 rounded-lg border border-status-faltou/30 bg-status-faltou-tint px-3 py-2.5 text-[13px] leading-snug text-status-faltou">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{t("none")}{" "}<Link href="/dashboard/services" className="font-semibold underline focus-visible:outline-2 focus-visible:outline-primary">{t("goServices")}</Link></span>
        </p>
      )}
      <p className="mt-2 text-[13px] leading-snug text-muted">{t("help")}</p>
    </Card>
  );
}
