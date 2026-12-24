"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/components/public/auth-shell";
import { ADMIN_URL } from "@/config/site";

/** Where a platform admin lands after login: the old in-app backoffice moved to the unified softV admin. */
export default function BackofficeMoved() {
  const { setLogout } = useAuth();
  const t = useTranslations("BackofficeMoved");
  const brand = useTranslations("SignIn")("brand");

  return (
    <AuthShell brand={brand}>
      <div className="text-center">
        <h1 className="mb-1 text-[22px] font-bold text-foreground">{t("title")}</h1>
        <p className="mb-5 text-muted">{t("description")}</p>
        <Button asChild className="mb-2.5 h-12 w-full">
          <a href={ADMIN_URL}>{t("open")}<ExternalLink className="ml-2 size-4" aria-hidden /></a>
        </Button>
        <Button variant="outline" className="h-12 w-full" onClick={() => setLogout()}>{t("logout")}</Button>
      </div>
    </AuthShell>
  );
}
