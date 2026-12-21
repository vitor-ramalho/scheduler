"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import { Loader2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAppointmentStore } from "@/store/appointmentStore";
import { useProfessionalStore } from "@/store/professionalStore";
import { bookAppointment, conflictStartOf, fetchProfessionalAppointments, updateAppointmentDetails } from "@/services/appointmentService";
import { useUiStore, type EditingAppointment } from "@/store/uiStore";
import { addClient, fetchClients, type Client } from "@/services/clientService";
import { clientMatches, digits, initialsOf } from "@/utils/search";
import { colorFor } from "@/utils/professionalColors";
import { fmtDuration, fmtTime, pad2, toLocalInput } from "@/utils/dateUtils";
import { fetchServices, type ServiceItem } from "@/services/serviceService";
import { formatPhoneInput } from "@/utils/utils";
import { cn } from "@/lib/utils";

export interface AppointmentData {
  clientId: string;
  professionalId: string;
  startDate: string;
  endDate: string;
  duration: number;
  serviceId?: string;
}

type Busy = { startDate: string; endDate: string };

const DURATIONS = [15, 30, 45, 60] as const;
const DEFAULT_DURATION = 30;
const DAY_START_MIN = 8 * 60;
const DAY_END_MIN = 18 * 60;
const STEP_MIN = 30;
const MAX_RESULTS = 6;
const EMPTY_NEW = { name: "", phone: "", cpf: "", email: "" };

const formatCpf = (v?: string) => {
  const d = digits(v ?? "").slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3-$4");
};

const startOf = (date: string, time: string) => {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min);
};

/** First existing appointment that overlaps [start, start+minutes), or undefined. */
const findConflict = (busy: Busy[], start: Date, minutes: number) => {
  const end = start.getTime() + minutes * 60_000;
  return busy.find((b) => new Date(b.startDate).getTime() < end && new Date(b.endDate).getTime() > start.getTime());
};

/**
 * Free start times (HH:MM) for a day, 08:00-17:30 every 30 min, minus overlaps and past times.
 * shortcut: availability is computed client-side from the professional's loaded appointments;
 * move to an API endpoint when PRD agendamento-completo adds conflict checks server-side.
 */
