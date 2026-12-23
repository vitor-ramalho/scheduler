"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Mail, Pencil, Phone, Plus, Trash2, UserRound } from "lucide-react";
import toast from "react-hot-toast";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useProfessionalStore } from "@/store/professionalStore";
import { deleteProfessional } from "@/services/professionalService";
import { colorFor } from "@/utils/professionalColors";
import ProfessionalsModal from "./ProfessionalsModal";
import { formatPhoneInput } from "@/utils/utils";

export interface Professional {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  workingHours?: { weekday: number; start: string; end: string }[];
  onlineVisible?: boolean;
  depositMode?: "inherit" | "off";
}

const EMPTY: Professional = { id: "", name: "", email: "", phone: "", workingHours: [] };

const iconBtn = "inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-primary-tint hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-primary";
const initials = (name: string) =>
  name.replace(/^\s*dra?\.?\s+/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

function ProfessionalsContent() {
  const t = useTranslations("ProfessionalsPage");
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { professionals, error, fetchProfessionals } = useProfessionalStore();
  const [loaded, setLoaded] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<Professional>(EMPTY);
  const [toDelete, setToDelete] = useState<Professional | null>(null);

  const load = useCallback(async () => {
    setLoaded(false);
    await fetchProfessionals();
    setLoaded(true);
  }, [fetchProfessionals]);

  useEffect(() => { load(); }, [load]);

  const openForm = (p: Professional | null) => {
    setForm(p ? { id: p.id, name: p.name, email: p.email ?? "", phone: (p.phone ?? "").replace(/\D/g, ""), workingHours: p.workingHours ?? [], onlineVisible: p.onlineVisible ?? true, depositMode: p.depositMode ?? "inherit" } : EMPTY);
    setFormOpen(true);
  };

  // ?new=1 (command palette / empty state) opens the create dialog, then the param is dropped.
  useEffect(() => {
    if (sp.get("new") !== null) {
      openForm(null);
      router.replace(pathname, { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteProfessional(toDelete.id);
      toast.success(t("toasts.deleted"));
      fetchProfessionals();
    } catch (err) {
      console.error("Error deleting professional:", err);
      toast.error(t("toasts.deleteFailed"));
    } finally {
      setToDelete(null);
    }
  };

  const status = !loaded ? "loading" : error ? "error" : "ok";
  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={status === "ok" && professionals.length ? t("subtitle", { count: professionals.length }) : undefined}
        actions={<Button onClick={() => openForm(null)}><Plus aria-hidden /> {t("buttons.new")}</Button>}
      />

      {status === "error" && <ErrorState title={t("loadError.title")} onRetry={load} />}

      {status === "ok" && professionals.length === 0 && (
        <EmptyState
          icon={<UserRound aria-hidden />}
          title={t("empty.title")}
          description={t("empty.description")}
          action={<Button onClick={() => openForm(null)}>{t("buttons.register")}</Button>}
        />
      )}

      {status === "loading" && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4" aria-busy="true">
          {[0, 1, 2].map((n) => (
            <div key={n} className="space-y-4 rounded-xl border border-border bg-white p-5" aria-hidden>
              <div className="flex items-center gap-3"><Skeleton className="size-12 rounded-full" /><Skeleton className="h-4 w-32" /></div>
              <Skeleton className="h-3 w-44" /><Skeleton className="h-3 w-28" /><Skeleton className="h-9 w-full" />
            </div>
          ))}
        </div>
      )}

      {status === "ok" && professionals.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
          {professionals.map((p, i) => {
            const c = colorFor(i);
            return (
              <li key={p.id} className="flex flex-col gap-4 rounded-xl border border-border bg-white p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-full text-base font-semibold" style={{ background: c.tint, color: c.ink }} data-testid="avatar" aria-hidden>
                    {initials(p.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[15px] font-semibold text-foreground">{p.name}</h3>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">
                      <span className="size-2.5 rounded-full" style={{ background: c.dot }} aria-hidden /> {t("agendaColor")}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <button type="button" className={iconBtn} aria-label={t("buttons.edit", { name: p.name })} title={t("buttons.edit", { name: p.name })} onClick={() => openForm(p)}><Pencil className="size-[18px]" aria-hidden /></button>
                    <button type="button" className={`${iconBtn} hover:!bg-[#FEE2E2] hover:!text-danger`} aria-label={t("buttons.remove", { name: p.name })} title={t("buttons.remove", { name: p.name })} onClick={() => setToDelete(p)}><Trash2 className="size-[18px]" aria-hidden /></button>
                  </div>
                </div>
                {(p.email || p.phone) && (
                  <div className="space-y-1.5 text-[13px] text-foreground">
                    {p.email && <p className="flex items-center gap-2"><Mail className="size-4 shrink-0 text-muted" aria-hidden /><span className="truncate">{p.email}</span></p>}
                    {p.phone && <p className="flex items-center gap-2"><Phone className="size-4 shrink-0 text-muted" aria-hidden />{formatPhoneInput(p.phone)}</p>}
                  </div>
                )}
                <Button variant="outline" className="mt-auto w-full" asChild>
                  <Link href={`/dashboard/calendar?professional=${p.id}`} aria-label={t("buttons.viewAgendaOf", { name: p.name })}>{t("buttons.viewAgenda")}</Link>
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <ProfessionalsModal isModalOpen={formOpen} setIsModalOpen={setFormOpen} currentProfessional={form} setCurrentProfessional={setForm} />

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("dialog.confirmDelete", { name: toDelete?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("dialog.deleteWarning")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("buttons.cancel")}</AlertDialogCancel>
            <AlertDialogAction className="bg-danger text-white hover:bg-danger/90" onClick={confirmDelete}>{t("buttons.delete")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function ProfessionalsPage() {
  return <Suspense><ProfessionalsContent /></Suspense>;
}
