import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import BookingPage from "@/components/booking/BookingPage";

type Props = { params: Promise<{ slug: string; token: string }> };

// The booking link is a bearer secret: never indexed, never leaked through the Referer.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PublicBooking.meta");
  return { title: { absolute: t("bookingTitle") }, description: t("bookingDescription"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function Page({ params }: Props) {
  const { token } = await params;
  // useSearchParams ("?novo=1") needs a Suspense boundary
  return (
    <Suspense>
      <BookingPage token={token} />
    </Suspense>
  );
}
