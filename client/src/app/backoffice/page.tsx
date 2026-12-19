"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Building2, Loader2, Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { backofficeService, type BackofficeStats, type OrganizationStats } from "@/services/backofficeService";
import { cn } from "@/lib/utils";

type Status = "loading" | "error" | "ok";
const th = "h-10 bg-ground px-4 text-xs font-semibold uppercase tracking-wide text-muted";
const td = "px-4 py-3 align-middle";
// search is client-side: the API has no query parameter and returns the whole list
const matches = (o: OrganizationStats, q: string) =>
  [o.name, o.slug, o.email].some((v) => v?.toLowerCase().includes(q));

function StatusBadge({ enabled }: { enabled: boolean }) {
  const t = useTranslations("Backoffice.status");
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        enabled ? "bg-primary-tint-strong text-primary-hover" : "bg-danger-tint text-danger",
      )}
    >
      {enabled ? t("enabled") : t("disabled")}
    </span>
  );
}

export default function BackofficePage() {
  const t = useTranslations("Backoffice");
  const format = useFormatter();
  const [status, setStatus] = useState<Status>("loading");
  const [stats, setStats] = useState<BackofficeStats | null>(null);
  const [orgs, setOrgs] = useState<OrganizationStats[]>([]);
  const [query, setQuery] = useState("");
  const [toDisable, setToDisable] = useState<OrganizationStats | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<"disable" | "enable" | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const [s, o] = await Promise.all([backofficeService.getStats(), backofficeService.getOrganizations()]);
      setStats(s);
      setOrgs(o);
      setStatus("ok");
    } catch {
      setStatus("error");
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => (q ? orgs.filter((o) => matches(o, q)) : orgs), [orgs, q]);

  const setEnabled = async (org: OrganizationStats, enable: boolean) => {
    setBusyId(org.id);
    setActionError(null);
    try {
      await (enable ? backofficeService.enableOrganization(org.id) : backofficeService.disableOrganization(org.id));
      setOrgs((list) => list.map((o) => (o.id === org.id ? { ...o, enabled: enable } : o)));
      setStats((s) => s && { ...s, enabledOrganizations: s.enabledOrganizations + (enable ? 1 : -1), disabledOrganizations: s.disabledOrganizations + (enable ? -1 : 1) });
    } catch {
      setActionError(enable ? "enable" : "disable");
    } finally {
      setBusyId(null);
    }
  };

  const actionFor = (o: OrganizationStats) =>
    o.enabled ? (
      <Button variant="outline" size="sm" className="whitespace-nowrap" disabled={busyId === o.id} aria-label={t("actions.disableAria", { name: o.name })} onClick={() => setToDisable(o)}>
        {busyId === o.id && <Loader2 className="mr-2 size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
        {t("actions.disable")}
      </Button>
    ) : (
      <Button size="sm" className="whitespace-nowrap" disabled={busyId === o.id} aria-label={t("actions.releaseAria", { name: o.name })} onClick={() => setEnabled(o, true)}>
        {busyId === o.id && <Loader2 className="mr-2 size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
        {t("actions.release")}
      </Button>
    );

  const dash = (v?: string) => v || "—";
  const created = (o: OrganizationStats) => format.dateTime(new Date(o.createdAt), { dateStyle: "short" });

  if (status === "error") {
    return <ErrorState title={t("error.title")} description={t("error.description")} onRetry={load} />;
  }

  const stat = (label: string, value?: number) => (
    <div className="rounded-xl border border-border bg-surface px-4 py-3.5">
      {value === undefined ? <Skeleton className="mb-1.5 h-6 w-1/2" /> : <b className="block text-2xl text-foreground">{value}</b>}
      {value === undefined ? <Skeleton className="h-3 w-4/5" /> : <span className="text-[13px] text-muted">{label}</span>}
    </div>
  );
  const loading = status === "loading";

  return (
    <div className="space-y-5">
      {actionError && (
        <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-tint p-3 text-sm text-danger">
          <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden />
          {t(`toggleError.${actionError}`)}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5" aria-busy={loading}>
        {stat(t("stats.total"), stats?.totalOrganizations)}
        {stat(t("stats.enabled"), stats?.enabledOrganizations)}
        {stat(t("stats.disabled"), stats?.disabledOrganizations)}
        {stat(t("stats.users"), stats?.totalUsers)}
        {stat(t("stats.appointments"), stats?.totalAppointments)}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="border-b border-border p-4">
          <div className="relative w-[340px] max-w-full">
            <Label htmlFor="org-search" className="sr-only">{t("search.label")}</Label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input id="org-search" type="search" className="bg-ground pl-9" value={query} placeholder={t("search.placeholder")} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>

        {loading && (
          <div aria-hidden>
            {[0, 1, 2].map((n) => (
              <div key={n} className="flex items-center gap-4 border-b border-border p-4 last:border-0">
                <div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-1/4" /></div>
                <Skeleton className="h-6 w-20 rounded-full" />
              </div>
            ))}
          </div>
        )}

        {!loading && orgs.length === 0 && (
          <EmptyState className="rounded-none border-0" icon={<Building2 aria-hidden />} title={t("empty.title")} description={t("empty.description")} />
        )}

        {!loading && orgs.length > 0 && filtered.length === 0 && (
          <EmptyState className="rounded-none border-0" icon={<Building2 aria-hidden />} title={t("noResults.title")} description={t("noResults.description", { q: query.trim() })} />
        )}

        {!loading && filtered.length > 0 && (
          <>
            <div className="max-md:hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className={th}>{t("table.organization")}</TableHead>
                    <TableHead className={th}>{t("table.contact")}</TableHead>
                    <TableHead className={`${th} text-right`}>{t("table.users")}</TableHead>
                    <TableHead className={`${th} text-right`}>{t("table.clients")}</TableHead>
                    <TableHead className={`${th} text-right`}>{t("table.appointments")}</TableHead>
                    <TableHead className={th}>{t("table.createdAt")}</TableHead>
                    <TableHead className={th}>{t("table.status")}</TableHead>
                    <TableHead className={th}><span className="sr-only">{t("table.actions")}</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell className={td}>
                        <div className="font-semibold text-foreground">{o.name}</div>
                        <div className="text-muted">{o.slug}</div>
                      </TableCell>
                      <TableCell className={td}>
                        <div className="text-foreground">{dash(o.email)}</div>
                        <div className="text-muted">{dash(o.phone)}</div>
                      </TableCell>
                      <TableCell className={`${td} text-right tabular-nums`}>{o.usersCount}</TableCell>
                      <TableCell className={`${td} text-right tabular-nums`}>{o.clientsCount}</TableCell>
                      <TableCell className={`${td} text-right tabular-nums`}>{o.appointmentsCount}</TableCell>
                      <TableCell className={`${td} tabular-nums text-foreground`}>{created(o)}</TableCell>
                      <TableCell className={td}><StatusBadge enabled={o.enabled} /></TableCell>
                      <TableCell className={`${td} text-right`}>{actionFor(o)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="md:hidden">
              {filtered.map((o) => (
                <li key={o.id} className="border-b border-border p-4 last:border-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="break-words font-semibold text-foreground">{o.name}</div>
                      <div className="break-all text-muted">{o.slug}</div>
                    </div>
                    <StatusBadge enabled={o.enabled} />
                  </div>
                  <div className="mt-1.5 break-all text-muted">{dash(o.email)} · {dash(o.phone)}</div>
                  <div className="mt-2 flex flex-wrap gap-x-3.5 text-[13px] text-muted">
                    <span>{t("counts.users", { count: o.usersCount })}</span>
                    <span>{t("counts.clients", { count: o.clientsCount })}</span>
                    <span>{t("counts.appointments", { count: o.appointmentsCount })}</span>
                  </div>
                  <div className="mt-1 text-[13px] text-muted">{t("createdOn", { date: created(o) })}</div>
                  <div className="mt-3">{actionFor(o)}</div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <AlertDialog open={!!toDisable} onOpenChange={(open) => !open && setToDisable(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirm.title", { name: toDisable?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("confirm.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("confirm.cancel")}</AlertDialogCancel>
            <AlertDialogAction className="bg-danger text-white hover:bg-danger/90" onClick={() => toDisable && setEnabled(toDisable, false)}>
              {t("confirm.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
