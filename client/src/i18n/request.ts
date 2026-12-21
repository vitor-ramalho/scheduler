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
    // Same zone as the API (CLINIC_TIME_ZONE). Unset, next-intl formats in the server's zone (UTC),
    // so dates showed 3 h ahead and SSR/CSR could mismatch.
    timeZone: "America/Sao_Paulo",
    messages: (await import(`../../locales/${locale}.json`)).default,
  };
});
