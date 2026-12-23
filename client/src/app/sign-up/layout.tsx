import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Meta");
  return { title: t("signUp.title"), description: t("signUp.description") };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
