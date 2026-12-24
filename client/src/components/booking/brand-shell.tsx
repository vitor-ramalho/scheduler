import { MapPin, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { brandColors } from "@/lib/booking-format";
import { LegalLinks } from "@/components/public/auth-shell";

export interface Brand {
  name: string;
  address: string | null;
  phone: string | null;
  color: string | null;
  logoUrl: string | null;
}

const waLink = (phone: string) => {
  const d = phone.replace(/\D/g, "");
  return `https://wa.me/${d.startsWith("55") ? d : `55${d}`}`;
};

/** Mobile-first frame of the public pages: business identity on top, one column below. */
export function BrandShell({ brand, children }: { brand: Brand; children: React.ReactNode }) {
  const t = useTranslations("PublicBooking");
  const { bg, fg } = brandColors(brand.color);
  return (
    <div className="min-h-dvh bg-ground text-[16px] text-foreground">
      <header style={{ background: bg, color: fg }}>
        <div className="mx-auto flex max-w-md items-center gap-3 px-4 py-5">
          {brand.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- arbitrary https logo URL set by the business
            <img src={brand.logoUrl} alt={t("logoAlt", { name: brand.name })} className="size-14 shrink-0 rounded-xl bg-white object-cover" />
          )}
          <div className="min-w-0">
            <h1 className="text-xl font-bold leading-tight">{brand.name}</h1>
            {brand.address && (
              <p className="mt-1 flex items-start gap-1 text-sm opacity-90"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />{brand.address}</p>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-md px-4 pb-16 pt-5">{children}</main>
      <footer className="mx-auto max-w-md space-y-2 px-4 pb-8">
        {brand.phone && (
          <a
            href={waLink(brand.phone)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border bg-white font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-primary"
          >
            <MessageCircle className="size-5" aria-hidden />{t("talkWhatsapp")}
          </a>
        )}
        <div className="flex justify-center gap-4 text-sm text-muted">
          <LegalLinks className="inline-flex min-h-12 items-center underline-offset-4 hover:underline" />
        </div>
      </footer>
    </div>
  );
}

/** Big touch target used for every choice on the public pages (>= 48 px high). */
export function Choice({ selected, onClick, children, ariaLabel }: { selected?: boolean; onClick: () => void; children: React.ReactNode; ariaLabel?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={ariaLabel}
      className={
        "flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-primary " +
        (selected ? "border-foreground ring-2 ring-foreground" : "border-border hover:border-foreground/40")
      }
    >
      {children}
    </button>
  );
}

export function BrandButton({ brand, children, ...props }: { brand: string | null } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { bg, fg } = brandColors(brand);
  return (
    <button
      {...props}
      style={{ background: bg, color: fg }}
      className="flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-60"
    >
      {children}
    </button>
  );
}
