"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useUiStore } from "@/store/uiStore";
import { useAppointmentStore } from "@/store/appointmentStore";
import { useProfessionalStore } from "@/store/professionalStore";
import { colorFor } from "@/utils/professionalColors";
import { addDays, startOfWeek } from "@/utils/dateUtils";
import type { AppointmentStatus } from "@/components/ui/status-badge";
import type { AppointmentDepositInfo, AppointmentSource } from "@/services/appointmentService";
import { cn } from "@/lib/utils";
import MonthView from "./MonthView";
import PendingDeposits from "@/components/booking/PendingDeposits";
import Timeline from "./Timeline";
import WeekView from "./WeekView";

export interface IEvent {
  id: string;
  start: Date;
  end: Date;
  clientName: string;
  clientId?: string;
  clientPhone?: string;
  clientIdentifier?: string;
  status: AppointmentStatus;
  notes: string;
  serviceName?: string;
  serviceMinutes?: number;
  source?: AppointmentSource;
  createdAt?: string;
  deposit?: AppointmentDepositInfo | null;
  servicePrice?: number | null;
}

export interface GridProps {
  currentDate: Date;
  events: IEvent[];
  color: ReturnType<typeof colorFor>;
  loading: boolean;
  now: Date | null;
  onBook: (start: string) => void;
  professionalId: string;
  professionalName: string;
}

