import { useTranslations } from "next-intl";
import { Ban, CheckCheck, CircleCheck, Clock, Hourglass, UserX, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const STATUSES = ["agendado", "confirmado", "realizado", "faltou", "cancelado", "aguardando_sinal"] as const;
export type AppointmentStatus = (typeof STATUSES)[number];
/** Statuses an admin picks directly; "cancelado" only goes through the confirm dialog, "aguardando_sinal" only through the deposit flow. */
export const PICKABLE = STATUSES.filter((s) => s !== "cancelado" && s !== "aguardando_sinal");

// Static class strings so Tailwind sees them; tokens live in globals.css (--color-status-*).
export const STATUS_META: Record<AppointmentStatus, { icon: LucideIcon; badge: string; ink: string; edge: string }> = {
  agendado: { icon: Clock, badge: "bg-status-agendado-tint text-status-agendado", ink: "text-status-agendado", edge: "" },
  confirmado: { icon: CircleCheck, badge: "bg-status-confirmado-tint text-status-confirmado", ink: "text-status-confirmado", edge: "border-l-4 border-status-confirmado" },
  realizado: { icon: CheckCheck, badge: "bg-status-realizado-tint text-status-realizado", ink: "text-status-realizado", edge: "border-l-4 border-status-realizado" },
  faltou: { icon: UserX, badge: "bg-status-faltou-tint text-status-faltou", ink: "text-status-faltou", edge: "border-l-4 border-status-faltou" },
  cancelado: { icon: Ban, badge: "bg-status-cancelado-tint text-status-cancelado", ink: "text-status-cancelado", edge: "" },
  aguardando_sinal: { icon: Hourglass, badge: "bg-status-sinal-tint text-status-sinal", ink: "text-status-sinal", edge: "border-l-4 border-dashed border-status-sinal" },
};

export const useStatusLabel = () => {
  const t = useTranslations("AppointmentStatus");
  return (s: AppointmentStatus) => t(s);
};

export function StatusBadge({ status, className }: { status: AppointmentStatus; className?: string }) {
  const label = useStatusLabel()(status);
  const { icon: Icon, badge } = STATUS_META[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", badge, className)}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}
