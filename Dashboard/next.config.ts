import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

function parseAllowedHosts(raw: string | undefined): string[] {
  if (!raw) return [];

  return raw
    .split(/[,\s]+/)
    .map((host) => host.trim())
    .filter(Boolean);
}

export default function buildNextConfig(phase: string): NextConfig {
  const isDevServer = phase === PHASE_DEVELOPMENT_SERVER;

  const nextConfig: NextConfig = {
    reactStrictMode: true,
    compress: true,
    poweredByHeader: false,
    env: {
      NEXT_PUBLIC_DASHBOARD_BASE_PATH:
        process.env.GITHUB_PAGES === "true" ? "/Home-Control-Dashboard" : "",
    },
    reactCompiler: !isDevServer
      ? {
          compilationMode: "infer",
          panicThreshold: "none",
        }
      : false,
    compiler: !isDevServer
      ? {
          removeConsole: {
            exclude: ["error", "warn"],
          },
        }
      : undefined,
    // Opt in only for profiling builds; normal static exports stay unchanged.
    productionBrowserSourceMaps: process.env.ENABLE_PROFILING_SOURCEMAPS === "true",
    allowedDevOrigins: [
      "localhost",
      "**.localhost",
      "127.0.0.1",
      "**.run.app",
      "**.e2b.app",
      "**.googleusercontent.com",
      "**.google.com",
      ...parseAllowedHosts(process.env.NG_ALLOWED_HOSTS),
    ],
    turbopack: {
      resolveAlias: {
        fs: {
          browser: "./lib/empty-module.ts",
        },
        path: {
          browser: "./lib/empty-module.ts",
        },
      },
    },
    experimental: {
      useTypeScriptCli: true,
      // Keep external cacheable CSS; inlineCss duplicates the full stylesheet into static-export RSC flight scripts.
      inlineCss: false,
      // Keep graph-based CSS chunking enabled for every production build; Turbopack is the only supported bundler.
      cssChunking: "graph",
      scrollRestoration: true,
      optimizeServerReact: !isDevServer,
      turbopackGc: true,
      turbopackRemoveUnusedImports: !isDevServer,
      turbopackRemoveUnusedExports: !isDevServer,
      turbopackCrossModuleConstants: !isDevServer,
      turbopackCjsTreeShaking: !isDevServer,
      turbopackCjsScopeHoisting: !isDevServer,
      // Dev only: compile next/dynamic targets on first use instead of at server start.
      turbopackLazyDynamicImports: isDevServer,
      turbopackLazyDynamicImportsSSR: isDevServer,
      ...(isDevServer
        ? {}
        : {
            turbopackChunking: {
              firstPageLoadPriority: 0.85,
              priorityRoutes: [/^\/$/],
            },
          }),
      optimizePackageImports: [
        "@animate-ui/react",
        "@base-ui/react",
        "@danfessler/trellis",
        "@danfessler/trellis-react",
        "@dnd-kit/dom",
        "@dnd-kit/react",
        "@hugeicons/core-free-icons",
        "@hugeicons/react",
        "@phosphor-icons/react",
        "@tabler/icons-react",
        "lucide-react",
        "motion",
        "zustand",
      ],
    },
    typescript: {
      ignoreBuildErrors: false,
    },
    // Allow access to remote image placeholder.
    images: {
      unoptimized: true,
      remotePatterns: [
        {
          protocol: "https",
          hostname: "koboyo.com",
          port: "",
          pathname: "/icons/svg/**",
        },
        {
          protocol: "https",
          hostname: "picsum.photos",
          port: "",
          pathname: "/**", // This allows any path under the hostname
        },
        {
          protocol: "https",
          hostname: "upload.wikimedia.org",
          port: "",
          pathname: "/**",
        },
        {
          protocol: "https",
          hostname: "images.unsplash.com",
          port: "",
          pathname: "/**",
        },
      ],
    },
    output: isDevServer
      ? undefined
      : process.env.GITHUB_PAGES === "true" || process.env.CAPACITOR_BUILD === "true"
        ? "export"
        : "standalone",
    transpilePackages: ["motion"],
    webpack: (config, { dev, isServer }) => {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      if (dev && process.env.DISABLE_HMR === "true") {
        config.watchOptions = {
          ignored: /.*/,
        };
      }

      if (!isServer) {
        config.resolve.fallback = {
          ...config.resolve.fallback,
          fs: false,
          path: false,
        };
      }

      return config;
    },
  };

  if (process.env.GITHUB_PAGES === "true") {
    nextConfig.basePath = "/Home-Control-Dashboard";
    nextConfig.assetPrefix = "/Home-Control-Dashboard/";
    nextConfig.trailingSlash = true;
  }

  return nextConfig;
}
