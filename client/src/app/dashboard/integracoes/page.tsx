'use client'

import { useState } from "react";
import { Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  fetchCaixaIntegration, fetchOsDeliveries, saveCaixaIntegration, testCaixaIntegration,
  type CaixaIntegration, type DeliveryStatus, type OsDeliveryRow,
} from "@/services/integrationService";
import { useUserStore } from "@/store/userStore";
import { useLoad } from "@/hooks/useLoad";
import { fmtDayMonthTime } from "@/utils/dateUtils";
import { cn } from "@/lib/utils";

const TONE: Record<DeliveryStatus, PillTone> = { pending: "warn", delivered: "ok", failed: "bad" };
const th = "h-10 bg-[#F9FBFB] px-4 text-xs font-semibold uppercase tracking-wide text-muted";
const td = "px-4 py-3";
const card = "rounded-xl border border-border bg-white p-4";

function Settings({ data, onSaved }: { data: CaixaIntegration; onSaved: (d: CaixaIntegration) => void }) {
  const t = useTranslations("IntegracaoCaixa");
  const [url, setUrl] = useState(data.caixaBaseUrl);
  const [key, setKey] = useState("");
  const [enabled, setEnabled] = useState(data.configured ? data.enabled : true);
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(data.loyaltyEnabled);
  const [errors, setErrors] = useState<{ url?: string; key?: string }>({});
  const [saving, setSaving] = useState(false);

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const e: typeof errors = {};
    if (!url.trim()) e.url = t("errors.url");
    if (!data.configured && !key.trim()) e.key = t("errors.key");
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      onSaved(await saveCaixaIntegration({ caixaBaseUrl: url.trim(), enabled, loyaltyEnabled, ...(key.trim() ? { key: key.trim() } : {}) }));
      setKey("");
      toast.success(t("toasts.saved"));
    } catch (err) {
      console.error("Error saving integration:", err);
      toast.error(t("toasts.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    try {
      const { ok } = await testCaixaIntegration();
      if (ok) toast.success(t("toasts.testOk"));
      else toast.error(t("toasts.testFail"));
    } catch (err) {
      console.error("Error testing integration:", err);
      toast.error(t("toasts.testFail"));
    }
  };

  return (
    <form onSubmit={save} noValidate className={cn(card, "space-y-4")}>
      <h3 className="text-[15px] font-bold text-foreground">{t("statusTitle")}</h3>
      <p className="text-sm text-muted">{data.configured ? t("configured", { hint: data.keyHint }) : t("notConfigured")}</p>
      <div className="space-y-2">
        <Label htmlFor="cx-url">{t("url")}</Label>
        <Input id="cx-url" value={url} aria-invalid={!!errors.url} aria-describedby={errors.url ? "cx-url-err" : "cx-url-help"}
          className={cn(errors.url && "border-danger")} onChange={(e) => setUrl(e.target.value)} />
        {errors.url ? <p id="cx-url-err" className="text-[13px] text-danger">{errors.url}</p> : <p id="cx-url-help" className="text-[13px] text-muted">{t("urlHelp")}</p>}
      </div>
      <div className="space-y-2">
        <Label htmlFor="cx-key">{t("key")}</Label>
        <Input id="cx-key" type="password" autoComplete="off" value={key} placeholder={data.configured ? t("keyKeep") : undefined}
          aria-invalid={!!errors.key} aria-describedby={errors.key ? "cx-key-err" : "cx-key-help"}
          className={cn(errors.key && "border-danger")} onChange={(e) => setKey(e.target.value)} />
        {errors.key ? <p id="cx-key-err" className="text-[13px] text-danger">{errors.key}</p> : <p id="cx-key-help" className="text-[13px] text-muted">{t("keyHelp")}</p>}
      </div>
      <div>
        <Switch checked={enabled} onCheckedChange={setEnabled} label={t("enabled")} />
        <p className="text-[13px] text-muted">{t("enabledHelp")}</p>
      </div>
      <div>
        <Switch checked={loyaltyEnabled} onCheckedChange={setLoyaltyEnabled} label={t("loyaltyEnabled")} />
        <p className="text-[13px] text-muted">{t("loyaltyEnabledHelp")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
          {saving ? t("saving") : t("save")}
        </Button>
        {data.configured && <Button type="button" variant="outline" onClick={test}>{t("test")}</Button>}
      </div>
      {data.configured && <p className="text-[13px] text-muted">{t("testNote")}</p>}
    </form>
  );
}

function Deliveries({ rows, status, onRetry }: { rows: OsDeliveryRow[]; status: "loading" | "error" | "ok"; onRetry: () => void }) {
  const t = useTranslations("IntegracaoCaixa");
  const locale = useLocale();
  return (
    <section aria-labelledby="cx-deliveries" className="min-w-0 space-y-3">
      <h3 id="cx-deliveries" className="text-[15px] font-bold text-foreground">{t("deliveries.title")}</h3>
      {status === "loading" && <Skeleton className="h-24 w-full rounded-xl" />}
      {status === "error" && <ErrorState title={t("deliveries.loadError")} retryLabel={t("retry")} onRetry={onRetry} />}
      {status === "ok" && rows.length === 0 && <p className={cn(card, "text-sm text-muted")}>{t("deliveries.empty")}</p>}
      {status === "ok" && rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-border bg-white">
          <Table className="min-w-[640px]">
            <TableHeader>
              <TableRow className="hover:bg-[#F9FBFB]">
                <TableHead className={th}>{t("deliveries.when")}</TableHead>
                <TableHead className={th}>{t("deliveries.status")}</TableHead>
                <TableHead className={th}>{t("deliveries.os")}</TableHead>
                <TableHead className={th}>{t("deliveries.attempts")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className={td}>{fmtDayMonthTime(r.createdAt, locale)}</TableCell>
                  <TableCell className={td}>
                    <Pill tone={TONE[r.status]}>{t(`deliveries.${r.status}`)}</Pill>
                    {r.status !== "delivered" && r.lastError && <span className="ml-2 text-[13px] text-muted">{r.lastError}</span>}
                  </TableCell>
                  <TableCell className={cn(td, "font-semibold text-foreground")}>{r.osNumber ?? t("deliveries.none")}</TableCell>
                  <TableCell className={td}>{r.attempts}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {rows.some((r) => r.status === "failed") && <p className="text-[13px] text-muted">{t("deliveries.failedHelp")}</p>}
    </section>
  );
}

function AdminContent({ header }: { header: React.ReactNode }) {
  const t = useTranslations("IntegracaoCaixa");
  const integration = useLoad<CaixaIntegration | null>(fetchCaixaIntegration, null);
  const deliveries = useLoad<OsDeliveryRow[]>(fetchOsDeliveries, []);
  const { load: reloadDeliveries } = deliveries;

  if (integration.status === "error") return <div className="space-y-6">{header}<ErrorState title={t("loadError")} retryLabel={t("retry")} onRetry={() => integration.load()} /></div>;
  if (!integration.data) return <div className="space-y-6" aria-busy="true">{header}<Skeleton className="h-64 w-full rounded-xl" /></div>;

  return (
    <div className="space-y-6">
      {header}
      <div className="grid items-start gap-6 md:grid-cols-2">
        <Settings data={integration.data} onSaved={(d) => { integration.setData(d); reloadDeliveries(true); }} />
        <Deliveries rows={deliveries.data} status={deliveries.status} onRetry={() => deliveries.load()} />
      </div>
    </div>
  );
}

export default function IntegracaoCaixaPage() {
  const t = useTranslations("IntegracaoCaixa");
  const isAdmin = useUserStore((s) => s.user?.orgRole) === "admin";
  const header = <PageHeader title={t("title")} description={t("subtitle")} />;
  // Staff would get 403 from the API, so they are never asked.
  if (!isAdmin) return <div className="space-y-6">{header}<p className={cn(card, "text-sm text-muted")}>{t("adminOnly")}</p></div>;
  return <AdminContent header={header} />;
}
