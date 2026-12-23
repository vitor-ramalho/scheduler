"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import QRCode from "qrcode";
import { CalendarCheck, Copy, Hourglass } from "lucide-react";
import { useTranslations } from "next-intl";
import { Notice, Spinner } from "@/components/public/form-bits";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBRL, formatPrice, zonedDay, zonedTime } from "@/lib/booking-format";
import {
  cancelBooking, errorCode, fetchBooking, fetchRescheduleDays, fetchRescheduleSlots, reportPaid, rescheduleBooking,
  type PublicBooking, type Slot,
} from "@/services/publicBookingService";
import { BrandButton, BrandShell } from "./brand-shell";
import { NotFound, RetryLink, TimePicker } from "./BookingFlow";

function useCountdown(until: string | null) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!until) return;
    const tick = () => setLeft(Math.max(0, new Date(until).getTime() - Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [until]);
  return left;
}
const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

function PixBlock({ token, booking, onReported, onExpired }: { token: string; booking: PublicBooking; onReported: (b: PublicBooking) => void; onExpired: () => void }) {
  const t = useTranslations("PublicBooking.pix");
  const d = booking.deposit!;
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const left = useCountdown(d.reported ? null : d.deadlineAt);
  const tz = booking.organization.timezone;

  useEffect(() => {
    if (!d.brCode) return;
    QRCode.toDataURL(d.brCode, { errorCorrectionLevel: "M", margin: 1, width: 240 }).then(setQr).catch(() => setQr(null));
  }, [d.brCode]);
  // the deadline passed while the page was open: reload to show the released state
  useEffect(() => { if (left === 0) onExpired(); }, [left, onExpired]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(d.brCode ?? "");
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(false);
    }
  };
  const paid = async () => {
    setBusy(true);
    setFailure(null);
    try {
      onReported(await reportPaid(token));
    } catch (err) {
      setFailure(errorCode(err) === "REPORT_PENDING" ? t("reportPending") : t("reportFailed"));
    } finally {
      setBusy(false);
    }
  };

  if (d.reported) {
    return (
      <section className="rounded-xl border-2 border-foreground bg-white p-4" aria-live="polite">
        <p className="flex items-center gap-2 font-bold"><Hourglass className="size-5" aria-hidden />{t("reportedTitle")}</p>
        <p className="mt-1 text-sm text-muted">{t("reportedBody", { time: zonedTime(d.deadlineAt, tz), day: zonedDay(d.deadlineAt, tz, { day: "2-digit", month: "2-digit" }) })}</p>
      </section>
    );
  }
  return (
    <section className="space-y-4 rounded-xl border-2 border-foreground bg-white p-4" aria-labelledby="pix-title">
      <div>
        <h2 id="pix-title" className="text-lg font-bold">{t("title", { amount: formatBRL(d.amountCents) })}</h2>
        {left !== null && <p className="text-sm" aria-live="off">{t("deadline", { left: mmss(left), time: zonedTime(d.deadlineAt, tz) })}</p>}
      </div>
      {/* policy BEFORE the QR (PRD AC20) */}
      <div className="rounded-lg bg-ground p-3 text-sm">
        <p className="font-semibold">{t("policyTitle")}</p>
        <p className="mt-1">{d.policyText || t("policyDefault", { hours: d.refundMinNoticeH })}</p>
      </div>
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element -- data: URL generated locally
        <img src={qr} alt={t("qrAlt")} width={240} height={240} className="mx-auto" />
      ) : (
        <Skeleton className="mx-auto size-60" />
      )}
      <div>
        <label htmlFor="pix-code" className="mb-1 block text-sm font-semibold">{t("copyPaste")}</label>
        <textarea id="pix-code" readOnly value={d.brCode ?? ""} rows={3} className="w-full resize-none break-all rounded-lg border border-border bg-ground p-2 font-mono text-xs" />
        <button type="button" onClick={copy} className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-foreground bg-white font-semibold focus-visible:outline-2 focus-visible:outline-primary">
          <Copy className="size-4" aria-hidden />{copied ? t("copied") : t("copy")}
        </button>
        <p className="sr-only" aria-live="polite">{copied ? t("copied") : ""}</p>
      </div>
      {failure && <Notice>{failure}</Notice>}
      <BrandButton brand={booking.organization.color} type="button" onClick={paid} disabled={busy}>
        {busy && <Spinner />}{t("paid")}
      </BrandButton>
      <p className="text-xs text-muted">{t("paidHint")}</p>
    </section>
  );
}

