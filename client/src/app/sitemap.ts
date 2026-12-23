import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/site";

// shortcut: only the static public pages; add each business's /agendar/{slug} when there is a public list of them
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/sign-up", "/sign-in"].map((path) => ({ url: `${SITE_URL}${path}` }));
}
