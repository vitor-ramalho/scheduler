'use client'

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, Loader2, MoreHorizontal, Plus, Tag, TriangleAlert } from "lucide-react";
import toast from "react-hot-toast";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { createService, deleteService, fetchServices, updateService, whatsappState, type ServiceItem, type WaState } from "@/services/serviceService";
import { useProfessionalStore } from "@/store/professionalStore";
import { fmtDuration } from "@/utils/dateUtils";
import { cn } from "@/lib/utils";

const DURATIONS = Array.from({ length: 120 }, (_, i) => (i + 1) * 5); // 5 min .. 10 h
type DepositMode = "inherit" | "off" | "fixed";
type Form = {
  name: string; durationMin: string; price: string; active: boolean; professionalIds: string[];
  onlineVisible: boolean; hidePrice: boolean; depositMode: DepositMode; depositAmount: string;
};
type FormErrors = Partial<Record<"name" | "durationMin" | "price" | "depositAmount", string>>;
const EMPTY: Form = { name: "", durationMin: "", price: "", active: true, professionalIds: [], onlineVisible: true, hidePrice: false, depositMode: "inherit", depositAmount: "" };

const WA_TONE: Record<WaState, PillTone> = { available: "ok", noHours: "warn", noProfessional: "off", inactive: "off" };

const control = "mt-0 h-10 w-full rounded-lg border bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
// the menu must finish closing before a dialog opens, or focus is lost to <body>
const later = (fn: () => void) => setTimeout(fn, 0);
const th = "h-10 bg-[#F9FBFB] px-4 text-xs font-semibold uppercase tracking-wide text-muted";
const td = "px-4 py-3";

