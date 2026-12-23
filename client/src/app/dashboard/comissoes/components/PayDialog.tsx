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
import { createClosing, PAYMENT_METHODS, type PaymentMethod, type ProfessionalStatement } from "@/services/commissionService";
import { cn } from "@/lib/utils";
import { fmtMoney, fmtYmd, todayYmd, type Period } from "../lib";
import { control } from "./ui";

export function PayDialog({ target, period, onClose, onDone }: {
  target: ProfessionalStatement | null; period: Period; onClose: () => void; onDone: () => void;
}) {
  const t = useTranslations("Comissoes.pay");
  const [paidAt, setPaidAt] = useState(todayYmd());
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const close = () => { setNote(""); setError(undefined); onClose(); };
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!target) return;
    if (!paidAt) return setError(t("errors.paidAt"));
    setError(undefined);
    setSaving(true);
    try {
      await createClosing({
        professionalId: target.professionalId, from: period.from, to: period.to, paidAt, paymentMethod: method,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      toast.success(t("saved"));
      setNote("");
      onDone();
    } catch (err) {
      console.error("Error creating closing:", err);
      if ((err as { response?: { status?: number } }).response?.status === 409) {
        toast.error(t("conflict"));
        onDone();
      } else toast.error(t("failed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o && !saving) close(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("title", { name: target?.professionalName ?? "" })}</DialogTitle></DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          <p className="text-sm text-foreground">
            {t("summary", { count: target?.openCount ?? 0, to: fmtYmd(period.to), total: fmtMoney(target?.openCents ?? 0) })}
          </p>
          <p className="text-[13px] text-muted">{t("lockNote")}</p>
          <div className="space-y-2">
            <Label htmlFor="pay-date">{t("paidAt")}</Label>
            <Input id="pay-date" type="date" value={paidAt} aria-invalid={!!error} aria-describedby={error ? "pay-date-err" : undefined}
              className={cn(error && "border-danger")} onChange={(e) => setPaidAt(e.target.value)} />
            {error && <p id="pay-date-err" className="text-[13px] text-danger">{error}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="pay-method">{t("method")}</Label>
            <select id="pay-method" className={cn(control, "w-full")} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`methods.${m}`)}</option>)}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="pay-note">{t("note")}</Label>
            <Textarea id="pay-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={close}>{t("cancel")}</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
              {saving ? t("saving") : t("confirm")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
