"use client";

import { useState } from "react";
import { Hourglass, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/booking-format";
import { cn } from "@/lib/utils";
import {
  confirmDeposit, releaseDeposit, resolveDeposit, type AppointmentDepositInfo,
} from "@/services/appointmentService";
import type { AppointmentStatus } from "@/components/ui/status-badge";

/**
 * Deposit of one appointment in the Agenda detail: "Sinal pago R$ X · Falta R$ Y", confirm / release
 * (any panel user), and the admin-only switch devolvido <-> retido with a reason.
 */
export default function DepositSection({
  appointmentId, deposit, servicePrice, isAdmin, onChange,
}: {
  appointmentId: string;
  deposit: AppointmentDepositInfo;
  servicePrice: number | null | undefined;
  isAdmin: boolean;
  onChange: (deposit: AppointmentDepositInfo, status?: AppointmentStatus) => void;
}) {
  const t = useTranslations("DepositPanel");
  const [busy, setBusy] = useState<"confirm" | "release" | "resolve" | null>(null);
  const [resolveTo, setResolveTo] = useState<"devolvido" | "retido" | null>(null);
  const [reason, setReason] = useState("");

  const priceCents = servicePrice == null ? null : Math.round(servicePrice * 100);
  const paid = ["pago", "retido", "devolvido"].includes(deposit.status) ? deposit.amountCents : 0;
  const due = priceCents == null ? null : Math.max(0, priceCents - (deposit.status === "pago" || deposit.status === "retido" ? paid : 0));
  const reported = deposit.status === "aguardando" && !!deposit.customerReportedAt;

  const run = async (kind: "confirm" | "release") => {
    setBusy(kind);
    try {
      const d = await (kind === "confirm" ? confirmDeposit : releaseDeposit)(appointmentId);
      onChange({ ...deposit, ...d }, kind === "confirm" ? "confirmado" : "cancelado");
      toast.success(kind === "confirm" ? t("confirmed") : t("released"));
    } catch {
      toast.error(t("error"));
    } finally {
      setBusy(null);
    }
  };
  const resolve = async () => {
    if (!resolveTo || !reason.trim()) return;
    setBusy("resolve");
    try {
      onChange({ ...deposit, ...(await resolveDeposit(appointmentId, resolveTo, reason.trim())) });
      toast.success(t("resolved"));
      setResolveTo(null);
      setReason("");
    } catch {
      toast.error(t("error"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="deposit-title" className={cn("rounded-lg border p-3", reported ? "border-status-sinal bg-status-sinal-tint" : "border-border")}>
      <h3 id="deposit-title" className="mb-1 text-sm font-semibold text-foreground">{t("title")}</h3>
      {deposit.status === "aguardando" ? (
        <p className="text-sm text-foreground">
          {reported && <Hourglass className="mr-1 inline size-4 text-status-sinal" aria-hidden />}
          {reported ? t("reported", { amount: formatBRL(deposit.amountCents) }) : t("waiting", { amount: formatBRL(deposit.amountCents) })}
        </p>
      ) : (
        <p className="text-sm text-foreground">
          {t(`status.${deposit.status}`, { amount: formatBRL(deposit.amountCents) })}
          {due !== null && deposit.status !== "expirado" && deposit.status !== "devolvido" && <> · <strong>{t("due", { amount: formatBRL(due) })}</strong></>}
        </p>
      )}
      {deposit.resolutionReason && <p className="mt-1 text-xs text-muted">{t("reason", { reason: deposit.resolutionReason })}</p>}

      {deposit.status === "aguardando" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => run("confirm")} disabled={!!busy}>
            {busy === "confirm" && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}{t("confirm")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => run("release")} disabled={!!busy}>
            {busy === "release" && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}{t("release")}
          </Button>
        </div>
      )}
      {isAdmin && (deposit.status === "devolvido" || deposit.status === "retido") && (
        <Button size="sm" variant="outline" className="mt-3" onClick={() => setResolveTo(deposit.status === "devolvido" ? "retido" : "devolvido")}>
          {deposit.status === "devolvido" ? t("toRetido") : t("toDevolvido")}
        </Button>
      )}

      <AlertDialog open={!!resolveTo} onOpenChange={(o) => { if (!o && !busy) setResolveTo(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{resolveTo === "retido" ? t("toRetido") : t("toDevolvido")}</AlertDialogTitle>
            <AlertDialogDescription>{t("reasonHelp")}</AlertDialogDescription>
          </AlertDialogHeader>
          <label htmlFor="deposit-reason" className="text-sm font-semibold">{t("reasonLabel")}</label>
          <textarea id="deposit-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3}
            className="w-full rounded-lg border border-input-border p-2 text-sm focus-visible:outline-2 focus-visible:outline-primary" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction disabled={!!busy || !reason.trim()} onClick={(e) => { e.preventDefault(); void resolve(); }}>
              {busy === "resolve" && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}{t("save")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
