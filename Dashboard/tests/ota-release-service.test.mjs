import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fetchLatestOtaRelease } from "../features/settings/components/ota-section/otaReleaseService.ts";

const originalFetch = globalThis.fetch;
const digest = "a".repeat(64);

function makeRelease(tag, publishedAt, overrides = {}) {
  return {
    tag_name: tag,
    name: tag,
    body: "Release notes",
    html_url: `https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/tag/${tag}`,
    draft: false,
    prerelease: false,
    published_at: publishedAt,
    created_at: publishedAt,
    assets: [
      {
        name: "home-control-ota.zip",
        browser_download_url: `https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/${tag}/home-control-ota.zip`,
        digest: `sha256:${digest}`,
        size: 12345,
      },
    ],
    ...overrides,
  };
}

function mockReleases(releases, status = 200) {
  globalThis.fetch = async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => releases,
  });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("selects the newest stable OTA release and returns verified metadata", async () => {
  mockReleases([
    makeRelease("ota-12-1", "2026-12-02T10:00:00Z"),
    makeRelease("ota-13-1", "2026-12-03T10:00:00Z"),
    makeRelease("ota-14-1", "2026-12-04T10:00:00Z", { prerelease: true }),
  ]);

  const release = await fetchLatestOtaRelease();

  assert.equal(release?.version, "ota-13-1");
  assert.equal(release?.sha256, digest);
  assert.equal(release?.size, 12345);
  assert.equal(release?.downloadUrl.endsWith("/ota-13-1/home-control-ota.zip"), true);
});

test("rejects a published OTA asset without a SHA-256 digest", async () => {
  mockReleases([
    makeRelease("ota-20-1", "2026-12-04T10:00:00Z", {
      assets: [
        {
          name: "home-control-ota.zip",
          browser_download_url:
            "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/ota-20-1/home-control-ota.zip",
          digest: null,
          size: 123,
        },
      ],
    }),
  ]);

  await assert.rejects(fetchLatestOtaRelease(), /SHA-256/);
});

test("rejects an OTA download URL outside the official release path", async () => {
  mockReleases([
    makeRelease("ota-21-1", "2026-12-04T10:00:00Z", {
      assets: [
        {
          name: "home-control-ota.zip",
          browser_download_url: "https://attacker.example/home-control-ota.zip",
          digest: `sha256:${digest}`,
          size: 123,
        },
      ],
    }),
  ]);

  await assert.rejects(fetchLatestOtaRelease(), /آدرس فایل OTA/);
});

test("returns null when no stable OTA release exists", async () => {
  mockReleases([
    makeRelease("ota-22-1", "2026-12-04T10:00:00Z", { draft: true }),
    makeRelease("ota-23-1", "2026-12-04T11:00:00Z", { prerelease: true }),
  ]);

  assert.equal(await fetchLatestOtaRelease(), null);
});

test("reports GitHub API rate limiting clearly", async () => {
  mockReleases([], 403);
  await assert.rejects(fetchLatestOtaRelease(), /محدودیت درخواست GitHub API/);
});
