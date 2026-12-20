"use client";

import { useTranslations } from "next-intl";
import { Circle } from "lucide-react";
import { Pill } from "@/components/ui/pill";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import type { TemplateState, WhatsappConnection } from "@/services/reminderService";
import Card from "./Card";

const TEMPLATES = [["lembrete_consulta", "reminder"], ["confirmacao_agendamento", "confirmation"]] as const;

export type TemplateKind = "approved" | "pending" | "rejected" | "error";
export const templateKind = (s?: TemplateState): TemplateKind =>
  s?.status === "APPROVED" ? "approved" : s?.status === "REJECTED" ? "rejected" : s?.status === "ERROR" ? "error" : "pending";

/** True when at least one template is not approved (reminders then go out by e-mail only). */
export const templatesPending = (c: WhatsappConnection | null) =>
  !!c?.connected && TEMPLATES.some(([name]) => templateKind(c.templates?.[name]) !== "approved");

export default function ConnectionCard({ connection, status, onRetry }: { connection: WhatsappConnection | null; status: "loading" | "error" | "ok"; onRetry: () => void }) {
  const t = useTranslations("Lembretes.connection");
  const kinds = TEMPLATES.map(([name, label]) => ({ label, state: connection?.templates?.[name], kind: templateKind(connection?.templates?.[name]) }));
  const anyPending = kinds.some((k) => k.kind === "pending");
  const anyNotOk = kinds.some((k) => k.kind !== "approved");

  return (
    <Card id="conn" title={t("title")} aside={
      status === "ok" && (connection?.connected
        ? <Pill tone="ok"><Circle className="size-2 fill-current" aria-hidden />{t("connected")}</Pill>
        : <Pill tone="off">{t("disconnected")}</Pill>)
    }>
      {status === "loading" && <div aria-busy="true" className="space-y-2"><Skeleton className="h-4 w-48" /><Skeleton className="h-4 w-full" /></div>}
      {status === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-muted">
          {t("loadError")}
          <Button variant="outline" size="sm" onClick={onRetry}>{t("retry")}</Button>
        </div>
      )}
      {status === "ok" && !connection?.connected && (
        <>
          <p className="text-sm text-muted">{t("disconnectedText")}</p>
          <p className="mt-1.5 text-[13px] text-muted">{t("support")}</p>
        </>
      )}
      {status === "ok" && connection?.connected && (
        <>
          {connection.displayPhone && <p className="text-sm">{t("number")} <b>{connection.displayPhone}</b></p>}
          {kinds.map(({ label, state, kind }) => (
            <div key={label} className="flex items-center justify-between gap-2 border-t border-border/60 py-2 text-[13px]">
              <span>{t(`template.${label}`)}</span>
              <Pill tone={kind === "approved" ? "ok" : kind === "pending" ? "warn" : "bad"}>
                {kind === "rejected" ? (state?.reason ? t("tpl.rejectedWhy", { reason: state.reason }) : t("tpl.rejected")) : t(`tpl.${kind}`)}
              </Pill>
            </div>
          ))}
          {anyNotOk && (
            <p className="mt-1 text-[13px] leading-snug text-muted">{t("fallback")}{anyPending ? ` ${t("pendingHelp")}` : ""}</p>
          )}
        </>
      )}
    </Card>
  );
}
