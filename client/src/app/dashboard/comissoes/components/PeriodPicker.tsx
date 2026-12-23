"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { fmtYmd, periodOf, shiftPeriod, todayYmd, type Period, type PeriodKind } from "../lib";

const KINDS: PeriodKind[] = ["week", "fortnight", "month", "custom"];

export function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const t = useTranslations("Comissoes.period");
  // Switching kind keeps today in view when the current period contains it (month → this week, not the 1st's).
  const pick = (kind: PeriodKind) => {
    const today = todayYmd();
    const anchor = value.from <= today && today <= value.to ? today : value.from;
    onChange(kind === "custom" ? { ...value, kind } : periodOf(kind, anchor));
  };
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div role="group" aria-label={t("label")} className="inline-flex rounded-lg bg-skeleton p-0.5">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={value.kind === k}
            onClick={() => pick(k)}
            className={cn("min-h-11 rounded-md px-3.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-primary md:min-h-9",
              value.kind === k ? "bg-white text-foreground shadow-sm" : "text-muted")}
          >
            {t(k)}
          </button>
        ))}
      </div>
      {value.kind === "custom" ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="period-from">{t("from")}</Label>
            <Input id="period-from" type="date" value={value.from} max={value.to}
              onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="period-to">{t("to")}</Label>
            <Input id="period-to" type="date" value={value.to} min={value.from}
              onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} />
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label={t("prev")} onClick={() => onChange(shiftPeriod(value, -1))}>
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <span className="min-w-[190px] text-center text-sm font-semibold text-foreground" aria-live="polite">
            {t("range", { from: fmtYmd(value.from), to: fmtYmd(value.to) })}
          </span>
          <Button variant="outline" size="icon" aria-label={t("next")} onClick={() => onChange(shiftPeriod(value, 1))}>
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}
