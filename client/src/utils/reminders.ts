import { useTranslations } from "next-intl";
import type { ReminderLogRow } from "@/services/reminderService";

/** Labels for a reminder_log row, shared by the Lembretes history and the appointment panel. */
export function useReminderLabels() {
  const t = useTranslations("Lembretes");
  const kind = (k: string) => {
    const m = /^lembrete_(\d+)h$/.exec(k);
    return m ? t("kind.reminder", { hours: m[1] }) : k === "confirmacao" ? t("kind.confirmation") : k === "optout" ? t("kind.optout") : k;
  };
  /** "Enviado", "Respondido: Confirmar", "Falhou · motivo curto"; `full` is the whole reason for tooltip/aria. */
  const status = (r: ReminderLogRow) => {
    const short = (r.error ?? "").split(/[.\n]/)[0].slice(0, 60);
    const text = r.status === "respondido" ? t("status.respondido", { response: r.response ?? "" }) : r.status === "falhou" && short ? t("status.falhouWhy", { reason: short }) : t(`status.${r.status}`);
    const full = r.status === "respondido" ? t("status.respondido", { response: r.response ?? "" }) : r.status === "falhou" && r.error ? t("status.falhouWhy", { reason: r.error }) : text;
    return { text, full };
  };
  return { kind, status, channel: (c: ReminderLogRow["channel"]) => t(`channel.${c}`) };
}

export const statusTone = (s: ReminderLogRow["status"]) => (s === "falhou" ? "bad" : s === "respondido" ? "info" : s === "enviando" ? "off" : "ok") as "bad" | "info" | "off" | "ok";
