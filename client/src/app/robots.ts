import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // logged-in areas, plus the per-booking links (/agendar/{slug}/r/{token}), which are bearer secrets
      disallow: ["/dashboard", "/backoffice-moved", "/organization-disabled", "/agendar/*/r/"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
