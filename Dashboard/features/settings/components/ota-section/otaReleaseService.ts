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

export type NativeRelease = OtaRelease;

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

/**
 * Converts generated technical release notes into short Persian user-facing highlights.
 * Raw English commit titles, file paths and changelog links are never shown to end users.
 */
export function summarizeReleaseNotes(notes: string): string {
  const text = notes.trim();

  if (!text) return "این نسخه شامل بهبودها و اصلاحات داشبورد است.";

  const lower = text.toLowerCase();
  const highlights: string[] = [];

  const add = (condition: boolean, value: string) => {
    if (condition && !highlights.includes(value)) highlights.push(value);
  };

  add(/fix|bug|patch|حل|رفع اشکال/.test(lower), "رفع اشکال‌ها و افزایش پایداری");
  add(
    /feature|add(ed)?|implement|قابلیت|امکان جدید/.test(lower),
    "افزودن یا تکمیل قابلیت‌های داشبورد",
  );
  add(/performance|optim|speed|سرعت|کارایی/.test(lower), "بهبود سرعت و عملکرد");
  add(/ui|ux|design|style|visual|ظاهر|رابط کاربری/.test(lower), "بهبود ظاهر و تجربه کاربری");
  add(/security|secure|امنیت/.test(lower), "بهبود امنیت");
  add(/ota|updat|بروزرسانی|به‌روزرسانی/.test(lower), "بهبود فرایند به‌روزرسانی");
  add(
    /mqtt|hardware|device|sensor|iot|دستگاه|سنسور/.test(lower),
    "بهبود ارتباط با دستگاه‌ها و تجهیزات",
  );

  if (highlights.length > 0) return highlights.slice(0, 4).join("، ");

  const persianLines = text
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*(?:[-*+]\s+|#+\s+)/, "")
        .replace(/\*{1,2}/g, "")
        .trim(),
    )
    .filter((line) => /[\u0600-\u06FF]/.test(line))
    .filter((line) => !/https?:|full changelog|what's changed/i.test(line))
    .slice(0, 3);

  return persianLines.length > 0
    ? persianLines.join("، ").slice(0, 240)
    : "این نسخه شامل بهبودها و اصلاحات داشبورد است.";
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


/**
 * Returns the newest stable Native release only when its universal APK asset,
 * GitHub download URL and SHA-256 metadata are all present and valid.
 */
export async function fetchLatestNativeRelease(
  signal?: AbortSignal,
): Promise<NativeRelease | null> {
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

    throw new Error(`دریافت انتشارهای Native از GitHub ناموفق بود (HTTP ${response.status}).`);
  }

  const payload: unknown = await response.json();

  if (!Array.isArray(payload)) {
    throw new Error("پاسخ GitHub برای انتشارهای Native معتبر نیست.");
  }

  const releases = payload
    .filter(isGitHubRelease)
    .filter(
      (release) =>
        release.tag_name.startsWith("native-v") &&
        parseSemVer(release.tag_name.slice("native-v".length)) !== null &&
        !release.draft &&
        !release.prerelease,
    )
    .sort(
      (left, right) =>
        compareSemVer(
          right.tag_name.slice("native-v".length),
          left.tag_name.slice("native-v".length),
        ) ?? 0,
    );

  const release = releases[0];

  if (!release) return null;

  const asset = release.assets.find((item) => item.name === "Home-Control-Dashboard.apk");

  if (!asset) {
    throw new Error("فایل APK عمومی در آخرین انتشار Native پیدا نشد.");
  }

  const digestMatch = /^sha256:([a-f0-9]{64})$/i.exec(asset.digest ?? "");

  if (!digestMatch) {
    throw new Error("هش SHA-256 فایل APK در اطلاعات GitHub موجود نیست؛ دریافت متوقف شد.");
  }

  const downloadUrl = new URL(asset.browser_download_url);
  const expectedPrefix = `${RELEASE_DOWNLOAD_PREFIX}${encodeURIComponent(release.tag_name)}/`;

  if (
    downloadUrl.protocol !== "https:" ||
    downloadUrl.hostname !== "github.com" ||
    !downloadUrl.href.startsWith(expectedPrefix) ||
    !downloadUrl.pathname.endsWith("/Home-Control-Dashboard.apk")
  ) {
    throw new Error("آدرس فایل APK با انتشار رسمی پروژه مطابقت ندارد.");
  }

  const releaseUrl = new URL(release.html_url);

  if (
    releaseUrl.protocol !== "https:" ||
    releaseUrl.hostname !== "github.com" ||
    !releaseUrl.pathname.endsWith(`/releases/tag/${release.tag_name}`)
  ) {
    throw new Error("آدرس صفحه انتشار Native معتبر نیست.");
  }

  return {
    version: release.tag_name.slice("native-v".length),
    title: release.name || release.tag_name,
    notes: release.body ?? "",
    releaseUrl: releaseUrl.href,
    downloadUrl: downloadUrl.href,
    sha256: digestMatch[1].toLowerCase(),
    size: asset.size,
    publishedAt: release.published_at,
  };
}
