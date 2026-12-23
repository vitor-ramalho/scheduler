"use client";

import React from "react";
import { useLocale, useTranslations } from "next-intl";
import AppointmentDetailPanel from "@/components/modals/AppointmentDetailPanel";
import { STATUS_META, useStatusLabel } from "@/components/ui/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { colorFor } from "@/utils/professionalColors";
import { fmtTime, isSameDay, pad2, toLocalInput } from "@/utils/dateUtils";
import { cn } from "@/lib/utils";
import { compactName } from "@/utils/search";
import type { IEvent } from "./CalendarPage";

export const START_HOUR = 8;
export const END_HOUR = 18;
const HOUR_PX = 48;
const SLOT_PX = HOUR_PX / 2;
const SLOTS = (END_HOUR - START_HOUR) * 2;
const GUTTER = 60;
const LINES = "repeating-linear-gradient(to bottom, transparent 0, transparent 47px, #EEF2F2 47px, #EEF2F2 48px)";
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const slotTime = (day: Date, slot: number) => {
  const d = new Date(day);
  d.setHours(START_HOUR, slot * 30, 0, 0);
  return d;
};

interface TimelineProps {
  days: Date[];
  events: IEvent[];
  color: ReturnType<typeof colorFor>;
  loading: boolean;
  now: Date | null;
  onBook: (start: string) => void;
  minWidth: number;
  professionalId: string;
  professionalName: string;
}

interface ColumnProps extends Omit<TimelineProps, "days" | "minWidth" | "professionalId" | "professionalName"> {
  day: Date;
  /** narrow multi-day column: short events show a compact name */
  compact: boolean;
  onOpen: (e: IEvent) => void;
}

function DayColumn({ day, compact, events, color, loading, now, onBook, onOpen }: ColumnProps) {
  const t = useTranslations("CalendarPage");
  const locale = useLocale();
  const statusLabel = useStatusLabel();
  const [slot, setSlot] = React.useState<number | null>(null);
  const today = !!now && isSameDay(day, now);
  const weekend = day.getDay() === 0 || day.getDay() === 6;
  const slotAt = (clientY: number, el: HTMLElement) =>
    Math.min(SLOTS - 1, Math.max(0, Math.floor((clientY - el.getBoundingClientRect().top) / SLOT_PX)));
  const dayLabel = day.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  const label = t("slot.book", { day: dayLabel, time: fmtTime(slotTime(day, slot ?? 0)) });

  const nowMin = now ? minutesOf(now) : 0;
  const showNow = today && nowMin >= START_HOUR * 60 && nowMin <= END_HOUR * 60;

  return (
    <div
      className="relative overflow-hidden border-l border-[#EEF2F2]"
      style={{ height: SLOTS * SLOT_PX, background: `${LINES}, ${today ? "#FAFEFD" : weekend ? "#FAFBFB" : "transparent"}` }}
    >
      {/* Empty-slot layer: pointer picks the half-hour; keyboard = focus the column, Up/Down choose the time, Enter books. */}
      <div
        role="button"
        tabIndex={0}
        aria-label={label}
        className="absolute inset-0 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        onPointerMove={(e) => setSlot(slotAt(e.clientY, e.currentTarget))}
        onPointerLeave={() => setSlot(null)}
        // Keyboard focus only: the dialog restoring focus here after a mouse booking must not leave a "+ 08:00" ghost.
        onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setSlot((s) => s ?? 0); }}
        onBlur={() => setSlot(null)}
        onClick={(e) => { onBook(toLocalInput(slotTime(day, slotAt(e.clientY, e.currentTarget)))); setSlot(null); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setSlot((s) => Math.min(SLOTS - 1, Math.max(0, (s ?? 0) + (e.key === "ArrowDown" ? 1 : -1))));
          } else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onBook(toLocalInput(slotTime(day, slot ?? 0)));
          }
        }}
      >
        {slot !== null && (
          <div
            data-testid="slot-hint"
            className="pointer-events-none absolute inset-x-1 flex items-center justify-center rounded-md border-[1.5px] border-dashed border-primary bg-primary-tint text-xs font-semibold text-primary-hover"
            style={{ top: slot * SLOT_PX, height: SLOT_PX }}
          >
            + {fmtTime(slotTime(day, slot))} {t("slot.hint")}
          </div>
        )}
      </div>

      {loading
        ? [[1, 60], [3.5, 48], [6, 72]].map(([h, px], i) => (
            <Skeleton key={i} className="absolute inset-x-1 rounded-lg" style={{ top: (h as number) * HOUR_PX + (day.getDate() % 3) * 12, height: px as number }} />
          ))
        : events.filter((e) => isSameDay(e.start, day)).map((e) => {
            const top = ((minutesOf(e.start) - START_HOUR * 60) / 60) * HOUR_PX;
            const minutes = Math.round((e.end.getTime() - e.start.getTime()) / 60_000);
            const height = Math.max((minutes / 60) * HOUR_PX, SLOT_PX);
            const { icon: Icon, edge, ink } = STATUS_META[e.status];
            const cancelled = e.status === "cancelado";
            const short = minutes < 45; // the status label does not fit: icon + name, label in title / aria-label
            const status = statusLabel(e.status);
            const wa = e.source === "whatsapp";
            const link = e.source === "link_publico";
            const badgeText = wa ? t("whatsappBadge") : link ? t("linkBadge") : "";
            const badge = badgeText && <span className="shrink-0 rounded bg-status-realizado-tint px-1.5 text-[11px] font-bold leading-4 text-status-realizado">{badgeText}</span>;
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => onOpen(e)}
                aria-label={`${fmtTime(e.start)} ${e.clientName} — ${status}${badgeText ? ` · ${badgeText}` : ""}`}
                className={cn(
                  "absolute inset-x-0.5 z-10 overflow-hidden rounded-lg px-2 text-left focus-visible:outline-2 focus-visible:outline-primary",
                  short ? "flex items-center gap-1 py-1" : "py-0.5 text-xs leading-[14px]",
                  edge,
                  cancelled && "border-2 border-dashed border-status-cancelado opacity-75",
                )}
                style={{ top: top + 1, height: height - 2, background: cancelled ? undefined : color.tint, color: cancelled ? undefined : color.ink }}
                title={`${e.clientName} · ${fmtTime(e.start)}–${fmtTime(e.end)} · ${status}`}
              >
                {/* short events: start time first, then icon + name get the remaining width */}
                {short ? (
                  <>
                    <span className="block shrink-0 text-[11px] font-medium opacity-85">{fmtTime(e.start)}</span>
                    <Icon className="size-3 shrink-0" aria-hidden />
                    <span className={cn("block min-w-0 truncate text-[11px] font-semibold", cancelled && "line-through")}>{compact ? compactName(e.clientName) : e.clientName}</span>
                    {badge}
                  </>
                ) : (
                  <>
                    <span className="flex items-center gap-1">
                      <Icon className="size-3.5 shrink-0" aria-hidden />
                      <span className={cn("min-w-0 truncate font-semibold", cancelled && "line-through")}>{e.clientName}</span>
                      {badge}
                    </span>
                    <span className="block truncate font-medium opacity-85">
                      {e.serviceName ? `${e.serviceName} · ` : `${fmtTime(e.start)}–${fmtTime(e.end)} · `}<span className={cn(cancelled && "text-status-cancelado", !cancelled && e.status !== "agendado" && ink)}>{status}</span>
                    </span>
                  </>
                )}
              </button>
            );
          })}

      {showNow && (
        <div aria-hidden className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-danger" style={{ top: ((nowMin - START_HOUR * 60) / 60) * HOUR_PX - 1 }}>
          <span className="absolute -left-1 -top-1 size-2.5 rounded-full bg-danger" />
        </div>
      )}
    </div>
  );
}

