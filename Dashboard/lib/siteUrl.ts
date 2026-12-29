const rawSiteUrl =
  process.env["NEXT_PUBLIC_SITE_URL"] ||
  process.env["NEXT_PUBLIC_DASHBOARD_BASE_PATH"] ||
  "http://localhost:3000";

export const SITE_URL = rawSiteUrl.startsWith("http")
  ? rawSiteUrl
  : `https://localhost:3000${rawSiteUrl.startsWith("/") ? "" : "/"}${rawSiteUrl}`;
