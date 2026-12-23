"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Check, CalendarClock, Loader2, Phone } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { PICKABLE, STATUS_META, StatusBadge, useStatusLabel, type AppointmentStatus } from "@/components/ui/status-badge";
import {
  updateAppointmentDetails, updateAppointmentStatus, type AppointmentDepositInfo, type AppointmentSource,
} from "@/services/appointmentService";
import DepositSection from "./DepositSection";
import { fetchReminderHistory, type ReminderLogRow } from "@/services/reminderService";
import { useReminderLabels } from "@/utils/reminders";
import { useAppointmentStore } from "@/store/appointmentStore";
import { useUiStore } from "@/store/uiStore";
import { useUserStore } from "@/store/userStore";
import { fmtDateTime, fmtDuration, fmtTime } from "@/utils/dateUtils";
import { initialsOf } from "@/utils/search";
import { formatPhoneInput } from "@/utils/utils";
import { cn } from "@/lib/utils";

export interface PanelEvent {
  id: string;
  start: Date;
  end: Date;
  clientName: string;
  clientPhone?: string;
  clientIdentifier?: string;
  clientId?: string;
  status: AppointmentStatus;
  notes: string;
  serviceName?: string;
  serviceMinutes?: number;
  source?: AppointmentSource;
  createdAt?: string;
  deposit?: AppointmentDepositInfo | null;
  servicePrice?: number | null;
}

type NotesState = "idle" | "saving" | "saved" | "error";
const AUTOSAVE_MS = 1000;
const SAVED_MS = 3000;
const NOTES_MAX = 2000;

