'use client'

import { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarPlus, Eraser, Pencil, Plus, Search, Trash2, UserRound } from "lucide-react";
import toast from "react-hot-toast";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useUserStore } from "@/store/userStore";
import { Client, fetchClients, addClient, updateClient, deleteClient, anonymizeClient, duplicateOf, type ClientDuplicate } from "@/services/clientService";
import { useUiStore } from "@/store/uiStore";
import { cn } from "@/lib/utils";
import { clientMatches, digits, initialsOf } from "@/utils/search";
import { fmtDateTime } from "@/utils/dateUtils";
import { formatPhoneInput } from "@/utils/utils";

const PAGE_SIZE = 10;
const EMPTY_FORM = { name: "", email: "", phone: "", identifier: "", whatsappConsent: false };
type FormErrors = Partial<Record<"name" | "email" | "phone", string>>;

const formatCpf = (v?: string | null) =>
  v && /^\d{11}$/.test(v) ? v.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : v || "—";

const iconBtn = "inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-primary-tint hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-primary";

function ClientsContent() {
  const t = useTranslations("ClientsPage");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const openNewAppointment = useUiStore((s) => s.openNewAppointment);
  const clientsVersion = useUiStore((s) => s.clientsVersion);
  const uid = useId();

  const [clients, setClients] = useState<Client[]>([]);
  const [status, setStatus] = useState<"loading" | "error" | "ok">("loading");
  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [page, setPage] = useState(0);
  const lastWritten = useRef(sp.get("q") ?? "");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [form, setForm] = useState<Partial<Client>>(EMPTY_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [toDelete, setToDelete] = useState<Client | null>(null);
  const [toErase, setToErase] = useState<Client | null>(null);
  const isAdmin = useUserStore((s) => s.user?.orgRole) === "admin";
  const [dup, setDup] = useState<ClientDuplicate | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      setClients(await fetchClients());
      setStatus("ok");
    } catch (err) {
      console.error("Error fetching clients:", err);
      setStatus("error");
    }
  }, []);

  // clientsVersion bumps when a client is created elsewhere (appointment modal).
  useEffect(() => { load(); }, [load, clientsVersion]);

  const openForm = (client: Client | null, name = "") => {
    setEditing(client);
    setForm(client ? { name: client.name, email: client.email ?? "", phone: client.phone, identifier: client.identifier ?? "", whatsappConsent: !!client.whatsappConsentAt && !client.whatsappOptOutAt } : { ...EMPTY_FORM, name });
    setErrors({});
    setDup(null);
    setFormOpen(true);
  };

  const writeQuery = (q: string) => {
    lastWritten.current = q;
    router.replace(q ? `${pathname}?q=${encodeURIComponent(q)}` : pathname, { scroll: false });
  };
  const changeQuery = (q: string) => { setQuery(q); setPage(0); writeQuery(q); };

  // External navigation (command palette) while the page is mounted: prefill from ?q / open dialog from ?new.
  useEffect(() => {
    const q = sp.get("q");
    if (q !== null && q !== lastWritten.current) { lastWritten.current = q; setQuery(q); setPage(0); }
    const n = sp.get("new");
    if (n !== null) {
      openForm(null, n);
      router.replace(lastWritten.current ? `${pathname}?q=${encodeURIComponent(lastWritten.current)}` : pathname, { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  const q = query.trim();
  const filtered = useMemo(() => (q ? clients.filter((c) => clientMatches(c, q)) : clients), [clients, q]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const rows = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  const validate = (): FormErrors => {
    const e: FormErrors = {};
    if (!form.name?.trim()) e.name = t("form.required");
    if (form.email?.trim() && !/\S+@\S+\.\S+/.test(form.email)) e.email = t("form.emailInvalid");
    if (!form.phone?.trim()) e.phone = t("form.required");
    return e;
  };

  const handleSave = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setSubmitting(true);
    setDup(null);
    const body = { ...form, email: form.email?.trim() || null } as Client; // "" is not a valid e-mail for the API; null clears it
    // Send consent only when it changed: `false` wipes the audit trail on the API.
    if (editing && body.whatsappConsent === (!!editing.whatsappConsentAt && !editing.whatsappOptOutAt)) delete body.whatsappConsent;
    try {
      // An empty CPF is "no CPF": send null so the API never validates or stores "".
      const payload = { ...body, identifier: digits(body.identifier ?? "") || null } as Client;
      if (editing) await updateClient(editing.id!, payload);
      else await addClient(payload);
      toast.success(t(editing ? "notifications.clientUpdated" : "notifications.clientCreated"));
      setFormOpen(false);
      load();
    } catch (err) {
      const d = duplicateOf(err);
      if (d) setDup(d);
      else {
        console.error("Error saving client:", err);
        toast.error(t("errors.saveFailed"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteClient(toDelete.id!);
      setClients((cs) => cs.filter((c) => c.id !== toDelete.id));
      toast.success(t("notifications.clientDeleted"));
    } catch (err) {
      console.error("Error deleting client:", err);
      toast.error(t("errors.deleteFailed"));
    } finally {
      setToDelete(null);
    }
  };

  const confirmErase = async () => {
    if (!toErase) return;
    try {
      const done = await anonymizeClient(toErase.id!);
      setClients((cs) => cs.map((c) => (c.id === toErase.id ? { ...c, ...done } : c)));
      toast.success(t("notifications.clientErased"));
    } catch (err) {
      console.error("Error erasing client data:", err);
      toast.error(t("errors.eraseFailed"));
    } finally {
      setToErase(null);
    }
  };

  const openExisting = (id: string) => {
    const existing = clients.find((c) => c.id === id);
    if (existing) openForm(existing);
  };

  const field = (id: "name" | "email" | "phone" | "identifier", type = "text") => {
    const inputId = `${uid}-${id}`;
    const dupHere = dup?.field === id ? dup : null;
    const err = dupHere ? null : errors[id as keyof FormErrors];
    const describedBy = [id === "identifier" && `${inputId}-help`, (err || dupHere) && `${inputId}-err`].filter(Boolean).join(" ") || undefined;
    return (
      <div className="space-y-2">
        <Label htmlFor={inputId}>
          {t(`form.${id}`)}
          {id === "email" && <span className="font-normal text-muted"> {t("form.optional")}</span>}
        </Label>
        <Input
          id={inputId}
          type={type}
          value={id === "phone" ? formatPhoneInput(form.phone ?? "") ?? "" : form[id] ?? ""}
          maxLength={id === "identifier" ? 11 : id === "phone" ? 15 : undefined}
          inputMode={id === "identifier" ? "numeric" : id === "phone" ? "tel" : undefined}
          placeholder={id === "identifier" ? t("form.placeholders.identifier") : id === "email" ? t("form.placeholders.email") : undefined}
          required={id === "name" || id === "phone"}
          aria-required={id === "name" || id === "phone"}
          aria-invalid={!!err || !!dupHere}
          aria-describedby={describedBy}
          className={cn((err || dupHere) && "border-danger")}
          onChange={(e) => { setForm((f) => ({ ...f, [id]: id === "phone" ? digits(e.target.value).slice(0, 11) : e.target.value })); if (dup?.field === id) setDup(null); }}
        />
        {id === "identifier" && <p id={`${inputId}-help`} className="text-[13px] text-muted">{t("form.identifierHelper")}</p>}
        {err && <p id={`${inputId}-err`} className="text-[13px] text-danger">{err}</p>}
        {dupHere && (
          <p id={`${inputId}-err`} role="alert" className="text-[13px] text-danger">
            {t(`duplicate.${id as "phone" | "email"}`, { name: dupHere.existing.name })}{" "}
            <button type="button" className="font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => openExisting(dupHere.existing.id)}>{t("duplicate.open")}</button>
          </p>
        )}
      </div>
    );
  };

  const consentLine = () => {
    if (!editing?.whatsappConsentAt || !form.whatsappConsent) return null;
    const { date, time } = fmtDateTime(editing.whatsappConsentAt, locale);
    if (editing.whatsappConsentSource === "whatsapp") return t("consent.byClient", { date, time });
    return editing.whatsappConsentByName ? t("consent.byUser", { user: editing.whatsappConsentByName, date, time }) : t("consent.registered", { date, time });
  };
  const optOut = editing?.whatsappOptOutAt && !form.whatsappConsent ? fmtDateTime(editing.whatsappOptOutAt, locale) : null;

  const th = "h-10 bg-[#F9FBFB] px-4 text-xs font-semibold uppercase tracking-wide text-muted";
  const td = "px-4 py-3";
  const showTable = status === "loading" || (status === "ok" && clients.length > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={status === "ok" ? (clients.length ? t("subtitle.count", { count: clients.length }) : t("subtitle.none")) : undefined}
        actions={
          <>
            <div className="relative w-[320px] max-w-full">
              <Label htmlFor="client-search" className="sr-only">{t("search.label")}</Label>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <Input
                id="client-search"
                type="search"
                className="pl-9"
                value={query}
                placeholder={t("search.placeholder")}
                onChange={(e) => changeQuery(e.target.value)}
              />
            </div>
            <Button onClick={() => openForm(null)}><Plus aria-hidden /> {t("buttons.addClient")}</Button>
          </>
        }
      />

      {status === "error" && <ErrorState title={t("loadError.title")} onRetry={load} />}

      {status === "ok" && clients.length === 0 && (
        <EmptyState
          icon={<UserRound aria-hidden />}
          title={t("empty.title")}
          description={t("empty.description")}
          action={<Button onClick={() => openForm(null)}>{t("buttons.register")}</Button>}
        />
      )}

      {showTable && (
        <div className="overflow-x-auto rounded-xl border border-border bg-white">
          <Table className="min-w-[720px]">
            <TableHeader>
              <TableRow className="hover:bg-[#F9FBFB]">
                <TableHead className={th}>{t("table.name")}</TableHead>
                <TableHead className={th}>{t("table.phone")}</TableHead>
                <TableHead className={th}>{t("table.identifier")}</TableHead>
                <TableHead className={`${th} text-right`}>{t("table.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody aria-busy={status === "loading"}>
              {status === "loading" && [0, 1, 2, 3, 4, 5].map((n) => (
                <TableRow key={n} aria-hidden>
                  <TableCell className={td}>
                    <div className="flex items-center gap-3">
                      <Skeleton className="size-9 rounded-full" />
                      <div className="space-y-2"><Skeleton className="h-4 w-36" /><Skeleton className="h-3 w-44" /></div>
                    </div>
                  </TableCell>
                  <TableCell className={td}><Skeleton className="h-4 w-28" /></TableCell>
                  <TableCell className={td}><Skeleton className="h-4 w-28" /></TableCell>
                  <TableCell className={td}><Skeleton className="ml-auto h-4 w-24" /></TableCell>
                </TableRow>
              ))}
              {status === "ok" && rows.map((c) => (
                <TableRow key={c.id}>
                  <th scope="row" className={`${td} text-left font-normal`}>
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-tint text-[13px] font-semibold text-primary-hover" aria-hidden>{initialsOf(c.name)}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-foreground">{c.name}</span>
                        {c.email && <span className="block truncate text-[13px] text-muted">{c.email}</span>}
                      </span>
                    </div>
                  </th>
                  <TableCell className={`${td} tabular-nums text-foreground`}>{formatPhoneInput(c.phone)}</TableCell>
                  <TableCell className={`${td} tabular-nums text-foreground`}>{formatCpf(c.identifier)}</TableCell>
                  <TableCell className={`${td} text-right`}>
                    <div className="flex justify-end gap-1">
                      <button type="button" className={iconBtn} aria-label={t("buttons.schedule", { name: c.name })} title={t("buttons.schedule", { name: c.name })} onClick={() => openNewAppointment({ initialClient: c })}><CalendarPlus className="size-[18px]" aria-hidden /></button>
                      <button type="button" className={iconBtn} aria-label={t("buttons.edit", { name: c.name })} title={t("buttons.edit", { name: c.name })} onClick={() => openForm(c)}><Pencil className="size-[18px]" aria-hidden /></button>
                      <button type="button" className={`${iconBtn} hover:!bg-[#FEE2E2] hover:!text-danger`} aria-label={t("buttons.remove", { name: c.name })} title={t("buttons.remove", { name: c.name })} onClick={() => setToDelete(c)}><Trash2 className="size-[18px]" aria-hidden /></button>
                      {isAdmin && <button type="button" className={iconBtn} aria-label={t("buttons.erase", { name: c.name })} title={t("buttons.erase", { name: c.name })} onClick={() => setToErase(c)}><Eraser className="size-[18px]" aria-hidden /></button>}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {status === "ok" && filtered.length === 0 && (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <p className="text-base font-semibold text-foreground">{t("search.noResultsTitle", { q })}</p>
              <p className="mt-1 text-sm text-muted">{t("search.noResultsHint")}</p>
              <Button variant="outline" className="mt-5" onClick={() => changeQuery("")}>{t("search.clear")}</Button>
            </div>
          )}

          {status === "ok" && filtered.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted">
              <span>
                {q
                  ? t("search.results", { count: filtered.length, q })
                  : t("pagination.showing", { from: current * PAGE_SIZE + 1, to: current * PAGE_SIZE + rows.length, total: filtered.length })}
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>{t("pagination.prev")}</Button>
                <Button variant="outline" size="sm" disabled={current >= pageCount - 1} onClick={() => setPage(current + 1)}>{t("pagination.next")}</Button>
              </div>
            </div>
          )}
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? t("modal.editClient") : t("modal.addClient")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} noValidate className="space-y-4">
            {field("name")}
            {field("phone")}
            {field("email", "email")}
            {field("identifier")}
            <div>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
                <input type="checkbox" className="size-4 accent-primary" checked={!!form.whatsappConsent} onChange={(e) => setForm((f) => ({ ...f, whatsappConsent: e.target.checked }))} aria-describedby="consent-help" />
                {t("consent.label")}
              </label>
              <p id="consent-help" className="ml-6 text-[13px] text-muted">{consentLine() ?? t("consent.help")}</p>
              {optOut && <p role="note" className="ml-6 mt-2 rounded-lg border border-status-faltou/30 bg-status-faltou-tint px-3 py-2 text-[13px] text-status-faltou">{t("consent.optOut", optOut)}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={submitting}>{t("buttons.cancel")}</Button>
              <Button type="submit" disabled={submitting}>{submitting ? t("buttons.saving") : t("buttons.save")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toErase} onOpenChange={(o) => !o && setToErase(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("dialog.confirmErase", { name: toErase?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("dialog.eraseWarning")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("buttons.cancel")}</AlertDialogCancel>
            <AlertDialogAction className="bg-danger text-white hover:bg-danger/90" onClick={confirmErase}>{t("buttons.eraseConfirm")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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

export default function ClientsPage() {
  return <Suspense><ClientsContent /></Suspense>;
}
