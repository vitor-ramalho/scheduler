"use client";

import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ErrorStateProps {
  title: string;
  description?: string;
  onRetry: () => void;
  retryLabel?: string;
  className?: string;
}

function ErrorState({ title, description, onRetry, retryLabel, className }: ErrorStateProps) {
  const t = useTranslations("Common");
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center rounded-xl border border-border bg-white px-6 py-14 text-center",
        className,
      )}
    >
      <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-[#FEE2E2] text-danger">
        <AlertCircle className="size-6" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      {description && <p className="mt-1 max-w-[420px] text-sm text-muted">{description}</p>}
      <Button variant="outline" className="mt-5" onClick={onRetry}>
        {retryLabel ?? t("retry")}
      </Button>
    </div>
  );
}

export { ErrorState };
