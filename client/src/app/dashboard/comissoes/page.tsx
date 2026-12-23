"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/ui/page-header";
import { useUserStore } from "@/store/userStore";
import { cn } from "@/lib/utils";
import { HistoryTab } from "./components/HistoryTab";
import { RulesTab } from "./components/RulesTab";
import { StatementTab } from "./components/StatementTab";
import { card } from "./components/ui";
import { periodOf, todayYmd, type Period } from "./lib";

const TABS = ["fechamento", "regras", "historico"] as const;
type Tab = (typeof TABS)[number];

export default function ComissoesPage() {
  const t = useTranslations("Comissoes");
  const isAdmin = useUserStore((s) => s.user?.orgRole) === "admin";
  const [tab, setTab] = useState<Tab>("fechamento");
  const [period, setPeriod] = useState<Period>(() => periodOf("month", todayYmd()));
  const header = <PageHeader title={t("title")} description={t("subtitle")} />;
  // Staff would get 403 from the API, so they are never asked.
  if (!isAdmin) return <div className="space-y-6">{header}<p className={cn(card, "text-sm text-muted")}>{t("adminOnly")}</p></div>;

  return (
    <div className="space-y-6">
      {header}
      <div role="tablist" aria-label={t("tabs.label")} className="inline-flex rounded-lg bg-skeleton p-0.5">
        {TABS.map((k) => (
          <button key={k} role="tab" type="button" id={`cm-tab-${k}`} aria-selected={tab === k} aria-controls="cm-panel"
            onClick={() => setTab(k)}
            className={cn("min-h-11 rounded-md px-3.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-primary md:min-h-9",
              tab === k ? "bg-white text-foreground shadow-sm" : "text-muted")}>
            {t(`tabs.${k}`)}
          </button>
        ))}
      </div>
      <div id="cm-panel" role="tabpanel" aria-labelledby={`cm-tab-${tab}`}>
        {tab === "fechamento" && <StatementTab period={period} onPeriod={setPeriod} onConfigure={() => setTab("regras")} />}
        {tab === "regras" && <RulesTab />}
        {tab === "historico" && <HistoryTab />}
      </div>
    </div>
  );
}
