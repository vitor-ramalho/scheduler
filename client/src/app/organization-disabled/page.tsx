"use client";

import { Lock, Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/components/public/auth-shell";
import { SUPPORT_EMAIL } from "@/config/support";

export default function OrganizationDisabled() {
  const { setLogout } = useAuth();
  const t = useTranslations("OrganizationDisabled");
  const brand = useTranslations("SignIn")("brand");

  return (
    <AuthShell brand={brand}>
      <div className="text-center">
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-status-faltou-tint text-status-faltou">
          <Lock className="size-6" aria-hidden />
        </div>
        <h1 className="mb-1 text-[22px] font-bold text-foreground">{t("title")}</h1>
        <p className="mb-5 text-muted">{SUPPORT_EMAIL ? t("description") : t("descriptionNoContact")}</p>
        {SUPPORT_EMAIL && (
          <Button asChild className="mb-2.5 h-12 w-full">
            <a href={`mailto:${SUPPORT_EMAIL}`}><Mail className="mr-2 size-4" aria-hidden />{t("contactSupport")}</a>
          </Button>
        )}
        <Button variant="outline" className="h-12 w-full" onClick={() => setLogout()}>{t("logout")}</Button>
        {SUPPORT_EMAIL && <p className="mt-4 text-[13px] text-muted">{t("supportLine", { email: SUPPORT_EMAIL })}</p>}
      </div>
    </AuthShell>
  );
}
