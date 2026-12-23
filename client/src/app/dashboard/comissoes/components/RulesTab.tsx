"use client";

import { useState } from "react";
import { Contact, Loader2, Plus, X } from "lucide-react";
import toast from "react-hot-toast";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { fetchRules, fetchSettings, saveRule, saveSettings, type CommissionRule } from "@/services/commissionService";
import { fetchServices, type ServiceItem } from "@/services/serviceService";
import { useLoad } from "@/hooks/useLoad";
import { cn } from "@/lib/utils";
import { parsePercent } from "../lib";
import { card, control } from "./ui";

const pct = (n: number) => String(n).replace(".", ",");

function RuleCard({ rule, services, onSaved }: { rule: CommissionRule; services: ServiceItem[]; onSaved: (r: CommissionRule) => void }) {
  const t = useTranslations("Comissoes.rules");
  const [enabled, setEnabled] = useState(rule.enabled);
  const [percent, setPercent] = useState(pct(rule.defaultPercent));
  const [rows, setRows] = useState(rule.overrides.map((o) => ({ serviceId: o.serviceId, percent: pct(o.percent) })));
  const [errors, setErrors] = useState<{ percent?: string; rows: Record<number, string> }>({ rows: {} });
  const [saving, setSaving] = useState(false);
  const id = rule.professionalId;
  const nameOf = (sid: string) => services.find((s) => s.id === sid)?.name ?? "";

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const defaultPercent = parsePercent(percent);
    const rowErrors: Record<number, string> = {};
    const seen = new Set<string>();
    const overrides = rows.map((r, i) => {
      const p = parsePercent(r.percent);
      if (!r.serviceId) rowErrors[i] = t("errors.service");
      else if (seen.has(r.serviceId)) rowErrors[i] = t("errors.duplicate");
      else if (p === null) rowErrors[i] = t("errors.percent");
      seen.add(r.serviceId);
      return { serviceId: r.serviceId, percent: p ?? 0 };
    });
    const next = { percent: defaultPercent === null ? t("errors.percent") : undefined, rows: rowErrors };
    setErrors(next);
    if (defaultPercent === null || Object.keys(rowErrors).length) return;
    setSaving(true);
    try {
      onSaved(await saveRule(id, { enabled, defaultPercent, overrides }));
      toast.success(t("saved", { name: rule.professionalName }));
    } catch (err) {
      console.error("Error saving commission rule:", err);
      toast.error(t("failed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} noValidate className={cn(card, "space-y-4")} aria-labelledby={`rule-${id}`}>
      <h3 id={`rule-${id}`} className="text-[15px] font-bold text-foreground">{rule.professionalName}</h3>
      <Switch checked={enabled} onCheckedChange={setEnabled} label={t("enabled")} />
      <div className="space-y-2">
        <Label htmlFor={`rule-${id}-pct`}>{t("defaultPercent")}</Label>
        <Input id={`rule-${id}-pct`} inputMode="decimal" value={percent} className={cn("max-w-[140px]", errors.percent && "border-danger")}
          aria-invalid={!!errors.percent} aria-describedby={errors.percent ? `rule-${id}-pct-err` : `rule-${id}-pct-help`}
          onChange={(e) => setPercent(e.target.value)} />
        {errors.percent ? <p id={`rule-${id}-pct-err`} className="text-[13px] text-danger">{errors.percent}</p>
          : <p id={`rule-${id}-pct-help`} className="text-[13px] text-muted">{t("defaultHelp")}</p>}
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("overrides")}</legend>
        <p className="text-[13px] text-muted">{services.length ? (rows.length ? t("overridesHelp") : t("noOverrides")) : t("noServices")}</p>
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-start gap-2">
            <select aria-label={t("service")} className={cn(control, "min-w-[180px] flex-1", errors.rows[i] && "border-danger")} value={r.serviceId}
              onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, serviceId: e.target.value } : x)))}>
              <option value="">{t("servicePlaceholder")}</option>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <Input aria-label={t("percent")} inputMode="decimal" value={r.percent} className="w-[110px]"
              onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, percent: e.target.value } : x)))} />
            <Button type="button" variant="ghost" size="icon" aria-label={t("remove", { service: nameOf(r.serviceId) })}
              onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
              <X className="size-4" aria-hidden />
            </Button>
            {errors.rows[i] && <p className="basis-full text-[13px] text-danger">{errors.rows[i]}</p>}
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" disabled={!services.length}
          onClick={() => setRows((rs) => [...rs, { serviceId: "", percent: percent }])}>
          <Plus className="mr-1 size-4" aria-hidden />{t("add")}
        </Button>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
          {saving ? t("saving") : t("save")}
        </Button>
        <p className="text-[13px] text-muted">{t("pastNote")}</p>
      </div>
    </form>
  );
}

function DepositSetting() {
  const t = useTranslations("Comissoes.rules");
  const settings = useLoad(fetchSettings, null);
  const [saving, setSaving] = useState(false);
  if (!settings.data) return null; // optional card: no skeleton/error noise
  const toggle = async (v: boolean) => {
    setSaving(true);
    try {
      settings.setData(await saveSettings({ includeRetainedDeposit: v }));
      toast.success(t("depositSaved"));
    } catch (err) {
      console.error("Error saving commission settings:", err);
      toast.error(t("depositFailed"));
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className={cn(card, "space-y-1")} aria-labelledby="deposit-title">
      <h3 id="deposit-title" className="text-[15px] font-bold text-foreground">{t("depositTitle")}</h3>
      <Switch checked={settings.data.includeRetainedDeposit} disabled={saving} onCheckedChange={toggle} label={t("depositLabel")} />
      <p className="text-[13px] text-muted">{t("depositHelp")}</p>
    </section>
  );
}

export function RulesTab() {
  const t = useTranslations("Comissoes");
  const rules = useLoad<CommissionRule[] | null>(fetchRules, null);
  const services = useLoad<ServiceItem[]>(fetchServices, []);

  if (rules.status === "error") return <ErrorState title={t("loadError")} retryLabel={t("retry")} onRetry={() => rules.load()} />;
  if (!rules.data || services.status === "loading") return <div aria-busy="true"><Skeleton className="h-48 w-full rounded-xl" /></div>;
  if (!rules.data.length) return <EmptyState icon={<Contact />} title={t("rules.emptyTitle")} description={t("rules.emptyBody")} />;
  return (
    <div className="space-y-4">
      <DepositSetting />
      <div className="grid items-start gap-4 md:grid-cols-2">
        {rules.data.map((r) => (
          <RuleCard key={r.professionalId} rule={r} services={services.data}
            onSaved={(saved) => rules.setData((list) => list?.map((x) => (x.professionalId === saved.professionalId ? saved : x)) ?? null)} />
        ))}
      </div>
    </div>
  );
}