export function freeSlots(busy: Busy[], date: string, minutes: number, now: Date): string[] {
  const out: string[] = [];
  for (let m = DAY_START_MIN; m < DAY_END_MIN; m += STEP_MIN) {
    const time = `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
    const start = startOf(date, time);
    if (start <= now || findConflict(busy, start, minutes)) continue;
    out.push(time);
  }
  return out;
}

const chip = (selected: boolean) =>
  cn(
    "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-primary",
    selected
      ? "border-[1.5px] border-primary bg-primary-tint font-semibold text-primary-hover"
      : "border-input-border bg-white text-foreground hover:bg-primary-tint",
  );

const linkBtn = "text-sm font-medium text-primary hover:text-primary-hover hover:underline focus-visible:outline-2 focus-visible:outline-primary rounded";

export default function CreateAppointmentModal({
  isOpen,
  onClose,
  initialStart,
  initialProfessionalId,
  initialClient,
  editing,
}: {
  isOpen: boolean;
  onClose: () => void;
  initialStart?: string; // local "YYYY-MM-DDTHH:mm"
  initialProfessionalId?: string;
  initialClient?: Client;
  editing?: EditingAppointment; // Remarcar: client fixed, PATCH details instead of POST
}) {
  const t = useTranslations("CreateAppointmentModal");
  const locale = useLocale();
  const uid = useId();
  const { professionals, fetchProfessionals } = useProfessionalStore();
  const { setAppointment, refresh } = useAppointmentStore();
  const clientsChanged = useUiStore((s) => s.clientsChanged);

  const [clients, setClients] = useState<Client[]>([]);
  const [clientsStatus, setClientsStatus] = useState<"loading" | "ok" | "error">("loading");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [selected, setSelected] = useState<Client | null>(null);
  const [creating, setCreating] = useState(false);
  const [newClient, setNewClient] = useState(EMPTY_NEW);
  const [chosenProf, setChosenProf] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState<number>(DEFAULT_DURATION);
  const [busy, setBusy] = useState<Busy[]>([]);
  const [busyStatus, setBusyStatus] = useState<"loading" | "ok" | "error">("loading");
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [profNotice, setProfNotice] = useState(false); // professional cleared because they do not do the chosen service
  const [serverConflict, setServerConflict] = useState<string | null>(null); // conflictStart ISO from a 409

  useEffect(() => { fetchProfessionals(); }, [fetchProfessionals]);
  // Optional: without active services (or if the call fails) the modal is exactly the one without services.
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    fetchServices().then((l) => { if (!cancelled) setServices(l.filter((x) => x.active)); }).catch(() => { if (!cancelled) setServices([]); });
    return () => { cancelled = true; };
  }, [isOpen]);

  // Mounted once in the layout: reset (and prefill) on every open.
  useEffect(() => {
    if (!isOpen) return;
    setQuery(""); setActive(0); setSelected(null); setCreating(false); setNewClient(EMPTY_NEW);
    setChosenProf(""); setDuration(DEFAULT_DURATION); setSubmitted(false); setSaving(false);
    setServerConflict(null); setServiceId(""); setProfNotice(false);
    if (editing) {
      const from = new Date(editing.startDate);
      setSelected(editing.client as Client);
      setChosenProf(editing.professionalId);
      setDuration(Math.round((new Date(editing.endDate).getTime() - from.getTime()) / 60_000));
      setDate(toLocalInput(from).slice(0, 10));
      setTime(fmtTime(from));
    } else {
      if (initialClient) setSelected(initialClient);
      setDate(initialStart ? initialStart.slice(0, 10) : toLocalInput(new Date()).slice(0, 10));
      setTime(initialStart ? initialStart.slice(11, 16) : "");
    }
    setClientsStatus("loading");
    let cancelled = false;
    fetchClients()
      .then((c) => { if (!cancelled) { setClients(c); setClientsStatus("ok"); } })
      .catch(() => { if (!cancelled) setClientsStatus("error"); });
    return () => { cancelled = true; };
  }, [isOpen, initialStart, initialClient, editing]);

  const service = services.find((x) => x.id === serviceId);
  const offered = service ? professionals.filter((p) => service.professionals.some((sp) => sp.id === p.id)) : professionals;
  // with a service the professional is always an explicit pick (cleared, never silently swapped)
  const profId = service
    ? (offered.some((p) => p.id === chosenProf) ? chosenProf : "")
    : chosenProf || (professionals.some((p) => p.id === initialProfessionalId) ? initialProfessionalId! : professionals[0]?.id ?? "");
  const profName = professionals.find((p) => p.id === profId)?.name ?? "";
  const minutes = service ? service.durationMin : duration;

  const chooseService = (id: string) => {
    const next = services.find((x) => x.id === id);
    const current = chosenProf || profId;
    setServiceId(id);
    if (!next) { setProfNotice(false); return; }
    const ok = next.professionals.some((p) => p.id === current);
    setChosenProf(ok ? current : "");
    setProfNotice(!ok && !!current);
  };

  // Own fetch (not appointmentStore.fetchAppointments): that store feeds the Agenda behind the dialog and would be overwritten.
  useEffect(() => {
    if (!isOpen || !profId) return;
    let cancelled = false;
    setBusyStatus("loading");
    fetchProfessionalAppointments(profId)
      .then((a) => { if (!cancelled) { setBusy(a.filter((b) => b.status !== "cancelado" && b.id !== editing?.id)); setBusyStatus("ok"); } })
      .catch(() => { if (!cancelled) setBusyStatus("error"); });
    return () => { cancelled = true; };
  }, [isOpen, profId, editing?.id]);

  useEffect(() => { setServerConflict(null); }, [date, time, minutes, profId]);

  const results = useMemo(() => {
    const q = query.trim();
    return q ? clients.filter((c) => clientMatches(c, q)).slice(0, MAX_RESULTS) : [];
  }, [clients, query]);
  const queryDigits = digits(query);
  const canRegisterCpf = query.trim() !== "" && results.length === 0 && queryDigits.length === 11 && /^[\d.\-\s]+$/.test(query);

  const slots = useMemo(() => (date ? freeSlots(busy, date, minutes, new Date()) : []), [busy, date, minutes]);

  const start = date && time ? startOf(date, time) : null;
  const end = start ? new Date(start.getTime() + minutes * 60_000) : null;
  const conflict = start && busyStatus === "ok" ? findConflict(busy, start, minutes) : undefined;

  const errors = {
    client: !selected && !creating ? t("errors.client") : undefined,
    name: creating && !selected && !newClient.name.trim() ? t("errors.name") : undefined,
    phone: creating && !selected && !newClient.phone ? t("errors.phone") : undefined,
    email: creating && !selected && !/\S+@\S+\.\S+/.test(newClient.email) ? t("errors.email") : undefined,
    cpf: creating && !selected && newClient.cpf !== "" && digits(newClient.cpf).length !== 11 ? t("errors.cpf") : undefined,
    professional: !profId ? t("errors.professional") : undefined,
    date: !date ? t("errors.date") : undefined,
    time: !time ? t("errors.time") : undefined,
  };
  const conflictAt = conflict ? new Date(conflict.startDate) : serverConflict ? new Date(serverConflict) : null;
  const conflictMsg = conflictAt ? t("errors.conflict", { professional: profName, time: fmtTime(conflictAt) }) : undefined;
  const changed = !editing || (!!start && !!end && (start.getTime() !== new Date(editing.startDate).getTime() || end.getTime() !== new Date(editing.endDate).getTime() || profId !== editing.professionalId));
  const invalid = Object.values(errors).some(Boolean) || !!conflict;
  const show = (msg?: string) => (submitted ? msg : undefined);

  const pick = (c: Client) => { setSelected(c); setQuery(""); setActive(0); };
  const startCreating = (cpf = "") => { setCreating(true); setNewClient({ ...EMPTY_NEW, cpf: formatCpf(cpf) }); };

  const onSearchKey = (e: React.KeyboardEvent) => {
    if (!results.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % results.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i - 1 + results.length) % results.length); }
    else if (e.key === "Enter") { e.preventDefault(); pick(results[Math.min(active, results.length - 1)]); }
  };

  const submit = async () => {
    setSubmitted(true);
    if (invalid || !start || !end) return;
    setSaving(true);
    if (editing) {
      try {
        await updateAppointmentDetails(editing.id, {
          startDate: start.toISOString(),
          endDate: end.toISOString(),
          ...(profId !== editing.professionalId && { professionalId: profId }),
        });
        await refresh();
        toast.success(t("toasts.rescheduled"));
        onClose();
      } catch (err) {
        const at = conflictStartOf(err);
        if (at) setServerConflict(at);
        else toast.error(t("toasts.rescheduleError"));
      } finally {
        setSaving(false);
      }
      return;
    }
    try {
      let client: Client | null = selected;
      if (!client) {
        try {
          const payload = { name: newClient.name.trim(), phone: digits(newClient.phone), email: newClient.email.trim(), identifier: digits(newClient.cpf) || undefined };
          const created: Client = { ...payload, ...(await addClient(payload)) };
          client = created;
          setSelected(created); // a retry after an appointment failure must not create the client twice
          clientsChanged();
        } catch {
          toast.error(t("toasts.clientError"));
          return;
        }
      }
      const response = await bookAppointment({
        clientId: client!.id!,
        professionalId: profId,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        duration: minutes,
        ...(service && { serviceId: service.id }),
      });
      setAppointment({ client: client!, ...response } as Parameters<typeof setAppointment>[0]);
      toast.success(t("toasts.created"));
      onClose();
    } catch (err) {
      const at = conflictStartOf(err);
      if (at) setServerConflict(at);
      else toast.error(t("toasts.error"));
    } finally {
      setSaving(false);
    }
  };

  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const day = (d: Date) => cap(d.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, ""));
  const summary = editing && start && end
    ? t(profId !== editing.professionalId ? "summaryEditProfessional" : "summaryEdit", {
        from: `${day(new Date(editing.startDate))} · ${fmtTime(new Date(editing.startDate))}`,
        to: `${day(start)} · ${fmtTime(start)}`,
        professional: profName,
      })
    : start && end && profName && service
    ? t("summaryService", {
        date: cap(start.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "")),
        start: fmtTime(start), end: fmtTime(end), professional: profName, duration: fmtDuration(minutes),
      })
    : start && end && profName
    ? t("summary", {
        date: cap(start.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "")),
        start: fmtTime(start), end: fmtTime(end), professional: profName,
      })
    : t("summaryEmpty");

  const label = "mb-2 block text-sm font-semibold text-foreground";
  const alert = (msg?: string) => msg && <p role="alert" className="mt-1.5 text-sm text-danger">{msg}</p>;
  const listId = `${uid}-list`;

  return (
    <Dialog open={isOpen} onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="flex max-h-[92dvh] max-w-[560px] flex-col gap-0 overflow-hidden rounded-[14px] p-0">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <DialogTitle className="text-lg font-bold text-foreground">{editing ? t("titleEdit") : t("title")}</DialogTitle>
          <button type="button" onClick={onClose} aria-label={t("close")} className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-primary-tint hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-primary">
            <X className="size-5" aria-hidden />
          </button>
        </div>

        <div inert={saving} aria-busy={saving} className={cn("flex-1 space-y-5 overflow-y-auto px-6 py-5", saving && "opacity-60")}>
          {/* Cliente */}
          <section aria-labelledby={`${uid}-client`}>
            <div className="mb-2 flex items-center justify-between">
              <span id={`${uid}-client`} className="text-sm font-semibold text-foreground">{t("client.label")}</span>
              {!selected && (
                <button type="button" className={linkBtn} onClick={() => (creating ? setCreating(false) : startCreating())}>
                  {creating ? t("client.useSearch") : t("client.newClient")}
                </button>
              )}
            </div>
            {selected ? (
              <div className="flex items-center gap-3 rounded-lg border border-border p-3">
                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-tint text-sm font-semibold text-primary-hover">{initialsOf(selected.name)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-foreground">{selected.name}</p>
                  <p className="truncate text-sm text-muted">{[formatPhoneInput(selected.phone), selected.identifier && `${t("client.cpfPrefix")} ${formatCpf(selected.identifier)}`].filter(Boolean).join(" · ")}</p>
                </div>
                {!editing && <button type="button" className={linkBtn} onClick={() => setSelected(null)}>{t("client.change")}</button>}
              </div>
            ) : creating ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor={`${uid}-nn`} className="mb-1 block text-sm text-muted">{t("newClient.name")}</label>
                  <Input id={`${uid}-nn`} value={newClient.name} onChange={(e) => setNewClient({ ...newClient, name: e.target.value })} aria-invalid={!!show(errors.name)} />
                  {alert(show(errors.name))}
                </div>
                <div>
                  <label htmlFor={`${uid}-np`} className="mb-1 block text-sm text-muted">{t("newClient.phone")}</label>
                  <Input id={`${uid}-np`} inputMode="tel" maxLength={15} value={formatPhoneInput(newClient.phone) ?? ""} onChange={(e) => setNewClient({ ...newClient, phone: digits(e.target.value).slice(0, 11) })} aria-invalid={!!show(errors.phone)} />
                  {alert(show(errors.phone))}
                </div>
                <div>
                  <label htmlFor={`${uid}-nc`} className="mb-1 block text-sm text-muted">{t("newClient.cpf")}</label>
                  <Input id={`${uid}-nc`} inputMode="numeric" maxLength={14} value={newClient.cpf} onChange={(e) => setNewClient({ ...newClient, cpf: formatCpf(e.target.value) })} aria-invalid={!!show(errors.cpf)} />
                  {alert(show(errors.cpf))}
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor={`${uid}-ne`} className="mb-1 block text-sm text-muted">{t("newClient.email")}</label>
                  <Input id={`${uid}-ne`} type="email" value={newClient.email} onChange={(e) => setNewClient({ ...newClient, email: e.target.value })} aria-invalid={!!show(errors.email)} />
                  {alert(show(errors.email))}
                </div>
              </div>
            ) : (
              <div className="relative">
                <Input
                  role="combobox"
                  aria-label={t("client.search")}
                  aria-expanded={!!query.trim()}
                  aria-controls={listId}
                  aria-autocomplete="list"
                  aria-activedescendant={results.length ? `${uid}-opt-${Math.min(active, results.length - 1)}` : undefined}
                  placeholder={t("client.search")}
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                  onKeyDown={onSearchKey}
                />
                {clientsStatus === "loading" && <p className="mt-1.5 text-sm text-muted">{t("client.loading")}</p>}
                {clientsStatus === "error" && <p role="alert" className="mt-1.5 text-sm text-danger">{t("client.loadError")}</p>}
                {query.trim() !== "" && clientsStatus === "ok" && (
                  results.length ? (
                    <ul id={listId} role="listbox" aria-label={t("client.label")} className="mt-1.5 overflow-hidden rounded-lg border border-border bg-white">
                      {results.map((c, i) => (
                        <li
                          key={c.id}
                          id={`${uid}-opt-${i}`}
                          role="option"
                          aria-selected={i === Math.min(active, results.length - 1)}
                          onMouseEnter={() => setActive(i)}
                          onClick={() => pick(c)}
                          className={cn("flex cursor-pointer items-center gap-3 px-3 py-2", i === active && "bg-primary-tint")}
                        >
                          <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-tint-strong text-xs font-semibold text-primary-hover">{initialsOf(c.name)}</span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-foreground">{c.name}</span>
                            <span className="block truncate text-xs text-muted">{formatPhoneInput(c.phone)}{c.identifier ? ` · ${t("client.cpfPrefix")} ${formatCpf(c.identifier)}` : ""}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div id={listId} className="mt-1.5 text-sm text-muted">
                      <p>{t("client.none")}</p>
                      {canRegisterCpf && <button type="button" className={cn(linkBtn, "mt-1")} onClick={() => startCreating(query)}>{t("client.registerCpf")}</button>}
                    </div>
                  )
                )}
              </div>
            )}
            {alert(show(errors.client))}
          </section>

          {/* Serviço (opcional): filtra os profissionais e define a duração */}
          {!editing && services.length > 0 && (
            <section>
              <label htmlFor={`${uid}-svc`} className={label}>{t("service.label")} <span className="font-normal text-muted">{t("service.optional")}</span></label>
              <select id={`${uid}-svc`} value={serviceId} onChange={(e) => chooseService(e.target.value)} className="h-10 w-full rounded-lg border border-input-border bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <option value="">{t("service.none")}</option>
                {services.map((x) => <option key={x.id} value={x.id}>{x.name} · {fmtDuration(x.durationMin)}</option>)}
              </select>
            </section>
          )}

          {/* Profissional */}
          <section>
            <span id={`${uid}-prof`} className={label}>{t("professional")}</span>
            <div role="radiogroup" aria-labelledby={`${uid}-prof`} className="flex flex-wrap gap-2">
              {offered.map((p) => { const i = professionals.indexOf(p); return (
                <button key={p.id} type="button" role="radio" aria-checked={p.id === profId} onClick={() => { setChosenProf(p.id); setProfNotice(false); }} className={chip(p.id === profId)}>
                  <span aria-hidden className="size-2.5 rounded-full" style={{ background: colorFor(i).dot }} />
                  {p.name}
                </button>
              ); })}
            </div>
            {service && <p className="mt-1.5 text-sm text-muted">{t("service.onlyWho")}</p>}
            {alert(profNotice ? t("service.pickProfessional") : show(errors.professional))}
          </section>

          {/* Data + Horário */}
          <section className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${uid}-date`} className={label}>{t("date")}</label>
              <Input id={`${uid}-date`} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              {alert(show(errors.date))}
            </div>
            <div>
              <label htmlFor={`${uid}-time`} className={label}>{t("time")}</label>
              <Input id={`${uid}-time`} type="time" step={900} value={time} onChange={(e) => setTime(e.target.value)} aria-invalid={!!conflict} />
              {alert(conflictMsg ?? show(errors.time))}
            </div>
          </section>

          {/* Horários livres */}
          <section>
            <span id={`${uid}-free`} className={label}>{t("freeTimes")}</span>
            <div role="group" aria-labelledby={`${uid}-free`} className="flex flex-wrap gap-2">
              {busyStatus === "loading" && <p className="text-sm text-muted">{t("loadingTimes")}</p>}
              {busyStatus === "error" && <p className="text-sm text-muted">{t("timesError")}</p>}
              {busyStatus === "ok" && !slots.length && <p className="text-sm text-muted">{t("noFree")}</p>}
              {busyStatus === "ok" && slots.map((s) => (
                <button key={s} type="button" aria-pressed={s === time} onClick={() => setTime(s)} className={chip(s === time)}>{s}</button>
              ))}
            </div>
          </section>

          {/* Duração: manual only without a service */}
          {!service && <section>
            <span id={`${uid}-dur`} className={label}>{t("duration")}</span>
            <div role="radiogroup" aria-labelledby={`${uid}-dur`} className="inline-flex rounded-lg border border-input-border bg-white p-0.5">
              {DURATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={d === duration}
                  onClick={() => setDuration(d)}
                  className={cn("h-8 rounded-md px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-primary", d === duration ? "bg-primary-tint-strong font-semibold text-primary-hover" : "text-foreground hover:bg-primary-tint")}
                >
                  {t(`durations.${d}`)}
                </button>
              ))}
            </div>
          </section>}
        </div>

        <div className="flex flex-col gap-3 border-t border-border bg-[#F9FBFB] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p data-testid="appointment-summary" className="text-sm text-muted">{summary}</p>
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" onClick={onClose} disabled={saving}>{t("cancel")}</Button>
            <Button onClick={submit} disabled={saving || !changed}>
              {saving && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
              {editing ? (saving ? t("savingEdit") : t("submitEdit")) : saving ? t("saving") : t("submit")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
