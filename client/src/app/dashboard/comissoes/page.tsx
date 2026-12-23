"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/ui/page-header";
import { Switch } from "@/components/ui/switch";
import { fetchSettings, saveSettings, type CommissionSettings } from "@/services/commissionService";
import { useLoad } from "@/hooks/useLoad";
import { useUserStore } from "@/store/userStore";
import { cn } from "@/lib/utils";
import { HistoryTab } from "./components/HistoryTab";
import { PerformanceTab } from "./components/PerformanceTab";
import { RulesTab } from "./components/RulesTab";
import { StatementTab } from "./components/StatementTab";
import { card } from "./components/ui";
import { periodOf, todayYmd, type Period } from "./lib";

const COMMISSION_TABS = ["fechamento", "regras", "historico"] as const;
type Tab = "atendimentos" | (typeof COMMISSION_TABS)[number];

/** "Usar comissão": off by default; the attendance report works the same either way. */
function CommissionSwitch({ settings, onChange }: { settings: CommissionSettings; onChange: (s: CommissionSettings) => void }) {
  const t = useTranslations("Comissoes.switch");
  const [saving, setSaving] = useState(false);
  const toggle = async (enabled: boolean) => {
    setSaving(true);
    try {
      onChange(await saveSettings({ enabled }));
      toast.success(t(enabled ? "on" : "off"));
    } catch (err) {
      console.error("Error saving commission switch:", err);
      toast.error(t("failed"));
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className={cn(card, "space-y-1")} aria-labelledby="cm-switch-title">
      <h2 id="cm-switch-title" className="sr-only">{t("title")}</h2>
      <Switch checked={settings.enabled} disabled={saving} onCheckedChange={toggle} label={t("label")} />
      <p className="text-[13px] text-muted">{t("help")}</p>
    </section>
  );
}

export default function DesempenhoPage() {
  const t = useTranslations("Comissoes");
  const isAdmin = useUserStore((s) => s.user?.orgRole) === "admin";
  const header = <PageHeader title={t("title")} description={t("subtitle")} />;
  // Staff would get 403 from the API, so they are never asked (the admin view below does the fetching).
  if (!isAdmin) return <div className="space-y-6">{header}<p className={cn(card, "text-sm text-muted")}>{t("adminOnly")}</p></div>;
  return <AdminView header={header} />;
}

function AdminView({ header }: { header: React.ReactNode }) {
  const t = useTranslations("Comissoes");
  const settings = useLoad<CommissionSettings | null>(fetchSettings, null);
  const [tab, setTab] = useState<Tab>("atendimentos");
  const [period, setPeriod] = useState<Period>(() => periodOf("month", todayYmd()));
  const enabled = settings.data?.enabled ?? false;
  const tabs: Tab[] = enabled ? ["atendimentos", ...COMMISSION_TABS] : ["atendimentos"];
  const current = tabs.includes(tab) ? tab : "atendimentos";

  return (
    <div className="space-y-6">
      {header}
      {/* optional card: the report never depends on it, so no skeleton/error noise */}
      {settings.data && <CommissionSwitch settings={settings.data} onChange={(s) => settings.setData(s)} />}
      <div role="tablist" aria-label={t("tabs.label")} className="inline-flex flex-wrap rounded-lg bg-skeleton p-0.5">
        {tabs.map((k) => (
          <button key={k} role="tab" type="button" id={`cm-tab-${k}`} aria-selected={current === k} aria-controls="cm-panel"
            onClick={() => setTab(k)}
            className={cn("min-h-11 rounded-md px-3.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-primary md:min-h-9",
              current === k ? "bg-white text-foreground shadow-sm" : "text-muted")}>
            {t(`tabs.${k}`)}
          </button>
        ))}
      </div>
      <div id="cm-panel" role="tabpanel" aria-labelledby={`cm-tab-${current}`}>
        {current === "atendimentos" && <PerformanceTab period={period} onPeriod={setPeriod} />}
        {current === "fechamento" && <StatementTab period={period} onPeriod={setPeriod} onConfigure={() => setTab("regras")} />}
        {current === "regras" && <RulesTab />}
        {current === "historico" && <HistoryTab />}
      </div>
    </div>
  );
}
