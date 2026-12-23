"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Copy, ExternalLink, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useLoad } from "@/hooks/useLoad";
import { apiErrorCode } from "@/services/authService";
import {
  fetchBookingMetrics, fetchBookingSettings, fetchDepositReport, saveBookingSettings,
  type BookingMetrics, type BookingSettingsPatch, type BookingSettingsView, type DepositReport, type PixKeyType,
} from "@/services/bookingSettingsService";
import { useUserStore } from "@/store/userStore";
import { formatBRL } from "@/lib/booking-format";
import PendingDeposits from "@/components/booking/PendingDeposits";
import { cn } from "@/lib/utils";

const card = "rounded-xl border border-border bg-white p-4";
const PIX_TYPES: PixKeyType[] = ["evp", "cpf", "cnpj", "email", "phone"];
const KNOWN_ERRORS = ["INVALID_SLUG", "SLUG_TAKEN", "INVALID_PIX_KEY", "INVALID_PIX_MERCHANT", "DEPOSIT_NEEDS_PIX", "INVALID_DEPOSIT_VALUE"];

function NumberField({ id, label, hint, value, onChange, min, max, disabled }: {
  id: string; label: string; hint?: string; value: number; onChange: (n: number) => void; min: number; max: number; disabled: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" inputMode="numeric" min={min} max={max} value={Number.isFinite(value) ? value : ""} disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.valueAsNumber)} />
      {hint && <p id={`${id}-hint`} className="text-[13px] text-muted">{hint}</p>}
    </div>
  );
}

