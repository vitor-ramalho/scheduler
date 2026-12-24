import { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const security = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  output: "standalone", // small production image (client/Dockerfile)
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: security },
      // No clickjacking of the app; /agendar stays frameable so a business can embed its booking page.
      { source: "/((?!agendar).*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
    ];
  },
};

const withNextIntl = createNextIntlPlugin();
export default withNextIntl(nextConfig);