/** Time grid shared by the Day (1 column) and Week (7 columns) views. */
const Timeline = ({ days, events, color, loading, now, onBook, minWidth, professionalId, professionalName }: TimelineProps) => {
  const locale = useLocale();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const selected = events.find((e) => e.id === selectedId);
  const cols = `${GUTTER}px repeat(${days.length}, minmax(0, 1fr))`;
  const hours = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-white" aria-busy={loading}>
      <div style={{ minWidth }}>
        <div className="grid border-b border-border" style={{ gridTemplateColumns: cols }}>
          <div />
          {days.map((d) => {
            const today = !!now && isSameDay(d, now);
            return (
              <div key={d.toDateString()} className="flex flex-col items-center gap-1 border-l border-[#EEF2F2] py-2">
                <span className={`text-xs font-medium uppercase ${today ? "text-primary-hover" : "text-muted"}`}>
                  {d.toLocaleDateString(locale, { weekday: "short" }).replace(".", "")}
                </span>
                <span
                  data-testid={today ? "today-circle" : undefined}
                  className={`flex size-8 items-center justify-center rounded-full text-sm font-semibold ${today ? "bg-primary text-white" : "text-foreground"}`}
                >
                  {d.getDate()}
                </span>
              </div>
            );
          })}
        </div>
        <div className="grid" style={{ gridTemplateColumns: cols }}>
          <div className="relative" aria-hidden>
            {hours.map((h) => (
              <span key={h} className="absolute right-2 -translate-y-1/2 text-xs text-muted" style={{ top: (h - START_HOUR) * HOUR_PX }}>
                {pad2(h)}:00
              </span>
            ))}
          </div>
          {days.map((d) => (
            <DayColumn
              key={d.toDateString()}
              day={d}
              compact={days.length > 1}
              events={events}
              color={color}
              loading={loading}
              now={now}
              onBook={onBook}
              onOpen={(e) => setSelectedId(e.id)}
            />
          ))}
        </div>
      </div>
      {selected && (
        <AppointmentDetailPanel
          key={selected.id}
          event={selected}
          professionalId={professionalId}
          professionalName={professionalName}
          dot={color.dot}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
};

export default Timeline;
