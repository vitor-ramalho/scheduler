import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Meta");
  return { title: t("signIn.title"), description: t("signIn.description") };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
