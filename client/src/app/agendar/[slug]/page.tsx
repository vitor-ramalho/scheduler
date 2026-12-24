import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import BookingFlow from "@/components/booking/BookingFlow";

type Props = { params: Promise<{ slug: string }> };

interface OgProfile {
  name: string;
  description: string | null;
  logoUrl: string | null;
}

// Server-side so WhatsApp/Instagram previews get the business name and logo (PRD AC15),
// and so an unknown/disabled slug answers a real HTTP 404. Short cache: a link the business just turned on
// answers 404 for at most 10 s, and SSR (one server IP) stays far below the API's 60 reads/min per IP.
async function profileForMeta(slug: string): Promise<OgProfile | "notfound" | null> {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000"}/api/public/booking/${encodeURIComponent(slug)}`, {
      next: { revalidate: 10 },
    });
    if (res.status === 404) return "notfound";
    return res.ok ? ((await res.json()) as OgProfile) : null;
  } catch {
    return null; // API down: the client shows "Não foi possível carregar" + retry, never a 404
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = await getTranslations("PublicBooking.meta");
  const p = await profileForMeta(slug);
  if (p === "notfound") notFound(); // else the streamed page title replaces the not-found one
  if (!p) return { title: t("fallbackTitle"), robots: { index: false } };
  const description = p.description || t("description", { name: p.name });
  const image = p.logoUrl || `/agendar/${encodeURIComponent(slug)}/og`;
  return {
    title: { absolute: t("title", { name: p.name }) },
    description,
    openGraph: { title: p.name, description, type: "website", url: `/agendar/${encodeURIComponent(slug)}`, images: [{ url: image }] },
    twitter: { card: p.logoUrl ? "summary" : "summary_large_image", title: p.name, description, images: [image] },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  if ((await profileForMeta(slug)) === "notfound") notFound();
  return <BookingFlow slug={slug} />;
}
