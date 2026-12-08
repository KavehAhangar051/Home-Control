import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const SITE_URL =
  process.env.GITHUB_PAGES === "true"
    ? "https://kavehahangar051.github.io/Home-Control-Dashboard/"
    : "http://localhost:3000/";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: new URL("sitemap.xml", SITE_URL).toString(),
  };
}
