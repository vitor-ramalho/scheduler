"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Circle, Loader2 } from "lucide-react";
import { Pill } from "@/components/ui/pill";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { connectWhatsappEmbedded, fetchWhatsappSignupConfig, type TemplateState, type WhatsappConnection, type WhatsappSignupConfig } from "@/services/reminderService";
import { runEmbeddedSignup, SignupCancelled } from "@/utils/metaSignup";
import Card from "./Card";

const TEMPLATES = [["lembrete_consulta", "reminder"], ["confirmacao_agendamento", "confirmation"]] as const;

export type TemplateKind = "approved" | "pending" | "rejected" | "error";
export const templateKind = (s?: TemplateState): TemplateKind =>
  s?.status === "APPROVED" ? "approved" : s?.status === "REJECTED" ? "rejected" : s?.status === "ERROR" ? "error" : "pending";

/** True when at least one template is not approved (reminders then go out by e-mail only). */
export const templatesPending = (c: WhatsappConnection | null) =>
  !!c?.connected && TEMPLATES.some(([name]) => templateKind(c.templates?.[name]) !== "approved");

type ConnectState = { phase: "idle" } | { phase: "meta" } | { phase: "saving" } | { phase: "cancelled" } | { phase: "error"; detail?: string };

/** "Conectar WhatsApp" through Meta Embedded Signup; clinic admins only, and only when the platform has it configured. */
function ConnectButton({ reconnect, onConnected }: { reconnect: boolean; onConnected: () => void }) {
  const t = useTranslations("Lembretes.connection.signup");
  const [cfg, setCfg] = useState<WhatsappSignupConfig | null>(null);
  const [state, setState] = useState<ConnectState>({ phase: "idle" });
  const [coexist, setCoexist] = useState(true);
  useEffect(() => { fetchWhatsappSignupConfig().then(setCfg, () => setCfg({ enabled: false })); }, []);
  if (!cfg?.enabled) return null;

  const busy = state.phase === "meta" || state.phase === "saving";
  const start = async () => {
    setState({ phase: "meta" });
    try {
      const r = await runEmbeddedSignup(cfg, coexist);
      setState({ phase: "saving" });
      await connectWhatsappEmbedded(r);
      setState({ phase: "idle" });
      onConnected();
    } catch (e) {
      if (e instanceof SignupCancelled) return setState({ phase: "cancelled" });
      const detail = (e as { response?: { data?: { message?: string } } }).response?.data?.message ?? (e instanceof Error ? e.message : undefined);
      setState({ phase: "error", detail });
    }
  };

  return (
    <div className="mt-3 space-y-2">
      <Button size="sm" variant={reconnect ? "outline" : "default"} onClick={start} disabled={busy} aria-busy={busy}>
        {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {state.phase === "meta" ? t("inMeta") : state.phase === "saving" ? t("saving") : reconnect ? t("reconnect") : t("connect")}
      </Button>
      <label className="flex items-start gap-2 text-[13px] text-muted">
        <input type="checkbox" className="mt-0.5" checked={coexist} disabled={busy} onChange={(e) => setCoexist(e.target.checked)} />
        <span>{t("coexist")}</span>
      </label>
      {state.phase === "meta" && <p className="text-[13px] text-muted">{t("popupHint")}</p>}
      {state.phase === "cancelled" && <p role="status" className="text-[13px] text-muted">{t("cancelled")}</p>}
      {state.phase === "error" && (
        <p role="alert" className="text-[13px] text-danger">{t("error")}{state.detail ? ` (${state.detail})` : ""}</p>
      )}
    </div>
  );
}

export default function ConnectionCard({ connection, status, onRetry, canEdit = false }: { connection: WhatsappConnection | null; status: "loading" | "error" | "ok"; onRetry: () => void; canEdit?: boolean }) {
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
          {canEdit ? <ConnectButton reconnect={false} onConnected={onRetry} /> : <p className="mt-1.5 text-[13px] text-muted">{t("askAdmin")}</p>}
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
          {canEdit && <ConnectButton reconnect onConnected={onRetry} />}
        </>
      )}
    </Card>
  );
}
