"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Calendar,
  CalendarDays,
  Contact,
  Plug,
  Link2,
  LayoutDashboard,
  PanelLeft,
  Tag,
  Users,
  BarChart3,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/store/uiStore";
import { useUserStore } from "@/store/userStore";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

const NAV = [
  { href: "/dashboard", key: "dashboard", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/calendar", key: "calendar", icon: CalendarDays },
  { href: "/dashboard/clients", key: "clients", icon: Users },
  { href: "/dashboard/professionals", key: "professionals", icon: Contact },
  { href: "/dashboard/services", key: "services", icon: Tag },
  { href: "/dashboard/lembretes", key: "lembretes", icon: Bell },
  { href: "/dashboard/agendamento-online", key: "agendamentoOnline", icon: Link2 },
  { href: "/dashboard/integracoes", key: "integracoes", icon: Plug },
  { href: "/dashboard/comissoes", key: "comissoes", icon: BarChart3, adminOnly: true },
] as const;

function Brand({ collapsed }: { collapsed: boolean }) {
  const t = useTranslations("Shell");
  const orgName = useUserStore((s) => s.user?.organization?.name);
  return (
    <div className="flex items-center gap-3 px-1 pb-4">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-primary">
        <Calendar className="size-5 text-white" aria-hidden />
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <div className="text-[15px] font-bold leading-tight text-foreground">{t("brand")}</div>
          {orgName && <div className="truncate text-xs text-muted">{orgName}</div>}
        </div>
      )}
    </div>
  );
}

function NavLinks({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const t = useTranslations("Shell");
  const pathname = usePathname();
  const isAdmin = useUserStore((s) => s.user?.orgRole) === "admin";
  return (
    <nav aria-label={t("nav.main")} className="flex flex-col gap-1">
      {NAV.filter((item) => isAdmin || !("adminOnly" in item)).map(({ href, key, icon: Icon, ...rest }) => {
        const active = "exact" in rest ? pathname === href : pathname.startsWith(href);
        const label = t(`nav.${key}`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            aria-label={collapsed ? label : undefined}
            title={collapsed ? label : undefined}
            className={cn(
              "flex h-11 items-center gap-3 rounded-lg px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary",
              collapsed && "justify-center px-0",
              active
                ? "bg-primary-tint font-semibold text-primary-hover"
                : "font-medium text-foreground hover:bg-ground",
            )}
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            {!collapsed && <span className="truncate">{label}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export default function Sidebar() {
  const t = useTranslations("Shell");
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggle = useUiStore((s) => s.toggleSidebar);
  const label = collapsed ? t("expand") : t("collapse");
  return (
    <aside
      className={cn(
        "hidden shrink-0 flex-col border-r border-border bg-surface px-3 py-4 md:flex print:hidden",
        collapsed ? "w-[72px]" : "w-60",
      )}
    >
      <Brand collapsed={collapsed} />
      <NavLinks collapsed={collapsed} />
      <button
        type="button"
        onClick={toggle}
        aria-label={collapsed ? label : undefined}
        title={collapsed ? label : undefined}
        className={cn(
          "mt-auto flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-foreground outline-none hover:bg-ground focus-visible:ring-2 focus-visible:ring-primary",
          collapsed && "justify-center px-0",
        )}
      >
        <PanelLeft className="size-5 shrink-0" aria-hidden />
        {!collapsed && label}
      </button>
    </aside>
  );
}

export function MobileNav({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("Shell");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[300px] max-w-[85vw] bg-surface px-3 py-4 sm:max-w-[300px]">
        <SheetTitle className="sr-only">{t("nav.main")}</SheetTitle>
        <Brand collapsed={false} />
        <NavLinks collapsed={false} onNavigate={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}
