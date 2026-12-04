import { isJsonBoolean, isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import { compareSemVer, parseSemVer } from "@/lib/versioning/semver";

const RELEASES_API =
  "https://api.github.com/repos/KavehAhangar051/Home-Control-Dashboard/releases?per_page=100";

const OTA_ASSET_NAME = "home-control-ota.zip";

const RELEASE_DOWNLOAD_PREFIX =
  "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/";

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  digest: string | null;
  size: number;
}

interface GitHubRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  html_url: string;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  created_at: string;
  assets: GitHubReleaseAsset[];
}

export interface OtaRelease {
  version: string;
  title: string;
  notes: string;
  releaseUrl: string;
  downloadUrl: string;
  sha256: string;
  size: number;
  publishedAt: string | null;
}

function isNullableJsonString(value: unknown): value is string | null {
  return value === null || isJsonString(value);
}

function isGitHubReleaseAsset(value: unknown): value is GitHubReleaseAsset {
  if (!isJsonObject(value)) return false;

  return (
    isJsonString(value.name) &&
    isJsonString(value.browser_download_url) &&
    isNullableJsonString(value.digest) &&
    isJsonNumber(value.size)
  );
}

function isGitHubRelease(value: unknown): value is GitHubRelease {
  if (!isJsonObject(value)) return false;

  return (
    isJsonString(value.tag_name) &&
    isNullableJsonString(value.name) &&
    isNullableJsonString(value.body) &&
    isJsonString(value.html_url) &&
    isJsonBoolean(value.draft) &&
    isJsonBoolean(value.prerelease) &&
    isNullableJsonString(value.published_at) &&
    isJsonString(value.created_at) &&
    Array.isArray(value.assets) &&
    value.assets.every(isGitHubReleaseAsset)
  );
}


/**
 * Maps legacy build identifiers to the SemVer migration baseline.
 * Legacy OTA tags used the GitHub run number as the third numeric component.
 */
export function normalizeLegacyDashboardVersion(value: string): string | null {
  if (parseSemVer(value)) return value;

  const legacyOta = /^ota-(0|[1-9]\d*)-(0|[1-9]\d*)$/.exec(value);

  if (legacyOta) return `1.0.${legacyOta[1]}`;

  const legacyNative = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value);

  if (legacyNative) return `${legacyNative[1]}.${legacyNative[2]}.${legacyNative[3]}`;

  return null;
}

export async function fetchLatestOtaRelease(signal?: AbortSignal): Promise<OtaRelease | null> {
  const response = await fetch(RELEASES_API, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    if (response.status === 403) {
      throw new Error("محدودیت درخواست GitHub API اعمال شده است. کمی بعد دوباره تلاش کنید.");
    }

    throw new Error(`دریافت فهرست انتشارها از GitHub ناموفق بود (HTTP ${response.status}).`);
  }

  const payload: unknown = await response.json();

  if (!Array.isArray(payload)) {
    throw new Error("پاسخ GitHub برای انتشارها معتبر نیست.");
  }

  const releases = payload
    .filter(isGitHubRelease)
    .filter(
      (release) =>
        release.tag_name.startsWith("dashboard-v") &&
        parseSemVer(release.tag_name.slice("dashboard-v".length)) !== null &&
        !release.draft &&
        !release.prerelease,
    )
    .sort(
      (left, right) =>
        compareSemVer(
          right.tag_name.slice("dashboard-v".length),
          left.tag_name.slice("dashboard-v".length),
        ) ?? 0,
    );

  const release = releases[0];

  if (!release) return null;

  const asset = release.assets.find((item) => item.name === OTA_ASSET_NAME);

  if (!asset) {
    throw new Error("فایل Bundle در آخرین انتشار OTA پیدا نشد.");
  }

  const digestMatch = /^sha256:([a-f0-9]{64})$/i.exec(asset.digest ?? "");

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

  return {
    version: release.tag_name.slice("dashboard-v".length),
    title: release.name || release.tag_name,
    notes: release.body ?? "",
    releaseUrl: release.html_url,
    downloadUrl: downloadUrl.href,
    sha256: digestMatch[1].toLowerCase(),
    size: asset.size,
    publishedAt: release.published_at,
  };
}
