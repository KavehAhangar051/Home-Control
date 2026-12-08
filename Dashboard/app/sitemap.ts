import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const SITE_URL =
  process.env.GITHUB_PAGES === "true"
    ? "https://kavehahangar051.github.io/Home-Control-Dashboard/"
    : "http://localhost:3000/";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: new URL("./", SITE_URL).toString(),
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: new URL("download/", SITE_URL).toString(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
  ];
}
