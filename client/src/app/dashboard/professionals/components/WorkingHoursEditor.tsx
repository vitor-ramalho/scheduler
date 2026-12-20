"use client";

import { useRef } from "react";
import { Info, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Switch } from "@/components/ui/switch";
import type { WorkingRange } from "@/services/serviceService";
import { hoursErrors, TIMES, WEEKDAY_KEYS, WEEK_ORDER } from "@/utils/workingHours";
import { cn } from "@/lib/utils";

const link = "inline-flex min-h-11 items-center rounded px-1 text-[13px] font-semibold text-primary hover:text-primary-hover hover:underline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 md:min-h-8";
const sel = "h-8 rounded border-0 bg-transparent px-1 text-[13px] focus-visible:outline-2 focus-visible:outline-primary";

/** Weekly working hours: one switch + ranges per day. Day-off ranges are kept in memory and dropped only when the form is saved. */
export default function WorkingHoursEditor({ value, onChange }: { value: WorkingRange[]; onChange: (next: WorkingRange[]) => void }) {
  const t = useTranslations("ProfessionalsPage.hours");
  const stash = useRef<Record<number, WorkingRange[]>>({});
  const errors = hoursErrors(value);
  const day = (d: number) => value.filter((h) => h.weekday === d);
  const setDay = (d: number, ranges: WorkingRange[]) => onChange([...value.filter((h) => h.weekday !== d), ...ranges]);
  const dayName = (d: number) => t(`long.${WEEKDAY_KEYS[d]}`);

  const toggle = (d: number, on: boolean) => {
    if (on) setDay(d, stash.current[d]?.length ? stash.current[d] : [{ weekday: d, start: "08:00", end: "12:00" }]);
    else { stash.current[d] = day(d); setDay(d, []); }
  };
  const add = (d: number) => {
    const last = [...day(d)].sort((a, b) => a.end.localeCompare(b.end)).pop();
    const start = last?.end ?? "08:00";
    const end = TIMES[Math.min(95, TIMES.indexOf(start) + 16)] ?? "23:45"; // +4 h
    setDay(d, [...day(d), { weekday: d, start, end }]);
  };
  const edit = (d: number, i: number, patch: Partial<WorkingRange>) => setDay(d, day(d).map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const copyMonday = () => {
    const mon = day(1);
    onChange([...value.filter((h) => ![2, 3, 4, 5].includes(h.weekday)), ...[2, 3, 4, 5].flatMap((d) => mon.map((r) => ({ ...r, weekday: d })))]);
  };

  return (
    <div className="space-y-2 border-t border-border pt-3">
      {!value.length && (
        <p className="flex items-start gap-2 rounded-lg border border-primary-tint-strong bg-primary-tint px-3 py-2.5 text-[13px] leading-snug">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />{t("none")}
        </p>
      )}
      <div>
        <h3 className="text-sm font-semibold">{t("title")}</h3>
        <p className="text-[13px] text-muted">{t("help")}</p>
      </div>
      <div role="group" aria-label={t("title")}>
        {WEEK_ORDER.map((d) => {
          const ranges = day(d);
          const on = ranges.length > 0;
          const err = errors[d];
          return (
            <div key={d} className="border-b border-border/60 py-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Switch className="w-auto min-w-[88px]" checked={on} onCheckedChange={(v) => toggle(d, v)} label={t(`short.${WEEKDAY_KEYS[d]}`)} ariaLabel={dayName(d)} />
                {!on && <span className="text-sm text-muted">{t("off")}</span>}
                {ranges.map((r, i) => (
                  <span key={i} className={cn("inline-flex items-center rounded-lg border bg-white pl-1", err ? "border-danger bg-danger-tint" : "border-input-border")}>
                    <select aria-label={t("start", { day: dayName(d) })} className={sel} value={r.start} onChange={(e) => edit(d, i, { start: e.target.value })}>
                      {TIMES.map((x) => <option key={x}>{x}</option>)}
                    </select>
                    <span aria-hidden>–</span>
                    <select aria-label={t("end", { day: dayName(d) })} className={sel} value={r.end} onChange={(e) => edit(d, i, { end: e.target.value })}>
                      {TIMES.map((x) => <option key={x}>{x}</option>)}
                    </select>
                    <button type="button" aria-label={t("remove", { day: dayName(d), range: `${r.start}–${r.end}` })} onClick={() => setDay(d, ranges.filter((_, j) => j !== i))}
                      className="inline-flex size-8 items-center justify-center rounded-r-lg text-muted hover:text-danger focus-visible:outline-2 focus-visible:outline-primary max-md:size-11">
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </span>
                ))}
                {on && <button type="button" className={link} onClick={() => add(d)} aria-label={t("addFor", { day: dayName(d) })}>{t("add")}</button>}
              </div>
              {err && <p role="alert" className="ml-1 text-[13px] text-danger">{t(`errors.${err}`, { day: dayName(d) })}</p>}
            </div>
          );
        })}
      </div>
      <button type="button" className={link} disabled={!day(1).length} onClick={copyMonday}>{t("copyMonday")}</button>
    </div>
  );
}
