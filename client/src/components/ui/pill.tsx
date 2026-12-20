import * as React from "react";
import { cn } from "@/lib/utils";

// Reuses the approved status pairs (>= 6:1 contrast); a pill always carries text, never colour alone.
const TONES = {
  ok: "bg-status-realizado-tint text-status-realizado",
  warn: "bg-status-faltou-tint text-status-faltou",
  off: "bg-status-cancelado-tint text-status-cancelado",
  bad: "bg-danger-tint text-danger",
  info: "bg-status-confirmado-tint text-status-confirmado",
} as const;
export type PillTone = keyof typeof TONES;

function Pill({ tone, className, children, ...props }: { tone: PillTone } & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", TONES[tone], className)} {...props}>
      {children}
    </span>
  );
}

export { Pill };
