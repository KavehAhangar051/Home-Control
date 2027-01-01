import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output:
    process.env["GITHUB_PAGES"] === "true" || process.env["CAPACITOR_BUILD"] === "true"
      ? "export"
      : "standalone",
  ...(process.env["GITHUB_PAGES"] === "true" ? { basePath: "/Home-Control-Dashboard" } : {}),
  reactCompiler: true,
  env: {
    NEXT_PUBLIC_DASHBOARD_BASE_PATH:
      process.env["GITHUB_PAGES"] === "true" ? "/Home-Control-Dashboard" : "",
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "picsum.photos",
        port: "",
        pathname: "/**",
      },
    ],
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  turbopack: {},
  experimental: {
    optimizePackageImports: [
      "@phosphor-icons/react",
      "@tabler/icons-react",
      "@hugeicons/core-free-icons",
      "lucide-react",
      "pixelarticons/react",
    ],
  },
};

export default nextConfig;
