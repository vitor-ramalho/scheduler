import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, onOpenAutoFocus, onCloseAutoFocus, ...props }, ref) => {
  // Store-opened dialogs have no Radix Trigger, so restore focus to whatever opened them.
  const opener = React.useRef<Element | null>(null);
  return (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay
      className={cn(
        "fixed inset-0 z-50 bg-slate-900/45 transition-opacity duration-300 data-[state=open]:opacity-100 data-[state=closed]:opacity-0"
      )}
    />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        "fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-lg bg-white p-6 shadow-lg transition-transform duration-300 data-[state=open]:scale-100 data-[state=closed]:scale-95",
        className
      )}
      onOpenAutoFocus={(e) => {
        opener.current = document.activeElement;
        onOpenAutoFocus?.(e);
      }}
      onCloseAutoFocus={(e) => {
        onCloseAutoFocus?.(e);
        if (e.defaultPrevented) return;
        e.preventDefault();
        (opener.current as HTMLElement | null)?.focus?.();
      }}
      {...props}
    />
  </DialogPrimitive.Portal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ children }: { children: React.ReactNode }) => (
  <div className="mb-4">{children}</div>
);

const DialogFooter = ({ children }: { children: React.ReactNode }) => (
  <div className="mt-4 flex justify-end space-x-2">{children}</div>
);

// Radix Title wires aria-labelledby, giving every dialog an accessible name.
const DialogTitle = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <DialogPrimitive.Title className={cn("text-lg font-bold", className)}>{children}</DialogPrimitive.Title>
);

export { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogFooter, DialogTitle };