type View = "day" | "week" | "month";
const VIEWS: View[] = ["day", "week", "month"];
const VIEW_KEY = "calendar-view";
const PROFESSIONAL_KEY = "calendar-professional";
const isView = (v: string | null): v is View => VIEWS.some((x) => x === v);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function CalendarContent() {
  const t = useTranslations("CalendarPage");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const param = useSearchParams().get("professional");
  const openNewAppointment = useUiStore((s) => s.openNewAppointment);
  const { appointments, loading: apptLoading, error: apptError, fetchAppointments } = useAppointmentStore();
  const { professionals, error: profError, fetchProfessionals } = useProfessionalStore();

  const [view, setView] = useState<View>("week");
  const [showCancelled, setShowCancelled] = useState(false); // page-local, off by default, not persisted
  // The last chosen view survives reloads; without one, phones start on the day view
  // (the 7-column week scrolls sideways and hides today).
  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (isView(saved)) setView(saved);
    else if (window.matchMedia("(max-width: 767px)").matches) setView("day");
  }, []);
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [now, setNow] = useState<Date | null>(null); // client-only: keeps SSR markup stable
  const [profLoaded, setProfLoaded] = useState(false);
  const [fetchedFor, setFetchedFor] = useState<string | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const loadProfessionals = useCallback(async () => {
    setProfLoaded(false);
    await fetchProfessionals();
    setProfLoaded(true);
  }, [fetchProfessionals]);
  useEffect(() => { loadProfessionals(); }, [loadProfessionals]);

  // Selection: ?professional=<id> (palette, "Ver agenda"), else the last one picked here, else the first.
  // Read once on mount (professionals are fetched client-side, so SSR markup never depends on it).
  const [storedId] = useState(() => (typeof window === "undefined" ? null : localStorage.getItem(PROFESSIONAL_KEY)));
  const indexOf = (id: string | null) => professionals.findIndex((p) => p.id === id);
  const selectedIndex = Math.max(0, indexOf(param) >= 0 ? indexOf(param) : indexOf(storedId));
  const selected = professionals[selectedIndex];
  const selectedId = selected?.id;
  const color = colorFor(selectedIndex);

  const loadAppointments = useCallback(async (id: string) => {
    await fetchAppointments(id);
    setFetchedFor(id);
  }, [fetchAppointments]);
  useEffect(() => { if (selectedId) loadAppointments(selectedId); }, [selectedId, loadAppointments]);
  useEffect(() => { if (profLoaded && selectedId) localStorage.setItem(PROFESSIONAL_KEY, selectedId); }, [profLoaded, selectedId]);

  const events: IEvent[] = useMemo(() => appointments.map((a) => ({
    id: a.id,
    start: new Date(a.startDate),
    end: new Date(a.endDate),
    clientName: a.client?.name || t("unknownClient"),
    clientId: a.clientId,
    clientPhone: a.client?.phone,
    clientIdentifier: a.client?.identifier,
    status: a.status ?? "agendado",
    notes: a.notes ?? "",
    serviceName: a.service?.name,
    serviceMinutes: a.service?.durationMin,
    source: a.source,
    createdAt: a.createdAt,
    deposit: a.deposit ?? null,
    servicePrice: a.service?.price ?? null,
  })).filter((e) => showCancelled || e.status !== "cancelado"), [appointments, t, showCancelled]);

  const navigate = (dir: number) => setCurrentDate((d) => {
    if (view === "day") return addDays(d, dir);
    if (view === "week") return addDays(d, dir * 7);
    return new Date(d.getFullYear(), d.getMonth() + dir, 1);
  });

  // Switching to a narrower view lands on today when it is visible, else on the first visible day.
  const changeView = (v: View) => {
    localStorage.setItem(VIEW_KEY, v);
    if (v === "day" && view !== "day") {
      const today = new Date();
      const first = view === "week" ? startOfWeek(currentDate) : new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
      const end = view === "week" ? addDays(first, 7) : new Date(first.getFullYear(), first.getMonth() + 1, 1);
      setCurrentDate(today >= first && today < end ? today : first);
    }
    setView(v);
  };

  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(locale, o);
  const title = (() => {
    if (view === "day") return cap(fmt(currentDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
    if (view === "month") return cap(fmt(currentDate, { month: "long", year: "numeric" }));
    const a = startOfWeek(currentDate);
    const b = addDays(a, 6);
    return a.getMonth() === b.getMonth()
      ? `${a.getDate()} – ${b.getDate()} ${locale.startsWith("pt") ? "de " : ""}${fmt(b, { month: "long", year: "numeric" })}`
      : `${fmt(a, { day: "numeric", month: "short" })} – ${fmt(b, { day: "numeric", month: "short", year: "numeric" })}`;
  })();

  const book = (start: string) => openNewAppointment({ initialStart: start, initialProfessionalId: selectedId });
  const retry = () => {
    if (!professionals.length) loadProfessionals();
    else if (selectedId) loadAppointments(selectedId);
  };

  if (profLoaded && !profError && professionals.length === 0) {
    return (
      <EmptyState
        icon={<CalendarDays aria-hidden />}
        title={t("noProfessionals.title")}
        description={t("noProfessionals.description")}
        action={<Button asChild><Link href="/dashboard/professionals?new=1">{t("noProfessionals.action")}</Link></Button>}
      />
    );
  }

  const loading = !profLoaded || (!!selectedId && (apptLoading || fetchedFor !== selectedId));
  const error = !loading && (professionals.length ? apptError : profError);
  const range = (d: Date) => {
    if (view === "day") return events.some((e) => e.start.toDateString() === d.toDateString());
    if (view === "month") return events.some((e) => e.start.getFullYear() === d.getFullYear() && e.start.getMonth() === d.getMonth());
    const a = startOfWeek(d);
    return events.some((e) => e.start >= a && e.start < addDays(a, 7));
  };
  const showEmpty = !loading && !error && !range(currentDate);
  const gridProps: GridProps = { currentDate, events, color, loading, now, onBook: book, professionalId: selectedId ?? "", professionalName: selected?.name ?? "" };

  return (
    <div className="space-y-4">
      <PendingDeposits showLink={false} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <Button variant="outline" onClick={() => setCurrentDate(new Date())}>{t("today")}</Button>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label={t("previous")} onClick={() => navigate(-1)}><ChevronLeft className="size-5" aria-hidden /></Button>
          <Button variant="ghost" size="icon" aria-label={t("next")} onClick={() => navigate(1)}><ChevronRight className="size-5" aria-hidden /></Button>
        </div>
        <h2 className="text-[18px] font-semibold text-foreground" aria-live="polite">{title}</h2>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {professionals.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" aria-label={t("professionalLabel")} className="gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: color.dot }} aria-hidden />
                  <span className="max-w-[180px] truncate">{selected?.name}</span>
                  <ChevronDown className="size-4 text-muted" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup value={selectedId} onValueChange={(id) => router.replace(`${pathname}?professional=${id}`)}>
                  {professionals.map((p, i) => (
                    <DropdownMenuRadioItem key={p.id} value={p.id}>
                      <span className="mr-2 size-2.5 rounded-full" style={{ background: colorFor(i).dot }} aria-hidden />
                      {p.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={showCancelled}
            onClick={() => setShowCancelled((v) => !v)}
            className="inline-flex h-9 items-center gap-2 rounded-lg text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary max-md:order-last max-md:w-full"
          >
            <span aria-hidden className={cn("relative h-5 w-9 rounded-full transition-colors", showCancelled ? "bg-primary" : "bg-input-border")}>
              <span className={cn("absolute top-0.5 size-4 rounded-full bg-white transition-all", showCancelled ? "left-[18px]" : "left-0.5")} />
            </span>
            {t("showCancelled")}
          </button>
          <div role="group" aria-label={t("viewLabel")} className="inline-flex rounded-lg bg-[#E9EEEE] p-0.5">
            {VIEWS.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => changeView(v)}
                className={`h-9 rounded-md px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary ${view === v ? "bg-white text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}
              >
                {t(`views.${v}`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#7F1D1D]">
          <span className="flex-1">{t("loadError", { scope: view })}</span>
          <Button variant="outline" size="sm" className="border-danger text-danger hover:bg-white" onClick={retry}>{t("retry")}</Button>
        </div>
      )}

      <div className="relative">
        {view === "month" && (
          <MonthView currentDate={currentDate} events={events} now={now} onPickDay={(d) => { localStorage.setItem(VIEW_KEY, "day"); setCurrentDate(d); setView("day"); }} />
        )}
        {view === "week" && <WeekView {...gridProps} />}
        {view === "day" && <Timeline days={[currentDate]} events={events} color={color} loading={loading} now={now} onBook={book} minWidth={0} professionalId={selectedId ?? ""} professionalName={selected?.name ?? ""} />}
        {showEmpty && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <div className="pointer-events-auto max-w-sm rounded-xl border border-border bg-white p-6 text-center shadow-lg">
              <h3 className="text-base font-semibold text-foreground">{t("empty.title", { scope: view })}</h3>
              <p className="mt-1 text-sm text-muted">{t("empty.hint")}</p>
              <Button className="mt-4" onClick={() => openNewAppointment({ initialProfessionalId: selectedId })}>{t("empty.action")}</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default CalendarContent;
