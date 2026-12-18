const DEFAULT_PUBLIC_SITE_URL = "https://kavehahangar051.github.io/Home-Control-Dashboard/";

function resolvePublicSiteUrl(): string {
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();

  const fallbackUrl =
    process.env.NODE_ENV === "development" ? "http://localhost:3000/" : DEFAULT_PUBLIC_SITE_URL;

  const url = new URL(configuredUrl || fallbackUrl);

  if (url.protocol !== "https:" && url.hostname !== "localhost") {
    throw new Error("NEXT_PUBLIC_SITE_URL must use HTTPS outside localhost.");
  }

  if (!url.pathname.endsWith("/")) url.pathname += "/";

  return url.toString();
}

/** Canonical deployment base URL, including any static-host subpath. */
export const SITE_URL = resolvePublicSiteUrl();
