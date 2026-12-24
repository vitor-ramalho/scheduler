import { AlertCircle, Loader2, WifiOff, Lock } from "lucide-react";
import { Input, type InputProps } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Top-of-card notice (role=alert). "info" = neutral/teal, otherwise danger. */
export function Notice({ kind = "error", children }: { kind?: "error" | "network" | "info"; children: React.ReactNode }) {
  const Icon = kind === "network" ? WifiOff : kind === "info" ? Lock : AlertCircle;
  return (
    <div
      role="alert"
      className={cn(
        "mb-4 flex items-start gap-2.5 rounded-lg border p-3 text-sm",
        kind === "info" ? "border-primary-tint-strong bg-primary-tint text-primary-hover" : "border-danger/30 bg-danger-tint text-danger",
      )}
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function Field({
  id, label, error, hint, className, ...input
}: { id: string; label: string; error?: string; hint?: string } & InputProps) {
  const described = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn("mb-4", className)}>
      <Label htmlFor={id} className="mb-1.5 block leading-normal">{label}</Label>
      <Input
        id={id}
        className={cn("h-12", error && "border-danger ring-1 ring-danger")}
        aria-invalid={!!error}
        aria-describedby={described}
        {...input}
      />
      {error ? (
        <p id={`${id}-err`} className="mt-1.5 flex items-start gap-1.5 text-[13px] text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />{error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

/** Focus a field after the error render commits (so screen readers read its error too). */
export function focusField(id: string | undefined) {
  if (id) setTimeout(() => document.getElementById(id)?.focus());
}

export function Spinner() {
  return <Loader2 className="mr-2 size-4 animate-spin motion-reduce:animate-none" aria-hidden />;
}
