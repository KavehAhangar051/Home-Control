import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output:
    process.env["GITHUB_PAGES"] === "true" || process.env["CAPACITOR_BUILD"] === "true"
      ? "export"
      : "standalone",
  ...(process.env["GITHUB_PAGES"] === "true" ? { basePath: "/Home-Control-Dashboard" } : {}),
  reactCompiler: true,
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
      "@fortawesome/free-solid-svg-icons",
      "@fortawesome/free-regular-svg-icons",
      "@fortawesome/free-brands-svg-icons",
      "@phosphor-icons/react",
      "@tabler/icons-react",
      "@hugeicons/core-free-icons",
      "lucide-react",
      "pixelarticons/react",
    ],
  },
};

export default nextConfig;
