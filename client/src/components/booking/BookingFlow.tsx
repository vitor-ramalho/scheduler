"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Clock, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { Notice, Spinner, focusField } from "@/components/public/form-bits";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatPrice, isMobileBR, maskPhoneBR, zonedDay, zonedTime } from "@/lib/booking-format";
import {
  createBooking, errorCode, fetchDays, fetchProfile, fetchSlots,
  type PublicProfile, type PublicService, type Slot,
} from "@/services/publicBookingService";
import { BrandButton, BrandShell, Choice } from "./brand-shell";

type Step = "service" | "professional" | "time" | "details";
const ANY = "any";

/** Day chips + time grid. Shared by booking and rescheduling. */
export function TimePicker({
  timeZone, days, daysState, slots, slotsState, date, start, onDate, onStart, onRetry,
}: {
  timeZone: string;
  days: string[];
  daysState: "loading" | "error" | "ok";
  slots: Slot[];
  slotsState: "idle" | "loading" | "error" | "ok";
  date: string | null;
  start: string | null;
  onDate: (d: string) => void;
  onStart: (s: Slot) => void;
  onRetry: () => void;
}) {
  const t = useTranslations("PublicBooking");
  if (daysState === "loading") return <Skeleton className="h-24 w-full rounded-xl" />;
  if (daysState === "error") return <Notice>{t("errors.load")} <RetryLink onClick={onRetry} /></Notice>;
  if (days.length === 0) return <p className="rounded-xl border border-border bg-white p-4 text-sm text-muted">{t("time.noDays")}</p>;
  return (
    <div className="space-y-4">
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold">{t("time.day")}</legend>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === date}
              onClick={() => onDate(d)}
              className={cn(
                "flex min-h-14 min-w-16 shrink-0 flex-col items-center justify-center rounded-xl border bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary",
                d === date ? "border-foreground ring-2 ring-foreground" : "border-border",
              )}
            >
              <span className="capitalize text-muted">{zonedDay(d, timeZone, { weekday: "short" }).replace(".", "")}</span>
              <span className="font-bold">{zonedDay(d, timeZone, { day: "2-digit", month: "2-digit" })}</span>
            </button>
          ))}
        </div>
      </fieldset>
      {date && (
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-semibold first-letter:uppercase">{zonedDay(date, timeZone)}</legend>
          {slotsState === "loading" && <Skeleton className="h-32 w-full rounded-xl" />}
          {slotsState === "error" && <Notice>{t("errors.load")} <RetryLink onClick={onRetry} /></Notice>}
          {slotsState === "ok" && slots.length === 0 && <p className="text-sm text-muted">{t("time.noSlots")}</p>}
          {slotsState === "ok" && slots.length > 0 && (
            <div className="grid grid-cols-4 gap-2">
              {slots.map((s) => (
                <button
                  key={s.start}
                  type="button"
                  aria-pressed={s.start === start}
                  onClick={() => onStart(s)}
                  className={cn(
                    "min-h-12 rounded-xl border bg-white text-base font-semibold focus-visible:outline-2 focus-visible:outline-primary",
                    s.start === start ? "border-foreground ring-2 ring-foreground" : "border-border",
                  )}
                >
                  {zonedTime(s.start, timeZone)}
                </button>
              ))}
            </div>
          )}
        </fieldset>
      )}
    </div>
  );
}

export function RetryLink({ onClick }: { onClick: () => void }) {
  const t = useTranslations("PublicBooking");
  return <button type="button" onClick={onClick} className="inline-flex min-h-12 items-center font-semibold underline">{t("retry")}</button>;
}

export function NotFound() {
  const t = useTranslations("PublicBooking");
  return (
    <div className="flex min-h-dvh items-center justify-center bg-ground p-6 text-center">
      <div className="max-w-sm">
        <h1 className="text-xl font-bold">{t("notFound.title")}</h1>
        <p className="mt-2 text-muted">{t("notFound.body")}</p>
        <p className="mt-2 text-muted">{t("notFound.hint")}</p>
        <Link href="/" className="mt-6 inline-flex min-h-12 items-center justify-center rounded-xl border border-border bg-white px-5 font-semibold focus-visible:outline-2 focus-visible:outline-primary">
          {t("notFound.home")}
        </Link>
      </div>
    </div>
  );
}