function SettingsForm({ data, isAdmin, onSaved }: { data: BookingSettingsView; isAdmin: boolean; onSaved: (d: BookingSettingsView) => void }) {
  const t = useTranslations("OnlineBooking");
  const [slug, setSlug] = useState(data.slug);
  const [b, setB] = useState(data.booking);
  const [d, setD] = useState(data.deposit);
  const [pix, setPix] = useState(data.pix ?? { keyType: "evp" as PixKeyType, key: "", merchantName: "", city: "" });
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const ro = !isAdmin;
  // fixed deposit is edited in reais, stored in cents
  const [fixedReais, setFixedReais] = useState(d.kind === "fixed" && d.value ? (d.value / 100).toFixed(2).replace(".", ",") : "");

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFailure(null);
    const value = d.kind === "fixed" ? Math.round(Number(fixedReais.replace(/\./g, "").replace(",", ".")) * 100) : d.value;
    const patch: BookingSettingsPatch = {
      ...b,
      color: b.color || null,
      logoUrl: b.logoUrl?.trim() || null,
      description: b.description?.trim() || null,
      ...(slug !== data.slug && { slug: slug.trim().toLowerCase() }),
      deposit: { ...d, value: Number.isFinite(value) && value > 0 ? value : 1, policyText: d.policyText?.trim() || null },
      ...(pix.key.trim() && { pix: { ...pix, key: pix.key.trim(), merchantName: pix.merchantName.trim(), city: pix.city.trim() } }),
    };
    setSaving(true);
    try {
      onSaved(await saveBookingSettings(patch));
      toast.success(t("saved"));
    } catch (err) {
      const code = apiErrorCode(err);
      setFailure(code && KNOWN_ERRORS.includes(code) ? t(`errors.${code}`) : t("errors.generic"));
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(data.link);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  return (
    <form onSubmit={save} noValidate className="space-y-6">
      {ro && <p className={cn(card, "text-sm text-muted")}>{t("readOnly")}</p>}
      {failure && <p role="alert" className="rounded-lg border border-danger/30 bg-danger-tint p-3 text-sm text-danger">{failure}</p>}

      <section className={cn(card, "space-y-4")} aria-labelledby="ob-link">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="ob-link" className="text-[15px] font-bold text-foreground">{t("link.title")}</h3>
          <Pill tone={data.booking.publicEnabled ? "ok" : "off"}>{data.booking.publicEnabled ? t("link.on") : t("link.off")}</Pill>
        </div>
        <Switch checked={b.publicEnabled} disabled={ro} onCheckedChange={(v) => setB({ ...b, publicEnabled: v })} label={t("link.enable")} />
        <div className="space-y-1.5">
          <Label htmlFor="ob-slug">{t("link.slug")}</Label>
          <Input id="ob-slug" value={slug} disabled={ro} maxLength={40} aria-describedby="ob-slug-hint" onChange={(e) => setSlug(e.target.value)} />
          <p id="ob-slug-hint" className="text-[13px] text-muted">{data.slugValid ? t("link.slugHint") : t("link.slugInvalid")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-ground p-3 text-sm">
          <code className="min-w-0 break-all">{data.link}</code>
          <Button type="button" size="sm" variant="outline" onClick={copy}><Copy className="mr-1.5 size-4" aria-hidden />{t("copy")}</Button>
          {data.booking.publicEnabled && (
            <Button asChild size="sm" variant="ghost">
              <a href={data.link} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-1.5 size-4" aria-hidden />{t("open")}</a>
            </Button>
          )}
        </div>
        <p className="text-[13px] text-muted">{t("link.visibilityHint")} <Link className="underline" href="/dashboard/services">{t("link.services")}</Link> · <Link className="underline" href="/dashboard/professionals">{t("link.professionals")}</Link></p>
      </section>

      <section className={cn(card, "space-y-4")} aria-labelledby="ob-id">
        <h3 id="ob-id" className="text-[15px] font-bold text-foreground">{t("identity.title")}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ob-color">{t("identity.color")}</Label>
            <div className="flex gap-2">
              <input type="color" aria-label={t("identity.color")} value={b.color || "#0F766E"} disabled={ro} onChange={(e) => setB({ ...b, color: e.target.value.toUpperCase() })} className="h-10 w-12 rounded border border-input-border" />
              <Input id="ob-color" value={b.color ?? ""} disabled={ro} placeholder="#0F766E" maxLength={7} onChange={(e) => setB({ ...b, color: e.target.value })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ob-logo">{t("identity.logo")}</Label>
            <Input id="ob-logo" type="url" value={b.logoUrl ?? ""} disabled={ro} placeholder={"https://"} aria-describedby="ob-logo-hint" onChange={(e) => setB({ ...b, logoUrl: e.target.value })} />
            <p id="ob-logo-hint" className="text-[13px] text-muted">{t("identity.logoHint")}</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ob-desc">{t("identity.description")}</Label>
          <textarea id="ob-desc" rows={2} maxLength={300} value={b.description ?? ""} disabled={ro} onChange={(e) => setB({ ...b, description: e.target.value })}
            className="w-full rounded-lg border border-input-border p-2 text-sm focus-visible:outline-2 focus-visible:outline-primary" />
        </div>
      </section>

      <section className={cn(card, "space-y-4")} aria-labelledby="ob-rules">
        <h3 id="ob-rules" className="text-[15px] font-bold text-foreground">{t("rules.title")}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField id="ob-min" label={t("rules.minNotice")} hint={t("rules.minNoticeHint")} value={b.minNoticeMin} min={0} max={10080} disabled={ro} onChange={(n) => setB({ ...b, minNoticeMin: n })} />
          <NumberField id="ob-max" label={t("rules.maxDays")} value={b.maxDays} min={1} max={90} disabled={ro} onChange={(n) => setB({ ...b, maxDays: n })} />
          <NumberField id="ob-buffer" label={t("rules.buffer")} value={b.bufferMin} min={0} max={120} disabled={ro} onChange={(n) => setB({ ...b, bufferMin: n })} />
          <NumberField id="ob-cancel" label={t("rules.cancelNotice")} hint={t("rules.cancelNoticeHint")} value={b.cancelMinNoticeH} min={0} max={168} disabled={ro} onChange={(n) => setB({ ...b, cancelMinNoticeH: n })} />
        </div>
      </section>

      <section className={cn(card, "space-y-4")} aria-labelledby="ob-dep">
        <h3 id="ob-dep" className="text-[15px] font-bold text-foreground">{t("deposit.title")}</h3>
        <p className="text-[13px] text-muted">{t("deposit.optional")}</p>
        <Switch checked={d.enabled} disabled={ro} onCheckedChange={(v) => setD({ ...d, enabled: v })} label={t("deposit.enable")} />
        {d.enabled && (
          <>
            <fieldset className="flex flex-wrap gap-4 text-sm" disabled={ro}>
              <legend className="mb-1.5 text-sm font-medium">{t("deposit.kind")}</legend>
              {(["fixed", "percent"] as const).map((k) => (
                <label key={k} className="flex min-h-11 items-center gap-2">
                  <input type="radio" name="ob-kind" checked={d.kind === k} onChange={() => setD({ ...d, kind: k, value: k === "percent" ? Math.min(Math.max(d.value, 1), 100) : d.value })} />
                  {t(`deposit.${k}`)}
                </label>
              ))}
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              {d.kind === "fixed" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="ob-amount">{t("deposit.amount")}</Label>
                  <Input id="ob-amount" inputMode="decimal" placeholder="20,00" value={fixedReais} disabled={ro} onChange={(e) => setFixedReais(e.target.value.replace(/[^\d,.]/g, ""))} />
                </div>
              ) : (
                <NumberField id="ob-pct" label={t("deposit.percent")} value={d.value} min={1} max={100} disabled={ro} onChange={(n) => setD({ ...d, value: n })} />
              )}
              <NumberField id="ob-deadline" label={t("deposit.deadline")} value={d.deadlineMin} min={5} max={1440} disabled={ro} onChange={(n) => setD({ ...d, deadlineMin: n })} />
              <NumberField id="ob-refund" label={t("deposit.refundNotice")} hint={t("deposit.refundNoticeHint")} value={d.refundMinNoticeH} min={0} max={720} disabled={ro} onChange={(n) => setD({ ...d, refundMinNoticeH: n })} />
            </div>
            <Switch checked={d.onlyNewClients} disabled={ro} onCheckedChange={(v) => setD({ ...d, onlyNewClients: v })} label={t("deposit.onlyNew")} />
            <div className="space-y-1.5">
              <Label htmlFor="ob-policy">{t("deposit.policy")}</Label>
              <textarea id="ob-policy" rows={3} maxLength={1000} value={d.policyText ?? ""} disabled={ro} aria-describedby="ob-policy-hint" onChange={(e) => setD({ ...d, policyText: e.target.value })}
                className="w-full rounded-lg border border-input-border p-2 text-sm focus-visible:outline-2 focus-visible:outline-primary" />
              <p id="ob-policy-hint" className="text-[13px] text-muted">{t("deposit.policyHint")}</p>
            </div>
            <p className="text-[13px] text-muted">{t("deposit.overridesHint")}</p>
          </>
        )}
        <div className="space-y-3 border-t border-border pt-4">
          <h4 className="text-sm font-semibold">{t("pix.title")}</h4>
          <p className="text-[13px] text-muted">{t("pix.hint")}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ob-pix-type">{t("pix.keyType")}</Label>
              <select id="ob-pix-type" value={pix.keyType} disabled={ro} onChange={(e) => setPix({ ...pix, keyType: e.target.value as PixKeyType })}
                className="h-10 w-full rounded-lg border border-input-border bg-white px-3 text-sm">
                {PIX_TYPES.map((k) => <option key={k} value={k}>{t(`pix.types.${k}`)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ob-pix-key">{t("pix.key")}</Label>
              <Input id="ob-pix-key" value={pix.key} disabled={ro} maxLength={77} autoComplete="off" onChange={(e) => setPix({ ...pix, key: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ob-pix-name">{t("pix.merchantName")}</Label>
              <Input id="ob-pix-name" value={pix.merchantName} disabled={ro} maxLength={60} onChange={(e) => setPix({ ...pix, merchantName: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ob-pix-city">{t("pix.city")}</Label>
              <Input id="ob-pix-city" value={pix.city} disabled={ro} maxLength={40} onChange={(e) => setPix({ ...pix, city: e.target.value })} />
            </div>
          </div>
        </div>
      </section>

      {isAdmin && (
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}{saving ? t("saving") : t("save")}
        </Button>
      )}
    </form>
  );
}

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function ReportSection() {
  const t = useTranslations("OnlineBooking.report");
  const now = new Date();
  const [from, setFrom] = useState(isoDay(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(isoDay(now));
  const fetcher = useCallback(async () => {
    const [report, metrics] = await Promise.all([fetchDepositReport(from, to), fetchBookingMetrics(from, to)]);
    return { report, metrics } as { report: DepositReport; metrics: BookingMetrics } | null;
  }, [from, to]);
  const { data, status, load } = useLoad(fetcher, null);
  const pct = (r: number | null) => (r === null ? "—" : `${Math.round(r * 100)}%`);

  return (
    <section className={cn(card, "space-y-4")} aria-labelledby="ob-report">
      <h3 id="ob-report" className="text-[15px] font-bold text-foreground">{t("title")}</h3>
      <div className="flex flex-wrap gap-3">
        <div className="space-y-1.5"><Label htmlFor="ob-from">{t("from")}</Label><Input id="ob-from" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="ob-to">{t("to")}</Label><Input id="ob-to" type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} /></div>
      </div>
      {status === "loading" && <Skeleton className="h-32 w-full rounded-xl" />}
      {status === "error" && <ErrorState title={t("loadError")} retryLabel={t("retry")} onRetry={() => load()} />}
      {status === "ok" && data && (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            {([["received", data.report.receivedCents, data.report.receivedCount], ["retained", data.report.retainedCents, data.report.retainedCount], ["refunded", data.report.refundedCents, data.report.refundedCount]] as const).map(([k, cents, n]) => (
              <div key={k} className="rounded-lg bg-ground p-3">
                <dt className="text-[13px] text-muted">{t(k)}</dt>
                <dd className="text-lg font-bold text-foreground">{formatBRL(cents)}</dd>
                <dd className="text-[13px] text-muted">{t("count", { n })}</dd>
              </div>
            ))}
          </dl>
          <h4 className="text-sm font-semibold">{t("metricsTitle")}</h4>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-lg bg-ground p-3">
              <dt className="text-[13px] text-muted">{t("bySource")}</dt>
              <dd>{t("sourcePanel")}: <strong>{data.metrics.bySource.agenda}</strong> · {t("sourceLink")}: <strong>{data.metrics.bySource.link_publico}</strong> · {t("sourceBot")}: <strong>{data.metrics.bySource.whatsapp}</strong></dd>
            </div>
            <div className="rounded-lg bg-ground p-3">
              <dt className="text-[13px] text-muted">{t("noShow")}</dt>
              <dd>{t("withDeposit")}: <strong>{pct(data.metrics.noShow.withDepositRate)}</strong> · {t("withoutDeposit")}: <strong>{pct(data.metrics.noShow.withoutDepositRate)}</strong></dd>
            </div>
            <div className="rounded-lg bg-ground p-3">
              <dt className="text-[13px] text-muted">{t("timeToPay")}</dt>
              <dd><strong>{data.metrics.medianMinutesToPay === null ? "—" : t("minutes", { n: data.metrics.medianMinutesToPay })}</strong></dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}

export default function OnlineBookingPage() {
  const t = useTranslations("OnlineBooking");
  const isAdmin = useUserStore((s) => s.user?.orgRole) === "admin";
  const settings = useLoad<BookingSettingsView | null>(fetchBookingSettings, null);
  const header = <PageHeader title={t("title")} description={t("subtitle")} />;

  if (settings.status === "error") return <div className="space-y-6">{header}<ErrorState title={t("loadError")} retryLabel={t("retry")} onRetry={() => settings.load()} /></div>;
  if (!settings.data) return <div className="space-y-6" aria-busy="true">{header}<Skeleton className="h-64 w-full rounded-xl" /></div>;
  return (
    <div className="space-y-6">
      {header}
      <PendingDeposits />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* key: re-seed the form state from what the server saved */}
        <SettingsForm key={JSON.stringify(settings.data)} data={settings.data} isAdmin={isAdmin} onSaved={settings.setData} />
        <ReportSection />
      </div>
    </div>
  );
}
