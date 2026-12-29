/**
 * @file features/settings/services/ota/otaRelease/otaReleaseFetch.ts
 * @description Fetches and validates the latest OTA bundle and Native APK
 * releases from GitHub.
 */

import {
  ABI_ASSETS,
  DELTA_COMMENT_MARKER,
  DELTA_MANIFEST_RE,
  OTA_ASSET_NAME,
  RELEASE_DOWNLOAD_PREFIX,
  SHA256_DIGEST_RE,
} from "./otaReleaseConstants";
import { resolveHighestStableTrackRelease } from "./otaReleaseResolve";
import type {
  GitHubReleaseAsset,
  NativeAbi,
  NativeApkDownload,
  NativeRelease,
  OtaRelease,
} from "./otaReleaseTypes";

export async function fetchLatestOtaRelease(signal?: AbortSignal): Promise<OtaRelease | null> {
  const resolved = await resolveHighestStableTrackRelease(
    "dashboard-v",
    "دریافت فهرست انتشارها از GitHub ناموفق بود",
    "پاسخ GitHub برای انتشارها معتبر نیست.",
    signal,
  );

  if (!resolved) return null;

  const { release, pendingReleaseVersion } = resolved;

  const asset = release.assets.find((item) => item.name === OTA_ASSET_NAME);

  if (!asset) {
    throw new Error("فایل Bundle در آخرین انتشار OTA پیدا نشد.");
  }

  const digestMatch = SHA256_DIGEST_RE.exec(asset.digest ?? "");

  if (!digestMatch) {
    throw new Error(
      "هش SHA-256 فایل OTA در اطلاعات GitHub موجود نیست؛ دانلود برای حفظ امنیت متوقف شد.",
    );
  }

  const downloadUrl = new URL(asset.browser_download_url);
  const expectedPrefix = `${RELEASE_DOWNLOAD_PREFIX}${encodeURIComponent(release.tag_name)}/`;

  if (
    downloadUrl.protocol !== "https:" ||
    downloadUrl.hostname !== "github.com" ||
    !downloadUrl.href.startsWith(expectedPrefix) ||
    !downloadUrl.pathname.endsWith(`/${OTA_ASSET_NAME}`)
  ) {
    throw new Error("آدرس فایل OTA با مخزن رسمی پروژه مطابقت ندارد.");
  }

  const body = release.body ?? "";
  const manifestMatch = body.includes(DELTA_COMMENT_MARKER) ? DELTA_MANIFEST_RE.exec(body) : null;

  const manifestBase64 = manifestMatch?.[2] ?? null;
  const manifestSha256 = manifestMatch?.[1]?.toLowerCase() ?? null;

  const otaRelease: OtaRelease = {
    version: release.tag_name.slice("dashboard-v".length),
    title: release.name || release.tag_name,
    notes: release.body ?? "",
    releaseUrl: release.html_url,
    downloadUrl: downloadUrl.href,
    sha256: (digestMatch[1] ?? "").toLowerCase(),
    size: asset.size,
    publishedAt: release.published_at,
    manifestBase64,
    manifestSha256,
  };

  if (pendingReleaseVersion) {
    otaRelease.pendingReleaseVersion = pendingReleaseVersion;
  }

  return otaRelease;
}

/**
 * Returns the newest stable Native release with a verified universal fallback
 * and any verified Vosk-compatible ABI-specific APKs.
 */
export async function fetchLatestNativeRelease(
  signal?: AbortSignal,
): Promise<NativeRelease | null> {
  const resolved = await resolveHighestStableTrackRelease(
    "native-v",
    "دریافت انتشارهای Native از GitHub ناموفق بود",
    "پاسخ GitHub برای انتشارهای Native معتبر نیست.",
    signal,
  );

  if (!resolved) return null;

  const { release, pendingReleaseVersion } = resolved;

  const expectedPrefix = `${RELEASE_DOWNLOAD_PREFIX}${encodeURIComponent(release.tag_name)}/`;

  const validateApkAsset = (
    asset: GitHubReleaseAsset | undefined,
    expectedName: string,
    required = false,
  ): NativeApkDownload | null => {
    if (!asset || asset.name !== expectedName || asset.size <= 0) return null;
    const digestMatch = SHA256_DIGEST_RE.exec(asset.digest ?? "");

    if (!digestMatch) return null;

    let url: URL;

    try {
      url = new URL(asset.browser_download_url);
    } catch {
      if (required) throw new Error("آدرس فایل APK معتبر نیست.");

      return null;
    }

    if (
      url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      !url.href.startsWith(expectedPrefix) ||
      !url.pathname.endsWith(`/${expectedName}`)
    ) {
      if (required) throw new Error("آدرس فایل APK با مسیر انتشار رسمی مطابقت ندارد.");

      return null;
    }

    return {
      downloadUrl: url.href,
      size: asset.size,
      sha256: (digestMatch[1] ?? "").toLowerCase(),
    };
  };

  const assetsByName = new Map<string, GitHubReleaseAsset>();

  for (let i = 0; i < release.assets.length; i += 1) {
    const item = release.assets[i];

    if (item && !assetsByName.has(item.name)) {
      assetsByName.set(item.name, item);
    }
  }

  const universalAsset = validateApkAsset(
    assetsByName.get("Home-Control-Dashboard.apk"),
    "Home-Control-Dashboard.apk",
    true,
  );

  if (!universalAsset) {
    throw new Error("فایل APK عمومی یا هش SHA-256 معتبر آن در آخرین انتشار Native پیدا نشد.");
  }

  let releaseUrl: URL;

  try {
    releaseUrl = new URL(release.html_url);
  } catch {
    throw new Error("آدرس صفحه انتشار Native معتبر نیست.");
  }

  if (
    releaseUrl.protocol !== "https:" ||
    releaseUrl.hostname !== "github.com" ||
    !releaseUrl.pathname.endsWith(`/releases/tag/${release.tag_name}`)
  ) {
    throw new Error("آدرس صفحه انتشار Native معتبر نیست.");
  }

  const abiDownloads: Partial<Record<NativeAbi, NativeApkDownload>> = {};

  for (let i = 0; i < ABI_ASSETS.length; i += 1) {
    const entry = ABI_ASSETS[i];
    if (!entry) continue;
    const [abi, name] = entry;
    const verified = validateApkAsset(assetsByName.get(name), name);

    if (verified) abiDownloads[abi] = verified;
  }

  const nativeRelease: NativeRelease = {
    version: release.tag_name.slice("native-v".length),
    title: release.name || release.tag_name,
    notes: release.body ?? "",
    releaseUrl: releaseUrl.href,
    downloadUrl: universalAsset.downloadUrl,
    sha256: universalAsset.sha256,
    size: universalAsset.size,
    publishedAt: release.published_at,
    manifestBase64: null,
    manifestSha256: null,
    abiDownloads,
    selectedAbi: null,
  };

  if (pendingReleaseVersion) {
    nativeRelease.pendingReleaseVersion = pendingReleaseVersion;
  }

  return nativeRelease;
}
