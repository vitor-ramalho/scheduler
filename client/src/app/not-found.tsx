import Link from "next/link";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthShell, linkClass } from "@/components/public/auth-shell";
import { Button } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("NotFound");
  return { title: t("title"), robots: { index: false } };
}

export default async function NotFound() {
  const t = await getTranslations("NotFound");
  return (
    <AuthShell brand={t("brand")} footer={<Link href="/sign-in" className={linkClass}>{t("signIn")}</Link>}>
      <h1 className="mb-2 text-2xl font-bold text-foreground">{t("title")}</h1>
      <p className="mb-6 text-muted">{t("body")}</p>
      <Button asChild className="h-11 w-full"><Link href="/">{t("home")}</Link></Button>
    </AuthShell>
  );
}
