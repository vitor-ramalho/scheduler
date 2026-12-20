import * as React from "react";
import { cn } from "@/lib/utils";

/** Section card of the Lembretes page. */
export default function Card({ title, aside, children, className, id }: { title?: string; aside?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section aria-labelledby={title ? `${id}-title` : undefined} className={cn("rounded-xl border border-border bg-white p-4", className)}>
      {(title || aside) && (
        <div className="mb-2.5 flex items-center justify-between gap-2">
          {title && <h3 id={`${id}-title`} className="text-[15px] font-bold text-foreground">{title}</h3>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}
