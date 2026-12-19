"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Building2, Calendar, LogOut, Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import AdminGuard from "@/components/AdminGuard";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/hooks/useAuth";
import { useUserStore } from "@/store/userStore";

function Brand() {
  const t = useTranslations("Backoffice");
  return (
    <div className="flex items-center gap-3 px-1 pb-4">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-primary">
        <Calendar className="size-5 text-white" aria-hidden />
      </div>
      <div className="min-w-0">
        <div className="text-[15px] font-bold leading-tight text-foreground">{t("brand")}</div>
        <div className="truncate text-xs text-muted">{t("subtitle")}</div>
      </div>
    </div>
  );
}

// Single entry on purpose: the backoffice has no other pages yet.
function NavLinks() {
  const t = useTranslations("Backoffice");
  return (
    <nav aria-label={t("nav.main")} className="flex flex-col gap-1">
      <span
        aria-current="page"
        className="flex h-11 items-center gap-3 rounded-lg bg-primary-tint px-3 text-sm font-semibold text-primary-hover"
      >
        <Building2 className="size-5 shrink-0" aria-hidden />
        {t("nav.organizations")}
      </span>
    </nav>
  );
}

export default function BackofficeLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Backoffice");
  const { setLogout } = useAuth();
  const user = useUserStore((s) => s.user);
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => setDrawerOpen(false), [pathname]);
  const initials = `${user?.firstName?.[0] ?? ""}${user?.lastName?.[0] ?? ""}`.toUpperCase();

  return (
    <AdminGuard>
      <div className="flex min-h-screen bg-ground">
        <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface px-3 py-4 md:flex">
          <Brand />
          <NavLinks />
          <Button variant="ghost" className="mt-auto h-11 justify-start gap-3 px-3 font-medium" onClick={() => setLogout()}>
            <LogOut className="size-5" aria-hidden />
            {t("logout")}
          </Button>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex min-h-16 items-center gap-3 border-b border-border bg-surface px-6 py-3 max-sm:px-4">
            <Button variant="ghost" size="icon" className="size-11 md:hidden" aria-label={t("openMenu")} onClick={() => setDrawerOpen(true)}>
              <Menu className="size-5" />
            </Button>
            <h1 className="flex-1 text-lg font-semibold text-foreground">{t("title")}</h1>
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
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setLogout()}>
                  <LogOut className="mr-2 size-4" aria-hidden />
                  {t("logout")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </header>
          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <SheetContent side="left" className="w-[300px] max-w-[85vw] bg-surface px-3 py-4 sm:max-w-[300px]">
              <SheetTitle className="sr-only">{t("nav.main")}</SheetTitle>
              <Brand />
              <NavLinks />
            </SheetContent>
          </Sheet>
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </div>
      </div>
    </AdminGuard>
  );
}
