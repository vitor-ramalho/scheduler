import { getRequestConfig } from "next-intl/server";

export default getRequestConfig(async () => {

  // Extract the user's preferred language (e.g., "en-US", "pt-BR")
  // locale is fixed to pt-BR for now (Accept-Language negotiation intentionally off)
  const userLocale = "pt-BR";

  // Define supported locales and fallback to a default locale
  const supportedLocales = ["en-US", "pt-BR"];
  const locale = supportedLocales.includes(userLocale) ? userLocale : "en-US";

  return {
    locale,
    messages: (await import(`../../locales/${locale}.json`)).default,
  };
});