export default function AppointmentDetailPanel({
  event, professionalId, professionalName, dot, onClose,
}: {
  event: PanelEvent;
  professionalId: string;
  professionalName: string;
  dot: string;
  onClose: () => void;
}) {
  const t = useTranslations("AppointmentPanel");
  const locale = useLocale();
  const statusLabel = useStatusLabel();
  const labels = useReminderLabels();
  const isAdmin = useUserStore((s) => s.user?.orgRole) === "admin";
  const { patchAppointment } = useAppointmentStore();
  const openNewAppointment = useUiStore((s) => s.openNewAppointment);

  const [status, setStatus] = useState(event.status);
  const [deposit, setDeposit] = useState(event.deposit ?? null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [notes, setNotes] = useState(event.notes);
  const [notesState, setNotesState] = useState<NotesState>("idle");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reactivating, setReactivating] = useState(false);
  const [reminders, setReminders] = useState<ReminderLogRow[] | "loading" | "error">("loading");
  const savedNotes = useRef(event.notes);
  // Radix only restores focus to a Trigger; this panel has none, so remember the grid event that opened it
  const opener = useRef<HTMLElement | null>(typeof document === "undefined" ? null : (document.activeElement as HTMLElement));
  const restoreFocus = useRef(true);
  const timers = useRef<{ auto?: ReturnType<typeof setTimeout>; saved?: ReturnType<typeof setTimeout> }>({});

  useEffect(() => {
    let off = false;
    fetchReminderHistory({ appointmentId: event.id }).then((r) => { if (!off) setReminders(r.items); }).catch(() => { if (!off) setReminders("error"); });
    return () => { off = true; };
  }, [event.id]);

  useEffect(() => () => { clearTimeout(timers.current.auto); clearTimeout(timers.current.saved); }, []);

  const saveNotes = async (value = notes) => {
    clearTimeout(timers.current.auto);
    if (value === savedNotes.current) return;
    setNotesState("saving");
    try {
      await updateAppointmentDetails(event.id, { notes: value });
      savedNotes.current = value;
      patchAppointment(event.id, { notes: value });
      setNotesState("saved");
      timers.current.saved = setTimeout(() => setNotesState("idle"), SAVED_MS);
    } catch {
      setNotesState("error"); // the typed text stays
    }
  };
  const onNotesChange = (v: string) => {
    setNotes(v);
    setNotesState("idle");
    clearTimeout(timers.current.auto);
    timers.current.auto = setTimeout(() => saveNotes(v), AUTOSAVE_MS);
  };

  const close = () => {
    if (notes !== savedNotes.current && notesState !== "error") void saveNotes(); // flush pending autosave
    onClose();
  };

  const changeStatus = async (next: AppointmentStatus) => {
    if (statusBusy || next === status) return;
    const prev = status;
    setStatus(next); // optimistic: control + header badge; the grid waits for the API
    setStatusBusy(true);
    try {
      await updateAppointmentStatus(event.id, next);
      patchAppointment(event.id, { status: next });
      toast.success(t("statusChanged", { status: statusLabel(next) }));
    } catch {
      setStatus(prev);
      toast.error(t("statusError"));
    } finally {
      setStatusBusy(false);
    }
  };

  const cancelAppointment = async () => {
    setCancelling(true);
    try {
      await updateAppointmentStatus(event.id, "cancelado");
      patchAppointment(event.id, { status: "cancelado" });
      toast.success(t("cancelled"));
      setConfirmCancel(false);
      onClose();
    } catch {
      toast.error(t("statusError"));
      setCancelling(false);
    }
  };

  const reactivate = async () => {
    setReactivating(true);
    try {
      await updateAppointmentStatus(event.id, "agendado");
      patchAppointment(event.id, { status: "agendado" });
      toast.success(t("reactivated"));
      onClose();
    } catch {
      toast.error(t("statusError"));
      setReactivating(false);
    }
  };

  const reschedule = () => {
    restoreFocus.current = false; // the edit modal takes focus
    close();
    openNewAppointment({
      editing: {
        id: event.id,
        client: { id: event.clientId, name: event.clientName, phone: event.clientPhone ?? "", identifier: event.clientIdentifier },
        professionalId,
        startDate: event.start.toISOString(),
        endDate: event.end.toISOString(),
      },
    });
  };

  const minutes = Math.round((event.end.getTime() - event.start.getTime()) / 60_000);
  const day = event.start.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "");
  const dayCap = day.charAt(0).toUpperCase() + day.slice(1);
  const range = `${fmtTime(event.start)}–${fmtTime(event.end)}`;
  const cancelled = status === "cancelado";
  const label = "mb-2 block text-sm font-semibold text-foreground";
  const notesId = "appt-notes";

  // "WhatsApp entregue 20/12 09:00 · E-mail enviado · Cliente confirmou pelo WhatsApp"
  const remindersSummary = (rows: ReminderLogRow[]) => {
    const parts = [...rows].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).map((r) => {
      if (r.status === "respondido" && r.response === "Confirmar") return t("reminders.confirmed");
      if (r.status === "respondido" && r.response === "Não poderei ir") return t("reminders.declined");
      if (r.status === "respondido") return t("reminders.optout");
      const { date, time } = fmtDateTime(r.updatedAt, locale);
      return `${labels.channel(r.channel)} ${labels.status(r).text.toLowerCase()} ${date.slice(0, 5)} ${time}`;
    });
    return parts.join(" · ");
  };
  const moveFocus = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const radios = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]"));
    const i = radios.indexOf(document.activeElement as HTMLButtonElement);
    radios[(i + dir + radios.length) % radios.length]?.focus();
  };

  return (
    <Sheet open onOpenChange={(o) => { if (!o && !cancelling) close(); }}>
      <SheetContent
        side="right"
        aria-describedby={undefined}
        onCloseAutoFocus={(e) => { e.preventDefault(); if (restoreFocus.current) opener.current?.focus(); }}
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-sheet-close]")?.focus(); }}
        className="flex w-full flex-col gap-0 p-0 max-md:inset-x-0 max-md:bottom-0 max-md:top-auto max-md:h-auto max-md:max-h-[92dvh] max-md:rounded-t-2xl sm:max-w-[440px]"
      >
        <SheetDescription className="sr-only">{t("description")}</SheetDescription>
        <div className="flex items-start justify-between gap-3 border-b border-border py-4 pl-6 pr-14">
          <div className="min-w-0">
            <SheetTitle className="truncate text-lg font-bold">{event.clientName}</SheetTitle>
            <p className="text-sm text-muted">{t("subtitle", { minutes })}</p>
          </div>
          <StatusBadge status={status} className="shrink-0" />
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <section>
            <span className={label}>{t("client")}</span>
            <div className="flex items-center gap-3 rounded-lg border border-border p-3">
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-tint text-sm font-semibold text-primary-hover">{initialsOf(event.clientName)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-foreground">{event.clientName}</p>
                {event.clientPhone && (
                  <p className="flex items-center gap-1.5 truncate text-sm text-muted"><Phone className="size-3.5" aria-hidden />{formatPhoneInput(event.clientPhone)}</p>
                )}
              </div>
              <Link href={`/dashboard/clients?q=${encodeURIComponent(event.clientName)}`} className="inline-flex shrink-0 items-center gap-1 rounded text-sm font-medium text-primary hover:text-primary-hover hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                {t("viewClient")}<ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>
          </section>

          <div className="grid gap-5 sm:grid-cols-2">
            <section>
              <span className={label}>{t("professional")}</span>
              <p className="flex items-center gap-2 text-sm text-foreground"><span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: dot }} />{professionalName}</p>
            </section>
            <section>
              <span className={label}>{t("dateTime")}</span>
              <p className="flex items-center gap-2 text-sm text-foreground"><CalendarDays className="size-4 shrink-0 text-muted" aria-hidden />{dayCap} · {range}</p>
            </section>
          </div>

          <dl className="space-y-2 text-sm">
              {event.serviceName && (
                <div className="grid grid-cols-[88px_1fr] gap-2"><dt className="text-muted">{t("service")}</dt><dd className="font-semibold text-foreground">{event.serviceName}{event.serviceMinutes ? ` · ${fmtDuration(event.serviceMinutes)}` : ""}</dd></div>
              )}
              {(event.source === "whatsapp" || event.source === "link_publico") && (
                <div className="grid grid-cols-[88px_1fr] gap-2">
                  <dt className="text-muted">{t("origin")}</dt>
                  <dd className="text-foreground">
                    <span className="mr-1.5 rounded bg-status-realizado-tint px-1.5 text-[11px] font-bold text-status-realizado">{event.source === "whatsapp" ? t("whatsapp") : t("linkPublico")}</span>
                    {event.createdAt ? t("bookedByClient", fmtDateTime(event.createdAt, locale)) : t("bookedByClientNoDate")}
                  </dd>
                </div>
              )}
              <div className="grid grid-cols-[88px_1fr] gap-2">
                <dt className="text-muted">{t("remindersLabel")}</dt>
                <dd className="text-foreground">
                  {reminders === "loading" ? <span className="text-muted">…</span> : reminders === "error" ? <span className="text-muted">{t("reminders.error")}</span> : reminders.length ? remindersSummary(reminders) : <span className="text-muted">{t("reminders.none")}</span>}
                </dd>
              </div>
            </dl>

          {deposit && (
            <DepositSection
              appointmentId={event.id}
              deposit={deposit}
              servicePrice={event.servicePrice}
              isAdmin={isAdmin}
              onChange={(d, next) => {
                setDeposit(d);
                patchAppointment(event.id, { deposit: d, ...(next && { status: next }) });
                if (next) setStatus(next);
              }}
            />
          )}

          <section>
            <span id="appt-status-label" className={label}>{t("status")}</span>
            {status === "aguardando_sinal" ? (
              <>
                <StatusBadge status={status} />
                <p className="mt-2 text-sm text-muted">{t("depositHint")}</p>
              </>
            ) : isAdmin && !cancelled ? (
              <div
                role="radiogroup"
                aria-labelledby="appt-status-label"
                aria-busy={statusBusy}
                onKeyDown={moveFocus}
                className="grid grid-cols-2 gap-2"
              >
                {PICKABLE.map((s) => {
                  const on = s === status;
                  const { icon: Icon, badge } = STATUS_META[s];
                  return (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      tabIndex={on ? 0 : -1}
                      onClick={() => changeStatus(s)}
                      className={cn(
                        "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary",
                        on ? cn(badge, "border-current font-semibold") : "border-input-border bg-white text-foreground hover:bg-primary-tint",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />{statusLabel(s)}
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <StatusBadge status={status} />
                {!isAdmin && <p className="mt-2 text-sm text-muted">{t("staffHint")}</p>}
              </>
            )}
          </section>

          <section>
            <label htmlFor={notesId} className={label}>{t("notes")}</label>
            <textarea
              id={notesId}
              value={notes}
              maxLength={NOTES_MAX}
              rows={4}
              onChange={(e) => onNotesChange(e.target.value)}
              onBlur={() => saveNotes()}
              aria-invalid={notesState === "error"}
              className={cn(
                "w-full resize-y rounded-lg border bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary",
                notesState === "error" ? "border-danger" : "border-input-border",
              )}
            />
            <div className="mt-1.5 flex min-h-6 items-center gap-2 text-sm" role="status">
              {notesState === "idle" && <span className="text-muted">{t("notesHint")}</span>}
              {notesState === "saving" && <span className="inline-flex items-center gap-1.5 text-muted"><Loader2 className="size-3.5 animate-spin" aria-hidden />{t("notesSaving")}</span>}
              {notesState === "saved" && <span className="inline-flex items-center gap-1.5 text-status-realizado"><Check className="size-3.5" aria-hidden />{t("notesSaved")}</span>}
              {notesState === "error" && (
                <>
                  <span className="text-danger">{t("notesError")}</span>
                  <button type="button" onClick={() => saveNotes()} className="rounded font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">{t("notesRetry")}</button>
                </>
              )}
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-2 border-t border-border px-6 py-4 sm:flex-row sm:justify-between">
          {cancelled ? (
            isAdmin && (
              <Button className="w-full" onClick={reactivate} disabled={reactivating}>
                {reactivating && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
                {t("reactivate")}
              </Button>
            )
          ) : (
            <>
              <Button variant="outline" className={cn("gap-2", !isAdmin && "w-full")} onClick={reschedule}>
                <CalendarClock className="size-4" aria-hidden />{t("reschedule")}
              </Button>
              {isAdmin && (
                <Button variant="outline" className="border-danger text-danger hover:bg-danger-tint" onClick={() => setConfirmCancel(true)}>
                  {t("cancel")}
                </Button>
              )}
            </>
          )}
        </div>

        <AlertDialog open={confirmCancel} onOpenChange={(o) => { if (!cancelling) setConfirmCancel(o); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("confirm.title", { name: event.clientName })}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("confirm.when", { date: dayCap, range, professional: professionalName })}
                <span className="mt-2 block">{t("confirm.body")}</span>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={cancelling}>{t("confirm.keep")}</AlertDialogCancel>
              <AlertDialogAction
                disabled={cancelling}
                onClick={(e) => { e.preventDefault(); void cancelAppointment(); }}
                className="bg-danger text-white hover:bg-danger/90 focus-visible:ring-danger"
              >
                {cancelling && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
                {cancelling ? t("confirm.cancelling") : t("cancel")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}
