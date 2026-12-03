/**
 * Runtime switches for optional browser-side behavior.
 * `configLocalCache` enables instant Stale-While-Revalidate hydration while Cloudflare stays authoritative in background sync.
 */
export const FEATURE_FLAGS = {
  configLocalCache: true,
  audioLocalCache: true,
  debugLogging: true,
  // Destructive configuration reset is opt-in and never enabled in production builds.
  developerReset:
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_ENABLE_DEV_RESET === "true",
} as const;
