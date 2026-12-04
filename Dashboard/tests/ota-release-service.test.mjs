import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fetchLatestNativeRelease, fetchLatestOtaRelease, normalizeLegacyDashboardVersion, summarizeReleaseNotes } from "../features/settings/components/ota-section/otaReleaseService.ts";

const originalFetch = globalThis.fetch;
const digest = "a".repeat(64);

function makeRelease(tag, publishedAt, overrides = {}) {
  return {
    tag_name: tag, name: tag, body: "Release notes",
    html_url: "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/tag/" + tag,
    draft: false, prerelease: false, published_at: publishedAt, created_at: publishedAt,
    assets: [{
      name: "home-control-ota.zip",
      browser_download_url: "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/" + tag + "/home-control-ota.zip",
      digest: "sha256:" + digest, size: 12345,
    }],
    ...overrides,
  };
}
function makeNativeRelease(tag, publishedAt, overrides = {}) {
  return makeRelease(tag, publishedAt, {
    assets: [{
      name: "Home-Control-Dashboard.apk",
      browser_download_url: "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/" + tag + "/Home-Control-Dashboard.apk",
      digest: "sha256:" + digest,
      size: 45678,
    }],
    ...overrides,
  });
}
function mockReleases(releases, status = 200) {
  globalThis.fetch = async () => ({ ok: status >= 200 && status < 300, status, json: async () => releases });
}
afterEach(() => { globalThis.fetch = originalFetch; });

test("selects the highest stable SemVer dashboard release, not the newest timestamp", async () => {
  mockReleases([
    makeRelease("dashboard-v1.0.12", "2026-12-04T12:00:00Z"),
    makeRelease("dashboard-v1.0.13", "2026-12-03T12:00:00Z"),
    makeRelease("dashboard-v1.0.14-beta.1", "2026-12-04T13:00:00Z", { prerelease: true }),
    makeRelease("ota-9999-1", "2026-12-04T14:00:00Z"),
  ]);
  const release = await fetchLatestOtaRelease();
  assert.equal(release?.version, "1.0.13");
  assert.equal(release?.sha256, digest);
  assert.equal(release?.size, 12345);
  assert.equal(release?.downloadUrl.endsWith("/dashboard-v1.0.13/home-control-ota.zip"), true);
});

test("normalizes legacy OTA and four-part Android build labels", () => {
  assert.equal(normalizeLegacyDashboardVersion("ota-792-1"), "1.0.792");
  assert.equal(normalizeLegacyDashboardVersion("1.0.792.1"), "1.0.792");
  assert.equal(normalizeLegacyDashboardVersion("1.0.793-rc.1"), "1.0.793-rc.1");
  assert.equal(normalizeLegacyDashboardVersion("builtin"), null);
  assert.equal(normalizeLegacyDashboardVersion("ota-invalid"), null);
});

test("rejects a published OTA asset without a SHA-256 digest", async () => {
  mockReleases([makeRelease("dashboard-v1.0.20", "2026-12-04T10:00:00Z", {
    assets: [{ name: "home-control-ota.zip", browser_download_url: "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/dashboard-v1.0.20/home-control-ota.zip", digest: null, size: 123 }],
  })]);
  await assert.rejects(fetchLatestOtaRelease(), /SHA-256/);
});

test("rejects an OTA download URL outside the official release path", async () => {
  mockReleases([makeRelease("dashboard-v1.0.21", "2026-12-04T10:00:00Z", {
    assets: [{ name: "home-control-ota.zip", browser_download_url: "https://attacker.example/home-control-ota.zip", digest: "sha256:" + digest, size: 123 }],
  })]);
  await assert.rejects(fetchLatestOtaRelease(), /آدرس فایل OTA/);
});

