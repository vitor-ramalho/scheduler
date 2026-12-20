"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface SwitchProps {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  label: React.ReactNode;
  hint?: React.ReactNode;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
  className?: string;
}

/** Labelled on/off control (role=switch); same look as the Agenda's "Mostrar cancelados". Target is 44 px high. */
function Switch({ checked, onCheckedChange, label, hint, disabled, id, ariaLabel, className }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "flex min-h-11 w-full items-center gap-3 rounded-lg text-left text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-55",
        className,
      )}
    >
      <span aria-hidden className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-primary" : "bg-input-border")}>
        <span className={cn("absolute top-0.5 size-4 rounded-full bg-white transition-all", checked ? "left-[18px]" : "left-0.5")} />
      </span>
      <span className="min-w-0">
        <span className="font-medium">{label}</span>
        {hint && <span className="ml-2 text-[13px] text-muted">{hint}</span>}
      </span>
    </button>
  );
}

export { Switch };
