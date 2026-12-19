"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarDays, CalendarPlus, Contact, LayoutDashboard, Search, UserPlus, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fetchClients, type Client } from "@/services/clientService";
import { useProfessionalStore } from "@/store/professionalStore";
import { useUiStore } from "@/store/uiStore";

type Group = "clients" | "professionals" | "pages" | "actions";
interface Item {
  id: string;
  group: Group;
  label: string;
  sub: string;
  initials?: string;
  icon?: LucideIcon;
  run: () => void;
}

const MAX_PER_GROUP = 6;
const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const digits = (s: string) => s.replace(/\D/g, "");
const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export default function CommandPalette() {
  const t = useTranslations("Palette");
  const tn = useTranslations("Shell.nav");
  const tShell = useTranslations("Shell");
  const router = useRouter();
  const open = useUiStore((s) => s.searchOpen);
  const openSearch = useUiStore((s) => s.openSearch);
  const closeSearch = useUiStore((s) => s.closeSearch);
  const openNewAppointment = useUiStore((s) => s.openNewAppointment);
  const { professionals, fetchProfessionals } = useProfessionalStore();

  // shortcut: filtering is client-side over the full lists; move to a search endpoint when clients grow to thousands.
  const [clients, setClients] = useState<Client[] | null>(null);
  const [clientsError, setClientsError] = useState(false);
  const [profsLoaded, setProfsLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const loadClients = useCallback(() => {
    setClientsError(false);
    fetchClients().then(setClients).catch(() => setClientsError(true));
  }, []);

  // Ctrl/⌘+K toggles; registered once.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const st = useUiStore.getState();
        if (st.searchOpen) st.closeSearch();
        else st.openSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSearch]);

  // Load once per session (on first open), not per keystroke.
  useEffect(() => {
    if (!open) {
      setQuery("");
      setActive(0);
      return;
    }
    if (clients === null && !clientsError) loadClients();
    if (!profsLoaded) {
      setProfsLoaded(true);
      fetchProfessionals();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const go = useCallback((fn: () => void) => () => { closeSearch(); fn(); }, [closeSearch]);

  const items = useMemo<Item[]>(() => {
    const q = norm(query.trim());
    const qd = digits(query);
    const has = q.length > 0;
    const pages: Item[] = ([
      ["dashboard", "/dashboard", LayoutDashboard],
      ["calendar", "/dashboard/calendar", CalendarDays],
      ["clients", "/dashboard/clients", Users],
      ["professionals", "/dashboard/professionals", Contact],
    ] as const).map(([k, href, icon]) => ({
      id: `page-${k}`, group: "pages", label: tn(k), sub: t("kind.page"), icon,
      run: go(() => router.push(href)),
    }));
    const actions: Item[] = [
      { id: "act-appt", group: "actions", label: tShell("newAppointment"), sub: t("kind.action"), icon: CalendarPlus, run: go(() => openNewAppointment()) },
      { id: "act-client", group: "actions", label: t("newClient"), sub: t("kind.action"), icon: UserPlus, run: go(() => router.push("/dashboard/clients")) },
    ];
    const match = (list: Item[]) => (has ? list.filter((i) => norm(i.label).includes(q)) : list);
    const cl: Item[] = !has ? [] : (clients ?? [])
      .filter((c) =>
        norm(c.name).includes(q) ||
        (qd !== "" && (digits(c.phone ?? "").includes(qd) || digits(c.identifier ?? "").includes(qd))) ||
        norm(c.identifier ?? "").includes(q))
      .map((c) => ({
        id: `client-${c.id}`, group: "clients" as const, label: c.name,
        sub: `${t("kind.client")} · ${c.phone}`, initials: initialsOf(c.name),
        run: go(() => router.push(`/dashboard/clients?q=${encodeURIComponent(c.name)}`)),
      }));
    const pr: Item[] = !has ? [] : professionals
      .filter((p) => norm(p.name).includes(q))
      .map((p) => ({
        id: `prof-${p.id}`, group: "professionals" as const, label: p.name,
        sub: t("kind.professional"), initials: initialsOf(p.name),
        run: go(() => router.push(`/dashboard/calendar?professional=${p.id}`)),
      }));
    const order = has ? [cl, pr, match(pages), match(actions)] : [actions, pages];
    return order.flatMap((l) => l.slice(0, MAX_PER_GROUP));
  }, [query, clients, professionals, go, router, openNewAppointment, t, tn, tShell]);

  const hasQuery = query.trim() !== "";
  const loadingClients = hasQuery && clients === null && !clientsError;
  const loadingProfs = hasQuery && !profsLoaded;
  const noResults = hasQuery && items.length === 0 && !loadingClients && !clientsError;
  const activeIdx = Math.min(active, Math.max(items.length - 1, 0));

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!items.length) return;
      const d = e.key === "ArrowDown" ? 1 : -1;
      setActive((activeIdx + d + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      items[activeIdx]?.run();
    }
  };

  const groupsShown: Group[] = hasQuery ? ["clients", "professionals", "pages", "actions"] : ["actions", "pages"];

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? openSearch() : closeSearch())}>
      <DialogContent
        aria-describedby={undefined}
        className="top-24 z-50 flex max-h-[min(560px,calc(100vh-120px))] w-[calc(100%-32px)] max-w-[640px] -translate-y-0 flex-col overflow-hidden rounded-[14px] p-0 shadow-2xl"
      >
        <div className="sr-only"><DialogTitle>{t("title")}</DialogTitle></div>
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
          <Search className="size-5 shrink-0 text-muted" aria-hidden />
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={items[activeIdx] ? `palette-${items[activeIdx].id}` : undefined}
            aria-label={t("title")}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0); }}
            onKeyDown={onKeyDown}
            placeholder={t("placeholder")}
            className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted"
          />
          <kbd className="rounded border border-input-border bg-ground px-1.5 text-xs text-muted">Esc</kbd>
        </div>

        <div id="palette-list" role="listbox" aria-label={t("title")} className="min-h-0 flex-1 overflow-y-auto p-2">
          {groupsShown.map((g) => {
            const rows = items.filter((i) => i.group === g);
            const skeleton = (g === "clients" && loadingClients) || (g === "professionals" && loadingProfs);
            const err = g === "clients" && hasQuery && clientsError;
            if (!rows.length && !skeleton && !err) return null;
            return (
              <div key={g} role="group" aria-label={t(`groups.${g}`)} className="mb-1">
                <div className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">{t(`groups.${g}`)}</div>
                {skeleton && [0, 1].map((n) => (
                  <div key={n} className="flex min-h-11 items-center gap-3 px-3" aria-hidden>
                    <Skeleton className="size-7 rounded-full" />
                    <Skeleton className="h-4 w-40" />
                  </div>
                ))}
                {err && (
                  <div role="alert" className="px-3 py-2 text-sm text-muted">
                    {t("loadError")}{" "}
                    <button type="button" onClick={loadClients} className="font-medium text-primary-hover underline">{t("retry")}</button>
                  </div>
                )}
                {rows.map((it) => {
                  const idx = items.indexOf(it);
                  const on = idx === activeIdx;
                  return (
                    <div
                      key={it.id}
                      id={`palette-${it.id}`}
                      role="option"
                      aria-selected={on}
                      onMouseMove={() => setActive(idx)}
                      onClick={it.run}
                      className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3", on && "bg-primary-tint")}
                    >
                      {it.initials ? (
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-tint-strong text-xs font-semibold text-primary-hover">{it.initials}</span>
                      ) : it.icon ? (
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-ground text-muted [&_svg]:size-4"><it.icon aria-hidden /></span>
                      ) : null}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">{it.label}</span>
                        <span className="block truncate text-xs text-muted">{it.sub}</span>
                      </span>
                      {on && <kbd className="rounded border border-input-border bg-white px-1.5 text-xs text-muted">Enter</kbd>}
                    </div>
                  );
                })}
              </div>
            );
          })}
          {noResults && (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <p className="text-sm font-semibold text-foreground">{t("noResults", { q: query.trim() })}</p>
              <p className="mt-1 text-sm text-muted">{t("hint")}</p>
              <Button
                className="mt-4"
                onClick={go(() => router.push(`/dashboard/clients?new=${encodeURIComponent(query.trim())}`))}
              >
                {t("register", { q: query.trim() })}
              </Button>
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-border bg-[#F9FBFB] px-4 py-2 text-xs text-muted">{t("footer")}</div>
      </DialogContent>
    </Dialog>
  );
}
