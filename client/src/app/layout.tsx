import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Toaster } from "react-hot-toast";
import { SITE_URL } from "@/config/site";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Meta.default");
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: t("title"), template: "%s · Agendador" },
    description: t("description"),
    openGraph: { title: t("title"), description: t("description"), siteName: "Agendador", locale: "pt_BR", type: "website" },
    twitter: { card: "summary_large_image" },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body
        className={`${inter.variable} font-sans antialiased`}
      >
        <NextIntlClientProvider>
          {children}
          <Toaster
            // centered + inset: bottom-right toasts were clipped and sat under the right-hand detail panel
            position="bottom-center"
            containerStyle={{ bottom: 24 }}
            toastOptions={{
              style: {
                background: "#111827",
                color: "#fff",
                borderRadius: "10px",
                fontSize: "14px",
                fontFamily: "var(--font-inter), sans-serif",
              },
              success: { iconTheme: { primary: "#5EEAD4", secondary: "#111827" } },
            }}
          />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
