import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { afterEach, test } from "node:test";
import {
  fetchLatestNativeRelease,
  fetchLatestOtaManifest,
  fetchLatestOtaRelease,
  normalizeLegacyDashboardVersion,
  resolveBrowserAndroidAbi,
  selectNativeReleaseDownload,
  summarizeReleaseNotes,
} from "../features/settings/components/ota-section/otaReleaseService.ts";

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
  globalThis.fetch = async (input) => {
    const url = String(input);

    if (url.includes("/git/matching-refs/tags/")) {
      if (status !== 200) {
        return { ok: false, status, json: async () => ({ message: "GitHub API error" }) };
      }
      const prefix = url.split("/git/matching-refs/tags/")[1];
      return {
        ok: true,
        status: 200,
        json: async () =>
          releases
            .filter((release) => release.tag_name.startsWith(prefix))
            .map((release) => ({ ref: "refs/tags/" + release.tag_name })),
      };
    }

    const tag = decodeURIComponent(url.split("/releases/tags/")[1] ?? "");
    const release = releases.find((item) => item.tag_name === tag);
    if (!release) {
      return { ok: false, status: 404, json: async () => ({ message: "Not Found" }) };
    }

    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => release,
    };
  };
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

test("returns null when no stable SemVer dashboard tag exists", async () => {
  mockReleases([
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

test("returns null when no stable SemVer Native tag exists", async () => {
  mockReleases([
    makeNativeRelease("native-v1.1.9-beta.1", "2026-12-04T11:00:00Z", { prerelease: true }),
    makeRelease("dashboard-v1.2.0", "2026-12-04T12:00:00Z"),
  ]);
  assert.equal(await fetchLatestNativeRelease(), null);
});

test("reports Native GitHub API rate limiting clearly", async () => {
  mockReleases([], 403);

  await assert.rejects(fetchLatestNativeRelease(), /محدودیت درخواست GitHub API/);
});


test("exposes a digest-pinned delta manifest from the GitHub release API body", async () => {
  const manifestText = JSON.stringify({ schemaVersion: 1, version: "1.0.30", files: [] });
  const compressedManifest = gzipSync(Buffer.from(manifestText, "utf8"), { level: 9, mtime: 0 });
  const manifestBase64 = compressedManifest.toString("base64");
  const manifestSha256 = createHash("sha256").update(compressedManifest).digest("hex");
  mockReleases([
    makeRelease("dashboard-v1.0.30", "2026-12-04T10:00:00Z", {
      body: [
        "Release notes",
        "",
        "<!-- HOME_CONTROL_OTA_DELTA_V1",
        "sha256=" + manifestSha256,
        "base64=" + manifestBase64,
        "-->",
      ].join("\n"),
    }),
  ]);

  const release = await fetchLatestOtaRelease();

  assert.equal(release?.manifestBase64, manifestBase64);
  assert.equal(release?.manifestSha256, manifestSha256);
});

test("verifies the manifest digest and accepts only official per-file release assets", async () => {
  const manifestText = JSON.stringify({
    schemaVersion: 1,
    version: "1.0.31",
    files: [
      {
        file_name: "index.html",
        file_hash: digest,
        asset_sha256: "a".repeat(64),
        download_url: "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/dashboard-v1.0.31/home-control-delta-" + "c".repeat(64) + ".bin",
        download_size: 120,
      },
      {
        file_name: "_next/static/chunks/app.js.br",
        file_hash: "d".repeat(64),
        asset_sha256: "b".repeat(64),
        download_url: "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/dashboard-v1.0.31/home-control-delta-" + "e".repeat(64) + ".br",
        download_size: 80,
      },
    ],
  });
  const compressedManifest = gzipSync(Buffer.from(manifestText, "utf8"), { level: 9, mtime: 0 });
  const manifestSha256 = createHash("sha256").update(compressedManifest).digest("hex");
  const manifestBase64 = compressedManifest.toString("base64");

  const manifest = await fetchLatestOtaManifest({
    version: "1.0.31",
    manifestBase64,
    manifestSha256,
  });

  assert.equal(manifest?.files.length, 2);
  assert.equal(manifest?.files[1].file_name, "_next/static/chunks/app.js.br");
  assert.equal(manifest?.files[1].download_size, 80);
});

test("rejects a delta manifest with a mismatched digest", async () => {
  const manifestText = JSON.stringify({ schemaVersion: 1, version: "1.0.32", files: [] });
  const compressedManifest = gzipSync(Buffer.from(manifestText, "utf8"), { level: 9, mtime: 0 });
  await assert.rejects(
    fetchLatestOtaManifest({
      version: "1.0.32",
      manifestBase64: compressedManifest.toString("base64"),
      manifestSha256: "f".repeat(64),
    }),
    /هش SHA-256/,
  );
});

test("rejects unsafe paths and untrusted delta asset URLs", async () => {
  const manifestText = JSON.stringify({
    schemaVersion: 1,
    version: "1.0.33",
    files: [
      {
        file_name: "index.html",
        file_hash: digest,
        asset_sha256: "a".repeat(64),
        download_url: "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/dashboard-v1.0.33/home-control-delta-" + "a".repeat(64) + ".bin",
        download_size: 120,
      },
      {
        file_name: "../payload.js",
        file_hash: digest,
        asset_sha256: "b".repeat(64),
        download_url: "https://attacker.example/payload.js",
        download_size: 100,
      },
      {
        file_name: "_next/static/app.js",
        file_hash: digest,
        asset_sha256: "c".repeat(64),
        download_url: "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/dashboard-v1.0.33/home-control-delta-" + "b".repeat(64) + ".bin",
        download_size: 100,
      },
    ],
  });
  const compressedManifest = gzipSync(Buffer.from(manifestText, "utf8"), { level: 9, mtime: 0 });
  const manifestSha256 = createHash("sha256").update(compressedManifest).digest("hex");

  await assert.rejects(
    fetchLatestOtaManifest({
      version: "1.0.33",
      manifestBase64: compressedManifest.toString("base64"),
      manifestSha256,
    }),
    /مسیر.*ناامن/,
  );
});

test("resolves Android browser CPU ABI from Client Hints and User-Agent tokens", () => {
  const genericAndroidUa =
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

  assert.equal(resolveBrowserAndroidAbi(genericAndroidUa, "arm", "64"), "arm64-v8a");
  assert.equal(resolveBrowserAndroidAbi(genericAndroidUa, "arm", "32"), "armeabi-v7a");
  assert.equal(resolveBrowserAndroidAbi(genericAndroidUa, "x86", "64"), "x86_64");
  assert.equal(resolveBrowserAndroidAbi(genericAndroidUa, "x86", "32"), "x86");
  assert.equal(resolveBrowserAndroidAbi(genericAndroidUa), null);
  assert.equal(
    resolveBrowserAndroidAbi("Mozilla/5.0 (Linux; Android 13; aarch64) Gecko/130.0 Firefox/130.0"),
    "arm64-v8a",
  );
  assert.equal(
    resolveBrowserAndroidAbi("Mozilla/5.0 (Linux; Android 9; armv7l) AppleWebKit/537.36"),
    "armeabi-v7a",
  );
  assert.equal(
    resolveBrowserAndroidAbi("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36"),
    null,
  );
});

test("keeps legacy Native bridges on the universal APK and enables ABI APKs from 1.4.7", async () => {
  mockReleases([
    makeNativeRelease("native-v1.4.7", "2026-12-09T00:00:00Z", {
      assets: [
        {
          name: "Home-Control-Dashboard.apk",
          browser_download_url:
            "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/native-v1.4.7/Home-Control-Dashboard.apk",
          digest: "sha256:" + digest,
          size: 45185008,
        },
        {
          name: "Home-Control-Dashboard-arm64-v8a.apk",
          browser_download_url:
            "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/native-v1.4.7/Home-Control-Dashboard-arm64-v8a.apk",
          digest: "sha256:" + "b".repeat(64),
          size: 14680064,
        },
      ],
    }),
  ]);

  const release = await fetchLatestNativeRelease();
  assert.ok(release);

  const legacy = selectNativeReleaseDownload(release, ["arm64-v8a", "armeabi-v7a"], undefined, "1.4.2");
  assert.equal(legacy?.selectedAbi, null);
  assert.equal(legacy?.downloadUrl.endsWith("/Home-Control-Dashboard.apk"), true);

  const current = selectNativeReleaseDownload(release, ["arm64-v8a", "armeabi-v7a"], undefined, "1.4.7");
  assert.equal(current?.selectedAbi, "arm64-v8a");
  assert.equal(current?.size, 14680064);
  assert.equal(current?.downloadUrl.endsWith("/Home-Control-Dashboard-arm64-v8a.apk"), true);

  assert.equal(
    selectNativeReleaseDownload(release, ["armeabi-v7a"], undefined, "1.4.7"),
    null,
  );
});


test("resolves the highest published stable release when a newer tag has no published Release yet", async () => {
  const requestedUrls = [];

  globalThis.fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);

    if (url.endsWith("/git/matching-refs/tags/dashboard-v")) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { ref: "refs/tags/dashboard-v1.24.1" },
          { ref: "refs/tags/dashboard-v1.26.0" },
        ],
      };
    }
    if (url.endsWith("/releases/tags/dashboard-v1.26.0")) {
      return { ok: false, status: 404, json: async () => ({ message: "Not Found" }) };
    }
    if (url.endsWith("/releases/tags/dashboard-v1.24.1")) {
      return { ok: true, status: 200, json: async () => makeRelease("dashboard-v1.24.1", "2026-12-08T21:11:14Z") };
    }
    if (url.endsWith("/git/matching-refs/tags/native-v")) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { ref: "refs/tags/native-v1.4.3" },
          { ref: "refs/tags/native-v1.4.6" },
        ],
      };
    }
    if (url.endsWith("/releases/tags/native-v1.4.6")) {
      return { ok: false, status: 404, json: async () => ({ message: "Not Found" }) };
    }
    if (url.endsWith("/releases/tags/native-v1.4.3")) {
      return { ok: true, status: 200, json: async () => makeNativeRelease("native-v1.4.3", "2026-12-08T03:45:10Z") };
    }
    return { ok: false, status: 504, json: async () => ({ message: "Gateway Timeout" }) };
  };

  const ota = await fetchLatestOtaRelease();
  assert.equal(ota?.version, "1.24.1");
  assert.equal(ota?.pendingReleaseVersion, "1.26.0");

  const nativeRelease = await fetchLatestNativeRelease();
  assert.equal(nativeRelease?.version, "1.4.3");
  assert.equal(nativeRelease?.pendingReleaseVersion, "1.4.6");

  assert.equal(
    requestedUrls.some((url) => url.includes("/releases?per_page=100")),
    false,
    "release discovery must not request the expensive all-releases endpoint",
  );
});

test("returns null cleanly after bounded tag probes when no stable tag has a published Release", async () => {
  let probeCount = 0;

  globalThis.fetch = async (input) => {
    const url = String(input);

    if (url.endsWith("/git/matching-refs/tags/dashboard-v")) {
      return {
        ok: true,
        status: 200,
        json: async () =>
          Array.from({ length: 12 }, (_, index) => ({
            ref: `refs/tags/dashboard-v1.${index + 1}.0`,
          })),
      };
    }

    if (url.includes("/releases/tags/dashboard-v")) {
      probeCount += 1;
      return { ok: false, status: 404, json: async () => ({ message: "Not Found" }) };
    }

    return { ok: false, status: 500, json: async () => ({ message: "Unexpected URL" }) };
  };

  assert.equal(await fetchLatestOtaRelease(), null);
  assert.equal(probeCount, 8);
});