export default function BookingPage({ token }: { token: string }) {
  const t = useTranslations("PublicBooking");
  const isNew = useSearchParams().get("novo") === "1";
  const [booking, setBooking] = useState<PublicBooking | null>(null);
  const [state, setState] = useState<"loading" | "error" | "notfound" | "ok">("loading");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [days, setDays] = useState<string[]>([]);
  const [daysState, setDaysState] = useState<"loading" | "error" | "ok">("loading");
  const [date, setDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsState, setSlotsState] = useState<"idle" | "loading" | "error" | "ok">("idle");
  const [newStart, setNewStart] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBooking(await fetchBooking(token));
      setState("ok");
    } catch (err) {
      setState(errorCode(err) === "404" ? "notfound" : "error");
    }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const fail = (err: unknown) => {
    const code = errorCode(err);
    setFailure(code === "TOO_LATE" ? t("errors.tooLate") : code === "SLOT_TAKEN" ? t("errors.slotTaken") : code === "RATE_LIMITED" ? t("errors.rateLimited") : t("errors.generic"));
  };

  const cancel = async () => {
    setBusy(true);
    setFailure(null);
    try {
      setBooking(await cancelBooking(token));
      setConfirmCancel(false);
    } catch (err) {
      fail(err);
      setConfirmCancel(false);
    } finally {
      setBusy(false);
    }
  };

  const loadSlots = async (d: string) => {
    setSlotsState("loading");
    try {
      setSlots(await fetchRescheduleSlots(token, d));
      setSlotsState("ok");
    } catch {
      setSlotsState("error");
    }
  };
  const startMove = async () => {
    setMoving(true);
    setFailure(null);
    setDaysState("loading");
    try {
      const list = await fetchRescheduleDays(token);
      setDays(list);
      setDaysState("ok");
      if (list[0]) { setDate(list[0]); void loadSlots(list[0]); }
    } catch {
      setDaysState("error");
    }
  };
  const move = async () => {
    if (!newStart) return;
    setBusy(true);
    setFailure(null);
    try {
      setBooking(await rescheduleBooking(token, newStart));
      setMoving(false);
      setNewStart(null);
    } catch (err) {
      fail(err);
      if (date) void loadSlots(date);
    } finally {
      setBusy(false);
    }
  };

  if (state === "notfound") return <NotFound />;
  if (!booking) {
    return (
      <div className="min-h-dvh bg-ground" aria-busy="true">
        <div className="h-24 bg-border" />
        <div className="mx-auto max-w-md space-y-3 p-4"><Skeleton className="h-40 w-full rounded-xl" /></div>
        {state === "error" && <div className="mx-auto max-w-md px-4"><Notice kind="network">{t("errors.load")} <RetryLink onClick={load} /></Notice></div>}
      </div>
    );
  }

  const tz = booking.organization.timezone;
  const d = booking.deposit;
  const pending = booking.status === "aguardando_sinal";
  const expired = booking.status === "cancelado" && d?.status === "expirado";
  const title = pending ? t("booking.pendingTitle")
    : booking.status === "cancelado" ? (expired ? t("booking.expiredTitle") : t("booking.cancelledTitle"))
    : booking.status === "realizado" ? t("booking.doneTitle")
    : booking.status === "faltou" ? t("booking.noShowTitle")
    : isNew ? t("booking.newTitle") : t("booking.confirmedTitle");
  const price = booking.service?.price;
  const active = ["agendado", "confirmado", "aguardando_sinal"].includes(booking.status);

  return (
    <BrandShell brand={booking.organization}>
      <div className="space-y-4">
        <section className="rounded-xl border border-border bg-white p-4" aria-live="polite">
          <p className="flex items-center gap-2 text-lg font-bold"><CalendarCheck className="size-5" aria-hidden />{title}</p>
          {expired && <p className="mt-1 text-sm text-muted">{t("booking.expiredBody")}</p>}
          <dl className="mt-3 space-y-1 text-sm">
            {booking.service && <div className="flex justify-between gap-3"><dt className="text-muted">{t("booking.service")}</dt><dd className="text-right font-semibold">{booking.service.name}</dd></div>}
            <div className="flex justify-between gap-3"><dt className="text-muted">{t("booking.professional")}</dt><dd className="text-right font-semibold">{booking.professional.name}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">{t("booking.when")}</dt><dd className="text-right font-semibold first-letter:uppercase">{zonedDay(booking.start, tz)} · {zonedTime(booking.start, tz)}</dd></div>
            {price != null && <div className="flex justify-between gap-3"><dt className="text-muted">{t("booking.price")}</dt><dd className="text-right font-semibold">{formatPrice(price)}</dd></div>}
            {d && ["pago", "retido", "devolvido"].includes(d.status) && (
              <div className="flex justify-between gap-3"><dt className="text-muted">{t("booking.deposit")}</dt><dd className="text-right font-semibold">{formatBRL(d.amountCents)} · {t(`depositStatus.${d.status}`)}</dd></div>
            )}
          </dl>
          {isNew && active && <p className="mt-3 rounded-lg bg-ground p-3 text-sm">{t("booking.saveLink")}</p>}
        </section>

        {failure && <Notice>{failure}</Notice>}
        {pending && d && <PixBlock token={token} booking={booking} onReported={setBooking} onExpired={load} />}

        {expired && (
          <Link href={`/agendar/${encodeURIComponent(booking.slug)}`} className="flex min-h-12 items-center justify-center rounded-xl border border-foreground bg-white font-semibold focus-visible:outline-2 focus-visible:outline-primary">
            {t("booking.bookAgain")}
          </Link>
        )}

        {active && booking.canChange && !moving && (
          <div className="grid gap-2">
            {booking.service && (
              <button type="button" onClick={startMove} className="min-h-12 rounded-xl border border-foreground bg-white font-semibold focus-visible:outline-2 focus-visible:outline-primary">{t("booking.reschedule")}</button>
            )}
            <button type="button" onClick={() => setConfirmCancel(true)} className="min-h-12 rounded-xl border border-danger bg-white font-semibold text-danger focus-visible:outline-2 focus-visible:outline-primary">{t("booking.cancel")}</button>
            <p className="text-xs text-muted">{t("booking.changeUntil", { hours: booking.cancelMinNoticeH })}</p>
          </div>
        )}
        {active && !booking.canChange && <p className="text-sm text-muted">{t("booking.tooLateHint")}</p>}

        {moving && (
          <section className="space-y-4 rounded-xl border border-border bg-white p-4">
            <h2 className="font-bold">{t("booking.rescheduleTitle")}</h2>
            <TimePicker
              timeZone={tz} days={days} daysState={daysState} slots={slots} slotsState={slotsState} date={date} start={newStart}
              onDate={(x) => { setDate(x); setNewStart(null); void loadSlots(x); }}
              onStart={(s) => setNewStart(s.start)}
              onRetry={() => (daysState === "error" ? startMove() : date && loadSlots(date))}
            />
            <BrandButton brand={booking.organization.color} type="button" onClick={move} disabled={!newStart || busy}>
              {busy && <Spinner />}{t("booking.confirmMove")}
            </BrandButton>
            <button type="button" onClick={() => setMoving(false)} className="min-h-12 w-full rounded-xl font-semibold underline">{t("booking.keep")}</button>
          </section>
        )}
      </div>

      <AlertDialog open={confirmCancel} onOpenChange={(o) => { if (!busy) setConfirmCancel(o); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("booking.cancelTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {d?.status === "pago"
                ? t("booking.cancelDepositBody", { hours: d.refundMinNoticeH, amount: formatBRL(d.amountCents) })
                : t("booking.cancelBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("booking.keep")}</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(e) => { e.preventDefault(); void cancel(); }} className="bg-danger text-white hover:bg-danger/90">
              {busy && <Spinner />}{t("booking.cancelConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </BrandShell>
  );
}