test("returns null when no stable SemVer dashboard release exists", async () => {
  mockReleases([
    makeRelease("dashboard-v1.0.22", "2026-12-04T10:00:00Z", { draft: true }),
    makeRelease("dashboard-v1.0.23-beta.1", "2026-12-04T11:00:00Z", { prerelease: true }),
    makeRelease("ota-792-1", "2026-12-04T12:00:00Z"),
  ]);
  assert.equal(await fetchLatestOtaRelease(), null);
});

test("reports GitHub API rate limiting clearly", async () => {
  mockReleases([], 403);
  await assert.rejects(fetchLatestOtaRelease(), /محدودیت درخواست GitHub API/);
});

test("summarizes technical English release notes in Persian without exposing raw changelog text", () => {
  const summary = summarizeReleaseNotes("## What's Changed\n- Fix OTA download retry and startup bug\n- Improve dashboard UI performance\n- Full Changelog: https://github.com/example/repo/compare/a...b");
  assert.match(summary, /رفع اشکال‌ها/);
  assert.match(summary, /بهبود سرعت/);
  assert.doesNotMatch(summary, /GitHub|OTA|Full Changelog|https:/i);
});

test("uses a concise Persian fallback when release notes are empty or overly technical", () => {
  assert.equal(summarizeReleaseNotes(""), "این نسخه شامل بهبودها و اصلاحات داشبورد است.");
  assert.equal(summarizeReleaseNotes("chore: bump dependency versions"), "این نسخه شامل بهبودها و اصلاحات داشبورد است.");
});


test("selects the highest stable Native SemVer release and returns the universal APK", async () => {
  mockReleases([
    makeNativeRelease("native-v1.1.7", "2026-12-04T13:00:00Z"),
    makeNativeRelease("native-v1.1.8", "2026-12-03T13:00:00Z"),
    makeNativeRelease("native-v1.1.9-beta.1", "2026-12-04T14:00:00Z", { prerelease: true }),
    makeRelease("dashboard-v1.2.0", "2026-12-04T15:00:00Z"),
  ]);

  const release = await fetchLatestNativeRelease();

  assert.equal(release?.version, "1.1.8");
  assert.equal(release?.sha256, digest);
  assert.equal(release?.size, 45678);
  assert.equal(release?.downloadUrl.endsWith("/native-v1.1.8/Home-Control-Dashboard.apk"), true);
});

test("rejects a Native APK release without SHA-256 metadata", async () => {
  mockReleases([
    makeNativeRelease("native-v1.1.8", "2026-12-04T10:00:00Z", {
      assets: [{
        name: "Home-Control-Dashboard.apk",
        browser_download_url: "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/native-v1.1.8/Home-Control-Dashboard.apk",
        digest: null,
        size: 45678,
      }],
    }),
  ]);

  await assert.rejects(fetchLatestNativeRelease(), /SHA-256/);
});

test("rejects a Native APK URL outside the official release asset path", async () => {
  mockReleases([
    makeNativeRelease("native-v1.1.8", "2026-12-04T10:00:00Z", {
      assets: [{
        name: "Home-Control-Dashboard.apk",
        browser_download_url: "https://attacker.example/Home-Control-Dashboard.apk",
        digest: "sha256:" + digest,
        size: 45678,
      }],
    }),
  ]);

  await assert.rejects(fetchLatestNativeRelease(), /آدرس فایل APK/);
});

test("returns null when no stable SemVer Native release exists", async () => {
  mockReleases([
    makeNativeRelease("native-v1.1.8", "2026-12-04T10:00:00Z", { draft: true }),
    makeNativeRelease("native-v1.1.9-beta.1", "2026-12-04T11:00:00Z", { prerelease: true }),
    makeRelease("dashboard-v1.2.0", "2026-12-04T12:00:00Z"),
  ]);

  assert.equal(await fetchLatestNativeRelease(), null);
});

test("reports Native GitHub API rate limiting clearly", async () => {
  mockReleases([], 403);

  await assert.rejects(fetchLatestNativeRelease(), /محدودیت درخواست GitHub API/);
});
