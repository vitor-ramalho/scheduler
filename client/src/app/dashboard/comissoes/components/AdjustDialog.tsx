"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createAdjustment } from "@/services/commissionService";
import { cn } from "@/lib/utils";
import { parseMoney } from "../lib";

type Target = { id: string; name: string } | null;

export function AdjustDialog({ target, onClose, onDone }: { target: Target; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("Comissoes.adjust");
  const [sign, setSign] = useState<1 | -1>(1);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; reason?: string }>({});
  const [saving, setSaving] = useState(false);

  const reset = () => { setSign(1); setAmount(""); setReason(""); setErrors({}); };
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!target) return;
    const cents = parseMoney(amount);
    const e: typeof errors = {};
    if (cents === null) e.amount = t("errors.amount");
    if (reason.trim().length < 3) e.reason = t("errors.reason");
    setErrors(e);
    if (cents === null || Object.keys(e).length) return;
    setSaving(true);
    try {
      await createAdjustment({ professionalId: target.id, amountCents: sign * cents, reason: reason.trim() });
      toast.success(t("saved"));
      reset();
      onDone();
    } catch (err) {
      console.error("Error creating adjustment:", err);
      toast.error(t("failed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o && !saving) { reset(); onClose(); } }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("title", { name: target?.name ?? "" })}</DialogTitle></DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          <fieldset className="space-y-1">
            <legend className="mb-1 text-sm font-medium">{t("type")}</legend>
            {([1, -1] as const).map((s) => (
              <label key={s} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name="adj-sign" className="size-4 accent-primary" checked={sign === s} onChange={() => setSign(s)} />
                <span>{s === 1 ? t("bonus") : t("discount")}</span>
              </label>
            ))}
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="adj-amount">{t("amount")}</Label>
            <Input id="adj-amount" inputMode="decimal" value={amount} aria-invalid={!!errors.amount}
              aria-describedby={errors.amount ? "adj-amount-err" : "adj-amount-help"} className={cn(errors.amount && "border-danger")}
              onChange={(e) => setAmount(e.target.value)} />
            {errors.amount ? <p id="adj-amount-err" className="text-[13px] text-danger">{errors.amount}</p>
              : <p id="adj-amount-help" className="text-[13px] text-muted">{t("amountHelp")}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="adj-reason">{t("reason")}</Label>
            <Textarea id="adj-reason" value={reason} maxLength={500} aria-invalid={!!errors.reason}
              aria-describedby={errors.reason ? "adj-reason-err" : "adj-reason-help"} className={cn(errors.reason && "border-danger")}
              onChange={(e) => setReason(e.target.value)} />
            {errors.reason ? <p id="adj-reason-err" className="text-[13px] text-danger">{errors.reason}</p>
              : <p id="adj-reason-help" className="text-[13px] text-muted">{t("reasonHelp")}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => { reset(); onClose(); }}>{t("cancel")}</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
              {saving ? t("saving") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
