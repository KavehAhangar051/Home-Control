/**
 * Runtime switches for optional browser-side behavior.
 * `configLocalCache` enables instant Stale-While-Revalidate hydration while Cloudflare stays authoritative in background sync.
 */
export const FEATURE_FLAGS = {
  configLocalCache: true,
  audioLocalCache: true,
  debugLogging: true,
  // Destructive configuration reset is strictly opt-in at build time.
  // Keep NEXT_PUBLIC_ENABLE_DEV_RESET unset/false for every industrial release.
  developerReset: process.env["NEXT_PUBLIC_ENABLE_DEV_RESET"] === "true",
} as const;
