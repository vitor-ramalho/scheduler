"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useProfessionalStore } from "@/store/professionalStore";
import { addProfessional, updateProfessional } from "@/services/professionalService";
import { formatPhoneInput } from "@/utils/utils";
import type { Professional } from "./ProfessionalsPage";
import WorkingHoursEditor from "./WorkingHoursEditor";
import { hoursErrors } from "@/utils/workingHours";

interface Props {
  isModalOpen: boolean;
  setIsModalOpen: (open: boolean) => void;
  currentProfessional: Professional;
  setCurrentProfessional: (value: React.SetStateAction<Professional>) => void;
}

type FormErrors = Partial<Record<"name" | "email" | "phone", string>>;

// Shared by the Profissionais page and the calendar.
export default function ProfessionalsModal({ isModalOpen, setIsModalOpen, currentProfessional: form, setCurrentProfessional: setForm }: Props) {
  const t = useTranslations("ProfessionalsPage");
  const fetchProfessionals = useProfessionalStore((s) => s.fetchProfessionals);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => { if (isModalOpen) setErrors({}); }, [isModalOpen]);

  const handleSave = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const e: FormErrors = {};
    if (!form.name.trim()) e.name = t("errors.name");
    if (form.email && !/\S+@\S+\.\S+/.test(form.email)) e.email = t("errors.email");
    if (form.phone && !/^\+?\d{10,15}$/.test(form.phone)) e.phone = t("errors.phone");
    setErrors(e);
    if (Object.keys(e).length || Object.keys(hoursErrors(form.workingHours ?? [])).length) return;
    setSubmitting(true);
    try {
      if (form.id) await updateProfessional(form.id, form);
      else await addProfessional(form);
      toast.success(t(form.id ? "toasts.updated" : "toasts.created"));
      setIsModalOpen(false);
      fetchProfessionals();
    } catch (err) {
      console.error("Error saving professional:", err);
      toast.error(t("toasts.saveFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const field = (id: "name" | "email" | "phone") => (
    <div className="space-y-2">
      <Label htmlFor={`prof-${id}`}>{t(`form.${id}`)}</Label>
      <Input
        id={`prof-${id}`}
        type={id === "email" ? "email" : "text"}
        maxLength={id === "phone" ? 15 : undefined}
        value={id === "phone" ? formatPhoneInput(form.phone ?? "") ?? "" : form[id] ?? ""}
        aria-invalid={!!errors[id]}
        aria-describedby={errors[id] ? `prof-${id}-err` : undefined}
        onChange={(e) => setForm((f) => ({ ...f, [id]: id === "phone" ? e.target.value.replace(/\D/g, "") : e.target.value }))}
      />
      {errors[id] && <p id={`prof-${id}-err`} className="text-[13px] text-danger">{errors[id]}</p>}
    </div>
  );

  return (
    <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{form.id ? t("modal.editTitle") : t("modal.createTitle")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSave} noValidate className="space-y-4">
          {field("name")}
          {field("email")}
          {field("phone")}
          <WorkingHoursEditor value={form.workingHours ?? []} onChange={(workingHours) => setForm((f) => ({ ...f, workingHours }))} />
          <fieldset className="space-y-1 border-t border-border pt-3">
            <legend className="text-sm font-semibold text-foreground">{t("form.online")}</legend>
            <Switch checked={form.onlineVisible ?? true} onCheckedChange={(v) => setForm((f) => ({ ...f, onlineVisible: v }))} label={t("form.onlineVisible")} />
            <Switch checked={(form.depositMode ?? "inherit") === "inherit"} onCheckedChange={(v) => setForm((f) => ({ ...f, depositMode: v ? "inherit" : "off" }))}
              label={t("form.depositInherit")} hint={t("form.depositInheritHint")} />
          </fieldset>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} disabled={submitting}>{t("buttons.cancel")}</Button>
            <Button type="submit" disabled={submitting}>{submitting ? t("buttons.saving") : t("buttons.save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
