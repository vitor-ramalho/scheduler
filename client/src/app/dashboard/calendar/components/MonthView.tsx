import { useLocale, useTranslations } from "next-intl";
import { addDays, getDaysInMonth, isSameDay, startOfWeek } from "@/utils/dateUtils";
import type { IEvent } from "./CalendarPage";

interface MonthViewProps {
  currentDate: Date;
  events: IEvent[];
  now: Date | null;
  onPickDay: (d: Date) => void;
}

const MonthView = ({ currentDate, events, now, onPickDay }: MonthViewProps) => {
  const t = useTranslations("CalendarPage");
  const locale = useLocale();
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const first = startOfWeek(new Date(year, month, 1));
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const total = Math.ceil((offset + getDaysInMonth(year, month)) / 7) * 7;
  const days = Array.from({ length: total }, (_, i) => addDays(first, i));

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-white">
      <div className="min-w-[640px]">
        <div className="grid grid-cols-7 border-b border-border">
          {days.slice(0, 7).map((d) => (
            <div key={d.getDay()} className="py-2 text-center text-xs font-medium uppercase text-muted">
              {d.toLocaleDateString(locale, { weekday: "short" }).replace(".", "")}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const inMonth = d.getMonth() === month;
            const today = !!now && isSameDay(d, now);
            const count = events.filter((e) => isSameDay(e.start, d)).length;
            const long = d.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
            return (
              <button
                key={d.toISOString()}
                type="button"
                onClick={() => onPickDay(d)}
                aria-label={count ? `${long}, ${t("count", { count })}` : long}
                className={`flex min-h-24 flex-col items-start gap-1.5 border-b border-l border-[#EEF2F2] p-2 text-left hover:bg-primary-tint focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${inMonth ? "bg-white" : "bg-[#F6F8F8]"}`}
              >
                <span className={`flex size-[26px] items-center justify-center rounded-full text-[13px] font-semibold ${today ? "bg-primary text-white" : inMonth ? "text-foreground" : "text-muted"}`}>
                  {d.getDate()}
                </span>
                {count > 0 && (
                  <span className="rounded-full bg-primary-tint-strong px-2 py-0.5 text-xs font-semibold text-primary-hover">
                    {t("count", { count })}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default MonthView;
