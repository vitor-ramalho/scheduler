"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { LogOut, Menu, Plus, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useUserStore } from "@/store/userStore";
import { useUiStore } from "@/store/uiStore";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MobileNav } from "@/components/ui/sidebar";

const TITLES: [string, string][] = [
  ["/dashboard/calendar", "calendar"],
  ["/dashboard/clients", "clients"],
  ["/dashboard/professionals", "professionals"],
  ["/dashboard/services", "services"],
  ["/dashboard/lembretes", "lembretes"],
  ["/dashboard/agendamento-online", "agendamentoOnline"],
  ["/dashboard/integracoes", "integracoes"],
  ["/dashboard/comissoes", "comissoes"],
];

export default function Header() {
  const t = useTranslations("Shell");
  const pathname = usePathname();
  const { user } = useUserStore();
  const { setLogout } = useAuth();
  const openSearch = useUiStore((s) => s.openSearch);
  const openNewAppointment = useUiStore((s) => s.openNewAppointment);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isMac, setIsMac] = useState(false);
  useEffect(() => setIsMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);

  useEffect(() => setDrawerOpen(false), [pathname]);

  const titleKey = TITLES.find(([p]) => pathname.startsWith(p))?.[1] ?? "dashboard";
  const initials = `${user?.firstName?.[0] ?? ""}${user?.lastName?.[0] ?? ""}`.toUpperCase();

  return (
    <header className="print:hidden flex min-h-16 flex-wrap items-center gap-x-4 gap-y-3 border-b border-border bg-surface px-6 py-3 max-sm:px-4">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="size-11 md:hidden"
          aria-label={t("openMenu")}
          onClick={() => setDrawerOpen(true)}
        >
          <Menu className="size-5" />
        </Button>
        <h1 className="text-lg font-semibold text-foreground">{t(`nav.${titleKey}`)}</h1>
      </div>
      <MobileNav open={drawerOpen} onOpenChange={setDrawerOpen} />

      <div className="ml-auto flex items-center gap-3">
        <button
          type="button"
          onClick={openSearch}
          aria-label={t("searchShort")}
          className="flex h-10 items-center gap-2 rounded-lg border border-input-border bg-ground px-3 text-sm text-muted outline-none focus-visible:ring-2 focus-visible:ring-primary md:w-[340px] md:max-w-[340px]"
        >
          <Search className="size-4 shrink-0" aria-hidden />
          <span className="hidden flex-1 truncate text-left md:block">{t("search")}</span>
          <kbd className="hidden rounded border border-input-border bg-white px-1.5 text-xs md:block">{isMac ? "⌘ K" : "Ctrl K"}</kbd>
        </button>

        <Button onClick={() => openNewAppointment()} aria-label={t("newAppointment")}>
          <Plus className="size-4 sm:mr-2" aria-hidden />
          <span className="max-sm:hidden">{t("newAppointment")}</span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={t("account")}
            className="flex size-10 items-center justify-center rounded-full bg-primary-tint-strong text-sm font-semibold text-primary-hover outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            {initials}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel className="font-normal">
              <div className="font-semibold">{user?.firstName} {user?.lastName}</div>
              <div className="text-xs text-muted">{user?.email}</div>
              {user?.organization && <div className="text-xs text-muted">{user.organization.name}</div>}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setLogout()}>
              <LogOut className="mr-2 size-4" aria-hidden />
              {t("logout")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