export default function BookingFlow({ slug }: { slug: string }) {
  const t = useTranslations("PublicBooking");
  const router = useRouter();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [state, setState] = useState<"loading" | "error" | "notfound" | "ok">("loading");
  const [step, setStep] = useState<Step>("service");
  const [service, setService] = useState<PublicService | null>(null);
  const [professionalId, setProfessionalId] = useState<string>(ANY);
  const [days, setDays] = useState<string[]>([]);
  const [daysState, setDaysState] = useState<"loading" | "error" | "ok">("loading");
  const [date, setDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsState, setSlotsState] = useState<"idle" | "loading" | "error" | "ok">("idle");
  const [slot, setSlot] = useState<Slot | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot
  const [errors, setErrors] = useState<{ name?: string; phone?: string; email?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const loadProfile = useCallback(async () => {
    setState("loading");
    try {
      setProfile(await fetchProfile(slug));
      setState("ok");
    } catch (err) {
      setState(errorCode(err) === "404" ? "notfound" : "error");
    }
  }, [slug]);
  useEffect(() => { void loadProfile(); }, [loadProfile]);

  const loadSlots = useCallback(async (d: string, svc = service, pro = professionalId) => {
    if (!svc) return;
    setSlotsState("loading");
    try {
      setSlots(await fetchSlots(slug, svc.id, pro, d));
      setSlotsState("ok");
    } catch {
      setSlotsState("error");
    }
  }, [slug, service, professionalId]);

  const loadDays = useCallback(async (svc: PublicService, pro: string) => {
    setDaysState("loading");
    setDate(null);
    setSlot(null);
    setSlotsState("idle");
    try {
      const list = await fetchDays(slug, svc.id, pro);
      setDays(list);
      setDaysState("ok");
      if (list[0]) {
        setDate(list[0]);
        void loadSlots(list[0], svc, pro);
      }
    } catch {
      setDaysState("error");
    }
  }, [slug, loadSlots]);

  const pickService = (s: PublicService) => {
    setService(s);
    setFailure(null);
    if (s.professionals.length > 1) return setStep("professional");
    const pro = s.professionals[0]?.id ?? ANY;
    setProfessionalId(pro);
    setStep("time");
    void loadDays(s, pro);
  };
  const pickProfessional = (id: string) => {
    setProfessionalId(id);
    setStep("time");
    if (service) void loadDays(service, id);
  };

  const proName = useMemo(() => {
    if (!service || !slot) return "";
    return service.professionals.find((p) => p.id === slot.professionalId)?.name ?? "";
  }, [service, slot]);

  const back = () => {
    setFailure(null);
    if (step === "details") return setStep("time");
    if (step === "time") return setStep(service && service.professionals.length > 1 ? "professional" : "service");
    if (step === "professional") return setStep("service");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!service || !slot) return;
    const next = {
      name: name.trim().length >= 2 ? undefined : t("errors.name"),
      phone: isMobileBR(phone) ? undefined : t("errors.phone"),
      email: !email.trim() || /^\S+@\S+\.\S+$/.test(email.trim()) ? undefined : t("errors.email"),
    };
    setErrors(next);
    setFailure(null);
    if (next.name || next.phone || next.email) return focusField(next.name ? "pb-name" : next.phone ? "pb-phone" : "pb-email");
    setSending(true);
    try {
      const res = await createBooking(slug, {
        serviceId: service.id,
        professionalId: slot.professionalId,
        start: slot.start,
        name: name.trim(),
        phone,
        ...(email.trim() && { email: email.trim() }),
        consent,
        website,
      });
      router.push(`/agendar/${encodeURIComponent(slug)}/r/${encodeURIComponent(res.token)}?novo=1`);
    } catch (err) {
      const code = errorCode(err);
      setSending(false);
      if (code === "SLOT_TAKEN") {
        setFailure(t("errors.slotTaken"));
        setSlot(null);
        setStep("time");
        if (date) void loadSlots(date);
      } else if (code === "INVALID_PHONE") {
        setErrors((x) => ({ ...x, phone: t("errors.phone") }));
        focusField("pb-phone");
      } else {
        setFailure(
          code === "DUPLICATE_BOOKING" ? t("errors.duplicate")
            : code === "RATE_LIMITED" ? t("errors.rateLimited")
            : code === "NETWORK" ? t("errors.network")
            : t("errors.generic"),
        );
      }
    }
  };

  if (state === "notfound") return <NotFound />;
  if (state === "loading" || !profile) {
    return (
      <div className="min-h-dvh bg-ground" aria-busy="true">
        <div className="h-24 bg-border" />
        <div className="mx-auto max-w-md space-y-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
        {state === "error" && <div className="mx-auto max-w-md px-4"><Notice kind="network">{t("errors.load")} <RetryLink onClick={loadProfile} /></Notice></div>}
      </div>
    );
  }

  const tz = profile.timezone;
  const stepNo = { service: 1, professional: 2, time: 3, details: 4 }[step];

  return (
    <BrandShell brand={profile}>
      {profile.description && step === "service" && <p className="mb-4 text-muted">{profile.description}</p>}
      <div className="mb-4 flex items-center gap-3">
        {step !== "service" && (
          <button type="button" onClick={back} className="flex size-12 items-center justify-center rounded-full border border-border bg-white focus-visible:outline-2 focus-visible:outline-primary" aria-label={t("back")}>
            <ArrowLeft className="size-5" aria-hidden />
          </button>
        )}
        <div>
          <p className="text-sm text-muted">{t("stepOf", { step: stepNo, total: 4 })}</p>
          <h2 className="text-lg font-bold">{t(`steps.${step}`)}</h2>
        </div>
      </div>
      {failure && <Notice>{failure}</Notice>}

      {step === "service" && (
        profile.services.length === 0
          ? <p className="rounded-xl border border-border bg-white p-4 text-muted">{t("service.empty")}</p>
          : <ul className="space-y-2">
              {profile.services.map((s) => (
                <li key={s.id}>
                  <Choice onClick={() => pickService(s)}>
                    <span>
                      <span className="block font-semibold">{s.name}</span>
                      <span className="flex items-center gap-1 text-sm text-muted"><Clock className="size-3.5" aria-hidden />{t("minutes", { n: s.durationMin })}</span>
                    </span>
                    {s.price !== null && <span className="shrink-0 font-semibold">{formatPrice(s.price)}</span>}
                  </Choice>
                </li>
              ))}
            </ul>
      )}

      {step === "professional" && service && (
        <ul className="space-y-2">
          <li><Choice onClick={() => pickProfessional(ANY)}><span className="font-semibold">{t("professional.any")}</span></Choice></li>
          {service.professionals.map((p) => (
            <li key={p.id}><Choice onClick={() => pickProfessional(p.id)}><span className="font-semibold">{p.name}</span></Choice></li>
          ))}
        </ul>
      )}

      {step === "time" && service && (
        <div className="space-y-5">
          <TimePicker
            timeZone={tz}
            days={days}
            daysState={daysState}
            slots={slots}
            slotsState={slotsState}
            date={date}
            start={slot?.start ?? null}
            onDate={(d) => { setDate(d); setSlot(null); void loadSlots(d); }}
            onStart={(s) => { setSlot(s); setFailure(null); setStep("details"); }}
            onRetry={() => (daysState === "error" ? loadDays(service, professionalId) : date && loadSlots(date))}
          />
        </div>
      )}

      {step === "details" && service && slot && (
        <form onSubmit={submit} noValidate className="space-y-4">
          <div className="rounded-xl border border-border bg-white p-4 text-sm">
            <p className="font-semibold">{service.name}{proName && ` · ${proName}`}</p>
            <p className="text-muted first-letter:uppercase">{zonedDay(slot.start, tz)} · {zonedTime(slot.start, tz)}</p>
          </div>
          <div>
            <Label htmlFor="pb-name" className="mb-1.5 block">{t("details.name")}</Label>
            <Input id="pb-name" className={cn("h-12 text-base", errors.name && "border-danger")} autoComplete="name" value={name}
              aria-invalid={!!errors.name} aria-describedby={errors.name ? "pb-name-err" : undefined} onChange={(e) => setName(e.target.value)} maxLength={80} />
            {errors.name && <p id="pb-name-err" className="mt-1 text-sm text-danger">{errors.name}</p>}
          </div>
          <div>
            <Label htmlFor="pb-phone" className="mb-1.5 block">{t("details.phone")}</Label>
            <Input id="pb-phone" className={cn("h-12 text-base", errors.phone && "border-danger")} type="tel" inputMode="numeric" autoComplete="tel-national"
              placeholder={t("details.phonePlaceholder")} value={phone} aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "pb-phone-err" : undefined}
              onChange={(e) => setPhone(maskPhoneBR(e.target.value))} />
            {errors.phone && <p id="pb-phone-err" className="mt-1 text-sm text-danger">{errors.phone}</p>}
          </div>
          <div>
            <Label htmlFor="pb-email" className="mb-1.5 block">{t("details.email")}</Label>
            <Input id="pb-email" className={cn("h-12 text-base", errors.email && "border-danger")} type="email" autoComplete="email" value={email}
              aria-invalid={!!errors.email} aria-describedby={errors.email ? "pb-email-err" : "pb-email-hint"} onChange={(e) => setEmail(e.target.value)} maxLength={120} />
            {errors.email ? <p id="pb-email-err" className="mt-1 text-sm text-danger">{errors.email}</p> : <p id="pb-email-hint" className="mt-1 text-sm text-muted">{t("details.emailHint")}</p>}
          </div>
          {/* honeypot: invisible to people and screen readers, bots fill it */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label htmlFor="pb-website">{t("details.website")}</label>
            <input id="pb-website" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
          <label htmlFor="pb-consent" className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-border bg-white p-3 text-sm">
            <input id="pb-consent" type="checkbox" className="mt-0.5 size-5 shrink-0 accent-foreground" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>{t("details.consent")}</span>
          </label>
          {profile.deposit && (
            <div className="flex gap-2 rounded-xl border border-border bg-white p-3 text-sm">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <div>
                <p className="font-semibold">{t("details.depositNotice")}</p>
                {profile.deposit.policyText && <p className="mt-1 text-muted">{profile.deposit.policyText}</p>}
              </div>
            </div>
          )}
          <p className="text-xs text-muted">{t("details.privacy")}</p>
          <BrandButton brand={profile.color} type="submit" disabled={sending}>
            {sending && <Spinner />}{sending ? t("details.sending") : t("details.confirm")}
          </BrandButton>
        </form>
      )}
    </BrandShell>
  );
}
