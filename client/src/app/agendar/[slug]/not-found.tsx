import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { NotFound } from "@/components/booking/BookingFlow";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PublicBooking.notFound");
  return { title: t("title"), robots: { index: false } };
}

export default NotFound;