function ServicesContent() {
  const t = useTranslations("ServicesPage");
  const locale = useLocale();
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "BRL" });
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { professionals, fetchProfessionals } = useProfessionalStore();

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [status, setStatus] = useState<"loading" | "error" | "ok">("loading");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [toDelete, setToDelete] = useState<ServiceItem | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      setServices(await fetchServices());
      setStatus("ok");
    } catch (err) {
      console.error("Error fetching services:", err);
      setStatus("error");
    }
  }, []);

  useEffect(() => { load(); fetchProfessionals(); }, [load, fetchProfessionals]);

  const openForm = (s: ServiceItem | null) => {
    setEditing(s);
    setForm(s ? {
      name: s.name, durationMin: String(s.durationMin), price: s.price === null ? "" : String(s.price).replace(".", ","), active: s.active, professionalIds: s.professionals.map((p) => p.id),
      onlineVisible: s.onlineVisible ?? true, hidePrice: s.hidePrice ?? false,
      depositMode: !s.deposit ? "inherit" : !s.deposit.enabled ? "off" : "fixed",
      depositAmount: s.deposit?.enabled && s.deposit.kind === "fixed" && s.deposit.value ? (s.deposit.value / 100).toFixed(2).replace(".", ",") : "",
    } : EMPTY);
    setErrors({});
    setFormOpen(true);
  };

  // ?new=1 (command palette) opens the create dialog, then the param is dropped.
  useEffect(() => {
    if (sp.get("new") !== null) { openForm(null); router.replace(pathname, { scroll: false }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  const handleSave = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const e: FormErrors = {};
    if (!form.name.trim()) e.name = t("errors.name");
    if (!form.durationMin) e.durationMin = t("errors.duration");
    const price = form.price.trim() === "" ? null : Number(form.price.replace(",", "."));
    if (price !== null && !(price >= 0 && Math.round(price * 100) / 100 === price)) e.price = t("errors.price");
    const depositCents = Math.round(Number(form.depositAmount.replace(",", ".")) * 100);
    if (form.depositMode === "fixed" && !(depositCents >= 1)) e.depositAmount = t("errors.depositAmount");
    setErrors(e);
    if (Object.keys(e).length) return;
    setSubmitting(true);
    const deposit = form.depositMode === "inherit" ? null : form.depositMode === "off" ? { enabled: false } : { enabled: true, kind: "fixed" as const, value: depositCents };
    const body = {
      name: form.name.trim(), durationMin: Number(form.durationMin), ...(price !== null ? { price } : editing ? { price: null } : {}), active: form.active, professionalIds: form.professionalIds,
      onlineVisible: form.onlineVisible, hidePrice: form.hidePrice, deposit,
    };
    try {
      if (editing) await updateService(editing.id, body);
      else await createService(body);
      toast.success(t("toasts.saved"));
      setFormOpen(false);
      load();
    } catch (err) {
      console.error("Error saving service:", err);
      toast.error(t("toasts.saveFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (s: ServiceItem) => {
    try {
      await updateService(s.id, { active: !s.active });
      toast.success(t(s.active ? "toasts.deactivated" : "toasts.activated"));
      load();
    } catch (err) {
      console.error("Error toggling service:", err);
      toast.error(t("toasts.saveFailed"));
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteService(toDelete.id);
      setServices((list) => list.filter((s) => s.id !== toDelete.id));
      toast.success(t("toasts.deleted"));
    } catch (err) {
      console.error("Error deleting service:", err);
      toast.error(t("toasts.deleteFailed"));
    } finally {
      setToDelete(null);
    }
  };

  const toggleProfessional = (id: string) =>
    setForm((f) => ({ ...f, professionalIds: f.professionalIds.includes(id) ? f.professionalIds.filter((x) => x !== id) : [...f.professionalIds, id] }));

  const showTable = status === "loading" || (status === "ok" && services.length > 0);
  const newButton = <Button onClick={() => openForm(null)}><Plus aria-hidden /> {t("buttons.new")}</Button>;

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} actions={newButton} />

      {status === "error" && <ErrorState title={t("loadError")} retryLabel={t("retry")} onRetry={load} />}

      {status === "ok" && services.length === 0 && (
        <EmptyState icon={<Tag aria-hidden />} title={t("empty.title")} description={t("empty.description")} action={newButton} />
      )}

      {showTable && (
        <div className="overflow-x-auto rounded-xl border border-border bg-white">
          <Table className="min-w-[800px]">
            <TableHeader>
              <TableRow className="hover:bg-[#F9FBFB]">
                <TableHead className={th}>{t("table.name")}</TableHead>
                <TableHead className={th}>{t("table.duration")}</TableHead>
                <TableHead className={th}>{t("table.price")}</TableHead>
                <TableHead className={th}>{t("table.professionals")}</TableHead>
                <TableHead className={th}>{t("table.whatsapp")}</TableHead>
                <TableHead className={th} aria-label={t("table.actions")} />
              </TableRow>
            </TableHeader>
            <TableBody aria-busy={status === "loading"}>
              {status === "loading" && [0, 1, 2, 3].map((n) => (
                <TableRow key={n} aria-hidden>
                  <TableCell className={td}><Skeleton className="h-4 w-36" /></TableCell>
                  <TableCell className={td}><Skeleton className="h-4 w-16" /></TableCell>
                  <TableCell className={td}><Skeleton className="h-4 w-16" /></TableCell>
                  <TableCell className={td}><Skeleton className="h-4 w-44" /></TableCell>
                  <TableCell className={td}><Skeleton className="h-5 w-24" /></TableCell>
                  <TableCell className={td}><Skeleton className="ml-auto h-4 w-8" /></TableCell>
                </TableRow>
              ))}
              {status === "ok" && services.map((s) => {
                const wa = whatsappState(s);
                return (
                  <TableRow key={s.id} data-inactive={!s.active || undefined}>
                    <th scope="row" className={cn(td, "text-left font-normal", !s.active && "opacity-65")}>
                      <span className="font-semibold text-foreground">{s.name}</span>
                      {!s.active && <Pill tone="off" className="ml-2">{t("wa.inactive")}</Pill>}
                    </th>
                    <TableCell className={cn(td, "text-foreground", !s.active && "opacity-65")}>{fmtDuration(s.durationMin)}</TableCell>
                    <TableCell className={cn(td, s.price === null ? "text-muted" : "text-foreground", !s.active && "opacity-65")}>
                      {s.price === null ? t("table.noPrice") : money.format(s.price)}
                    </TableCell>
                    <TableCell className={cn(td, s.professionals.length ? "text-foreground" : "text-muted", !s.active && "opacity-65")}>
                      {s.professionals.length ? s.professionals.map((p) => p.name).join(", ") : t("table.none")}
                    </TableCell>
                    <TableCell className={td}>
                      <Pill tone={WA_TONE[wa]}>
                        {wa === "available" && <Check className="size-3" aria-hidden />}
                        {wa === "noHours" && <TriangleAlert className="size-3" aria-hidden />}
                        {t(`wa.${wa}`)}
                      </Pill>
                    </TableCell>
                    <TableCell className={`${td} text-right`}>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          aria-label={t("buttons.actions", { name: s.name })}
                          className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-primary-tint hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          <MoreHorizontal className="size-[18px]" aria-hidden />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
                          <DropdownMenuItem onSelect={() => later(() => openForm(s))}>{t("menu.edit")}</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => toggleActive(s)}>{t(s.active ? "menu.deactivate" : "menu.activate")}</DropdownMenuItem>
                          <DropdownMenuItem className="text-danger" onSelect={() => later(() => setToDelete(s))}>{t("menu.delete")}</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? t("modal.edit") : t("modal.create")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} noValidate className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="svc-name">{t("form.name")}</Label>
              <Input id="svc-name" value={form.name} aria-invalid={!!errors.name} aria-describedby={errors.name ? "svc-name-err" : undefined}
                className={cn(errors.name && "border-danger")} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              {errors.name && <p id="svc-name-err" className="text-[13px] text-danger">{errors.name}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="svc-duration">{t("form.duration")}</Label>
              <select id="svc-duration" value={form.durationMin} aria-invalid={!!errors.durationMin} aria-describedby={errors.durationMin ? "svc-duration-err" : "svc-duration-help"}
                className={cn(control, errors.durationMin ? "border-danger" : "border-input-border")} onChange={(e) => setForm((f) => ({ ...f, durationMin: e.target.value }))}>
                <option value="">{t("form.durationPlaceholder")}</option>
                {DURATIONS.map((d) => <option key={d} value={d}>{fmtDuration(d)}</option>)}
              </select>
              {errors.durationMin
                ? <p id="svc-duration-err" className="text-[13px] text-danger">{errors.durationMin}</p>
                : <p id="svc-duration-help" className="text-[13px] text-muted">{t("form.durationHelp")}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="svc-price">{t("form.price")}</Label>
              <Input id="svc-price" inputMode="decimal" value={form.price} placeholder={t("form.pricePlaceholder")} aria-invalid={!!errors.price} aria-describedby={errors.price ? "svc-price-err" : "svc-price-help"}
                className={cn(errors.price && "border-danger")} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
              {errors.price
                ? <p id="svc-price-err" className="text-[13px] text-danger">{errors.price}</p>
                : <p id="svc-price-help" className="text-[13px] text-muted">{t("form.priceHelp")}</p>}
            </div>
            <fieldset className="space-y-1">
              <legend className="mb-1 text-sm font-medium">{t("form.professionals")}</legend>
              {professionals.map((p) => (
                <label key={p.id} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-primary" checked={form.professionalIds.includes(p.id)} onChange={() => toggleProfessional(p.id)} />
                  <span>{p.name}</span>
                  {!p.workingHours?.length && <span className="text-[13px] font-semibold text-status-faltou">{t("form.noHours")}</span>}
                </label>
              ))}
            </fieldset>
            <div>
              <Switch checked={form.active} onCheckedChange={(v) => setForm((f) => ({ ...f, active: v }))} label={t("form.active")} />
              <p className="text-[13px] text-muted">{t("form.activeHelp")}</p>
            </div>
            <fieldset className="space-y-2 border-t border-border pt-3">
              <legend className="text-sm font-semibold text-foreground">{t("form.online")}</legend>
              <Switch checked={form.onlineVisible} onCheckedChange={(v) => setForm((f) => ({ ...f, onlineVisible: v }))} label={t("form.onlineVisible")} />
              <Switch checked={form.hidePrice} onCheckedChange={(v) => setForm((f) => ({ ...f, hidePrice: v }))} label={t("form.hidePrice")} />
              <Label htmlFor="svc-deposit">{t("form.deposit")}</Label>
              <select id="svc-deposit" value={form.depositMode} onChange={(e) => setForm((f) => ({ ...f, depositMode: e.target.value as DepositMode }))}
                className="h-10 w-full rounded-lg border border-input-border bg-white px-3 text-sm">
                <option value="inherit">{t("form.depositInherit")}</option>
                <option value="off">{t("form.depositOff")}</option>
                <option value="fixed">{t("form.depositFixed")}</option>
              </select>
              {form.depositMode === "fixed" && (
                <div className="space-y-1.5">
                  <Label htmlFor="svc-deposit-amount">{t("form.depositAmount")}</Label>
                  <Input id="svc-deposit-amount" inputMode="decimal" placeholder="20,00" value={form.depositAmount} aria-invalid={!!errors.depositAmount}
                    aria-describedby={errors.depositAmount ? "svc-dep-err" : undefined} className={cn(errors.depositAmount && "border-danger")}
                    onChange={(e) => setForm((f) => ({ ...f, depositAmount: e.target.value }))} />
                  {errors.depositAmount && <p id="svc-dep-err" className="text-[13px] text-danger">{errors.depositAmount}</p>}
                </div>
              )}
            </fieldset>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={submitting}>{t("buttons.cancel")}</Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
                {submitting ? t("buttons.saving") : t("buttons.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("delete.title", { name: toDelete?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("delete.body")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("delete.keep")}</AlertDialogCancel>
            <AlertDialogAction className="bg-danger text-white hover:bg-danger/90" onClick={confirmDelete}>{t("delete.confirm")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function ServicesPage() {
  return <Suspense><ServicesContent /></Suspense>;
}
