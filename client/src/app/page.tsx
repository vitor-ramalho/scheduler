import Link from "next/link";
import Image from "next/image";
import { CalendarDays, Mail, Search, Users, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { LegalLinks, Logo } from "@/components/public/auth-shell";
import LandingPageGuard from "@/components/LandingPageGuard";
import { SALES_WHATSAPP_URL, SUPPORT_EMAIL } from "@/config/support";

const FEATURES: [string, LucideIcon][] = [
  ["agenda", CalendarDays],
  ["people", Users],
  ["search", Search],
  ["email", Mail],
];
const STEPS = ["one", "two", "three"] as const;
// inline-flex + min-h-12: >= 48 px touch target for text links.
const footLink = "inline-flex min-h-12 items-center hover:text-foreground md:min-h-0";
const cta = "h-12 px-6 text-[15px] font-semibold max-sm:w-full";

export default function Home() {
  const t = useTranslations("Landing");

  const ctas = (onPrimary = false) => (
    <div className="flex flex-col gap-3 max-sm:w-full sm:flex-row sm:flex-wrap">
      <Button asChild size="lg" className={`${cta} ${onPrimary ? "bg-white text-primary-hover hover:bg-primary-tint" : ""}`}>
        <Link href="/sign-up">{t("signUp")}</Link>
      </Button>
      <Button
        asChild size="lg" variant="outline"
        className={`${cta} ${onPrimary ? "border-primary-tint-strong bg-transparent text-white hover:bg-primary-hover" : ""}`}
      >
        <Link href="/sign-in">{t("signIn")}</Link>
      </Button>
    </div>
  );

  return (
    <LandingPageGuard>
      <div className="min-h-screen bg-surface">
        <header className="flex h-[60px] items-center gap-2 border-b border-border bg-surface px-4 md:h-[72px] md:gap-6 md:px-12">
          <Logo brand={t("brand")} />
          <span className="flex-1" />
          <Link href="/sign-in" className="hidden font-medium text-muted hover:text-foreground md:inline">{t("nav.signIn")}</Link>
          <Button asChild size="sm" className="h-12 md:h-10 md:px-4 md:text-sm"><Link href="/sign-up">{t("nav.start")}</Link></Button>
          <Button asChild size="sm" variant="outline" className="h-12 md:hidden"><Link href="/sign-in">{t("nav.signIn")}</Link></Button>
        </header>

        <main>
          <section className="grid items-center gap-7 bg-surface px-4 py-8 md:grid-cols-[1fr_1.15fr] md:gap-12 md:px-12 md:py-[72px]">
            <div>
              <span className="mb-4 inline-block rounded-full border border-primary-tint-strong bg-primary-tint px-3 py-1 text-[13px] font-semibold text-primary-hover">{t("eyebrow")}</span>
              <h1 className="mb-5 text-[32px] font-bold leading-[1.1] tracking-tight text-foreground md:text-5xl">{t("title")}</h1>
              <p className="mb-7 max-w-[520px] text-base text-muted md:text-lg">{t("subtitle")}</p>
              {ctas()}
            </div>
            <div className="min-w-0 overflow-hidden rounded-xl border border-input-border bg-surface shadow-[0_20px_40px_-20px_rgba(17,24,39,0.35)]">
              <div className="flex items-center gap-1.5 border-b border-border bg-ground px-3.5 py-2.5" aria-hidden>
                <i className="size-2.5 rounded-full bg-input-border" /><i className="size-2.5 rounded-full bg-input-border" /><i className="size-2.5 rounded-full bg-input-border" />
                <span className="ml-2.5 flex-1 truncate rounded-md border border-border bg-surface px-2.5 py-0.5 text-xs text-muted">{t("shot.bar")}</span>
              </div>
              <Image src="/landing/agenda.png" alt={t("shot.alt")} width={1280} height={800} priority className="block h-auto w-full" />
            </div>
          </section>

          <section className="bg-surface px-4 py-10 md:px-12 md:py-[72px]">
            <h2 className="mb-3 text-2xl font-bold tracking-tight text-foreground md:text-[32px]">{t("features.title")}</h2>
            <p className="mb-10 max-w-[640px] text-base text-muted">{t("features.lead")}</p>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map(([key, Icon]) => (
                <div key={key} className="rounded-xl border border-border bg-surface p-6">
                  <div className="flex size-11 items-center justify-center rounded-[10px] bg-primary-tint-strong text-primary-hover"><Icon className="size-5" aria-hidden /></div>
                  <h3 className="mb-1.5 mt-3.5 text-[17px] font-semibold text-foreground">{t(`features.${key}.title`)}</h3>
                  <p className="text-muted">{t(`features.${key}.description`)}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-ground px-4 py-10 md:px-12 md:py-[72px]">
            <h2 className="mb-3 text-2xl font-bold tracking-tight text-foreground md:text-[32px]">{t("steps.title")}</h2>
            <p className="mb-10 max-w-[640px] text-base text-muted">{t("steps.lead")}</p>
            <ol className="grid gap-6 md:grid-cols-3">
              {STEPS.map((key, i) => (
                <li key={key}>
                  <div className="mb-3 flex size-9 items-center justify-center rounded-full bg-primary font-bold text-white" aria-hidden>{i + 1}</div>
                  <h3 className="mb-1.5 text-[17px] font-semibold text-foreground">{t(`steps.${key}.title`)}</h3>
                  <p className="text-muted">{t(`steps.${key}.description`)}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="bg-primary px-4 py-10 text-center text-white md:px-12 md:py-[72px]">
            <h2 className="mb-3 text-2xl font-bold md:text-[32px]">{t("cta.title")}</h2>
            <p className="mb-7 text-base text-primary-tint">{t("cta.description")}</p>
            <div className="flex justify-center">{ctas(true)}</div>
          </section>
        </main>

        <footer className="flex flex-col items-start gap-4 bg-surface px-4 py-6 text-[13px] text-muted md:flex-row md:items-center md:justify-between md:px-12 md:py-8">
          <Logo brand={t("brand")} small />
          <nav className="flex flex-col md:flex-row md:flex-wrap md:gap-5">
            <Link href="/sign-in" className={footLink}>{t("signIn")}</Link>
            <Link href="/sign-up" className={footLink}>{t("signUp")}</Link>
            <a href={SALES_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className={footLink}>{t("footer.whatsapp")}</a>
            {SUPPORT_EMAIL && <a href={`mailto:${SUPPORT_EMAIL}`} className={footLink}>{t("footer.support", { email: SUPPORT_EMAIL })}</a>}
            <LegalLinks className={footLink} />
          </nav>
          <span>{t("footer.copyright", { year: new Date().getFullYear() })}</span>
        </footer>
      </div>
    </LandingPageGuard>
  );
}
