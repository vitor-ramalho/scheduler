import { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = { output: "standalone" }; // small production image (client/Dockerfile)

const withNextIntl = createNextIntlPlugin();
export default withNextIntl(nextConfig);
