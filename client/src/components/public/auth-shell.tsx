import Link from "next/link";
import { Calendar } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({ brand, small }: { brand: string; small?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-lg text-base font-bold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <span className={cn("flex items-center justify-center rounded-[10px] bg-primary text-white", small ? "size-7" : "size-9")}>
        <Calendar className={small ? "size-4" : "size-5"} aria-hidden />
      </span>
      {brand}
    </Link>
  );
}

/** Centered card used by sign-in, sign-up, "registration received" and "organization disabled". */
export function AuthShell({ brand, footer, children }: { brand: string; footer?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center bg-ground px-4 py-10">
      <div className="mb-6"><Logo brand={brand} /></div>
      <div className="w-full max-w-[440px] rounded-xl border border-border bg-surface p-7">{children}</div>
      {footer && <div className="mt-4 text-center text-sm text-muted">{footer}</div>}
    </main>
  );
}

export const linkClass = "font-semibold text-primary underline-offset-4 hover:underline hover:text-primary-hover";
