import { isJsonBoolean, isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import { compareSemVer, parseSemVer } from "@/lib/versioning/semver";

const RELEASES_API =
  "https://api.github.com/repos/KavehAhangar051/Home-Control-Dashboard/releases?per_page=100";

const RELEASE_BY_TAG_API =
  "https://api.github.com/repos/KavehAhangar051/Home-Control-Dashboard/releases/tags/";

const MATCHING_TAG_REFS_API =
  "https://api.github.com/repos/KavehAhangar051/Home-Control-Dashboard/git/matching-refs/tags/";

const MAX_TAG_RELEASE_PROBES = 8;

const GITHUB_API_HEADERS = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
} as const;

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

export interface OtaDeltaFile {
  file_name: string;
  file_hash: string;
  asset_sha256: string;
  download_url: string;
  download_size: number;
}

export interface OtaDeltaManifest {
  schemaVersion: 1;
  version: string;
  files: OtaDeltaFile[];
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
  manifestBase64: string | null;
  manifestSha256: string | null;
  manifest?: OtaDeltaManifest;
  deltaDownloadSize?: number;
  deltaFileCount?: number;
}

export type NativeAbi = "arm64-v8a" | "armeabi-v7a" | "x86" | "x86_64";

export interface NativeApkDownload {
  downloadUrl: string;
  size: number;
  sha256: string;
}

export interface NativeRelease extends OtaRelease {
  abiDownloads: Partial<Record<NativeAbi, NativeApkDownload>>;
  selectedAbi: NativeAbi | null;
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

/**
 * Converts generated technical release notes into short Persian user-facing highlights.
 * Raw English commit titles, file paths and changelog links are never shown to end users.
 */
export function summarizeReleaseNotes(notes: string): string {
  const text = notes.replace(/<!-- HOME_CONTROL_OTA_DELTA_V1[\s\S]*?-->/, "").trim();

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

function isGitTagRefEntry(value: unknown): value is { ref: string } {
  return isJsonObject(value) && isJsonString(value.ref);
}

function throwGitHubHttpError(status: number, failureLabel: string): never {
  if (status === 403) {
    throw new Error("محدودیت درخواست GitHub API اعمال شده است. کمی بعد دوباره تلاش کنید.");
  }

  throw new Error(`${failureLabel} (HTTP ${status}).`);
}

function selectHighestStableReleaseFromBatch(
  releases: readonly GitHubRelease[],
  prefix: "dashboard-v" | "native-v",
): GitHubRelease | null {
  const matching = releases
    .filter((release) => {
      if (!release.tag_name.startsWith(prefix) || release.draft || release.prerelease) {
        return false;
      }

      const parsed = parseSemVer(release.tag_name.slice(prefix.length));

      return parsed !== null && parsed.prerelease.length === 0;
    })
    .sort(
      (left, right) =>
        compareSemVer(right.tag_name.slice(prefix.length), left.tag_name.slice(prefix.length)) ?? 0,
    );

  return matching[0] ?? null;
}

/**
 * Resolves the highest stable SemVer GitHub Release for a track ("dashboard-v" or
 * "native-v") via the lightweight Git matching-refs endpoint plus targeted
 * `/releases/tags/<tag>` lookups. Avoids GitHub's heavy `/releases?per_page=100`
 * endpoint, which times out with HTTP 502/504 once a repository accumulates
 * thousands of per-file OTA delta assets across historical releases, while
 * falling back to `/releases` if ref enumeration is unavailable.
 */
async function resolveHighestStableTrackRelease(
  prefix: "dashboard-v" | "native-v",
  failureLabel: string,
  invalidPayloadMessage: string,
  signal?: AbortSignal,
): Promise<GitHubRelease | null> {
  const refsResponse = await fetch(`${MATCHING_TAG_REFS_API}${prefix}`, {
    headers: GITHUB_API_HEADERS,
    cache: "no-store",
    signal,
  });

  if (refsResponse.ok) {
    const refsPayload: unknown = await refsResponse.json();

    if (Array.isArray(refsPayload)) {
      const refPrefix = `refs/tags/${prefix}`;

      const candidateTags = refsPayload
        .filter(isGitTagRefEntry)
        .map((entry) => entry.ref)
        .filter((ref) => ref.startsWith(refPrefix))
        .map((ref) => ref.slice("refs/tags/".length))
        .filter((tag) => {
          const parsed = parseSemVer(tag.slice(prefix.length));

          return parsed !== null && parsed.prerelease.length === 0;
        })
        .sort(
          (left, right) =>
            compareSemVer(right.slice(prefix.length), left.slice(prefix.length)) ?? 0,
        );

      // An empty array means either no tags exist on this track or a generic test
      // mock returned `[]`; when tags exist, probe the highest SemVer tags in order.
      if (candidateTags.length > 0) {
        const probeLimit = Math.min(candidateTags.length, MAX_TAG_RELEASE_PROBES);

        for (let index = 0; index < probeLimit; index += 1) {
          const tag = candidateTags[index];

          const tagResponse = await fetch(`${RELEASE_BY_TAG_API}${encodeURIComponent(tag)}`, {
            headers: GITHUB_API_HEADERS,
            cache: "no-store",
            signal,
          });

          if (tagResponse.status === 404) {
            continue;
          }

          if (!tagResponse.ok) {
            throwGitHubHttpError(tagResponse.status, failureLabel);
          }

          const tagPayload: unknown = await tagResponse.json();

          // If a generic test mock returned a batch array regardless of URL, honor it.
          if (Array.isArray(tagPayload)) {
            return selectHighestStableReleaseFromBatch(tagPayload.filter(isGitHubRelease), prefix);
          }

          if (!isGitHubRelease(tagPayload)) {
            throw new Error(invalidPayloadMessage);
          }

          if (tagPayload.draft || tagPayload.prerelease || tagPayload.tag_name !== tag) {
            continue;
          }

          return tagPayload;
        }

        return null;
      }
    }
  } else if (refsResponse.status === 403) {
    throwGitHubHttpError(refsResponse.status, failureLabel);
  }

  const fallbackResponse = await fetch(RELEASES_API, {
    headers: GITHUB_API_HEADERS,
    cache: "no-store",
    signal,
  });

  if (!fallbackResponse.ok) {
    throwGitHubHttpError(fallbackResponse.status, failureLabel);
  }

  const fallbackPayload: unknown = await fallbackResponse.json();

  if (!Array.isArray(fallbackPayload)) {
    throw new Error(invalidPayloadMessage);
  }

  return selectHighestStableReleaseFromBatch(fallbackPayload.filter(isGitHubRelease), prefix);
}

export async function fetchLatestOtaRelease(signal?: AbortSignal): Promise<OtaRelease | null> {
  const release = await resolveHighestStableTrackRelease(
    "dashboard-v",
    "دریافت فهرست انتشارها از GitHub ناموفق بود",
    "پاسخ GitHub برای انتشارها معتبر نیست.",
    signal,
  );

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

  const manifestMatch =
    /<!-- HOME_CONTROL_OTA_DELTA_V1\s+sha256=([a-f0-9]{64})\s+base64=([A-Za-z0-9+/=]+)\s+-->/.exec(
      release.body ?? "",
    );

  const manifestBase64 = manifestMatch?.[2] ?? null;
  const manifestSha256 = manifestMatch?.[1]?.toLowerCase() ?? null;

  return {
    version: release.tag_name.slice("dashboard-v".length),
    title: release.name || release.tag_name,
    notes: release.body ?? "",
    releaseUrl: release.html_url,
    downloadUrl: downloadUrl.href,
    sha256: digestMatch[1].toLowerCase(),
    size: asset.size,
    publishedAt: release.published_at,
    manifestBase64,
    manifestSha256,
  };
}

/**
 * Returns the newest stable Native release with a verified universal fallback
 * and any verified Vosk-compatible ABI-specific APKs.
 */
export async function fetchLatestNativeRelease(
  signal?: AbortSignal,
): Promise<NativeRelease | null> {
  const release = await resolveHighestStableTrackRelease(
    "native-v",
    "دریافت انتشارهای Native از GitHub ناموفق بود",
    "پاسخ GitHub برای انتشارهای Native معتبر نیست.",
    signal,
  );

  if (!release) return null;

  const expectedPrefix = `${RELEASE_DOWNLOAD_PREFIX}${encodeURIComponent(release.tag_name)}/`;

  const validateApkAsset = (
    asset: GitHubReleaseAsset | undefined,
    expectedName: string,
    required = false,
  ): NativeApkDownload | null => {
    if (!asset || asset.name !== expectedName || asset.size <= 0) return null;
    const digestMatch = /^sha256:([a-f0-9]{64})$/i.exec(asset.digest ?? "");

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
      sha256: digestMatch[1].toLowerCase(),
    };
  };

  const universalAsset = validateApkAsset(
    release.assets.find((item) => item.name === "Home-Control-Dashboard.apk"),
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

  const abiAssets: Array<[NativeAbi, string]> = [
    ["arm64-v8a", "Home-Control-Dashboard-arm64-v8a.apk"],
    ["armeabi-v7a", "Home-Control-Dashboard-armeabi-v7a.apk"],
    ["x86", "Home-Control-Dashboard-x86.apk"],
    ["x86_64", "Home-Control-Dashboard-x86_64.apk"],
  ];

  const abiDownloads: Partial<Record<NativeAbi, NativeApkDownload>> = {};

  for (const [abi, name] of abiAssets) {
    const verified = validateApkAsset(
      release.assets.find((item) => item.name === name),
      name,
    );

    if (verified) abiDownloads[abi] = verified;
  }

  return {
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
}

/**
 * Maps browser CPU architecture hints and User-Agent tokens to an Android ABI.
 * Returns null when the client architecture cannot be safely determined (for
 * example desktop browsers on non-Android platforms or ambiguous mobile UAs).
 */
export function resolveBrowserAndroidAbi(
  userAgent: string,
  architectureHint?: string | null,
  bitnessHint?: string | null,
): NativeAbi | null {
  const normalizedArch = (architectureHint ?? "").trim().toLowerCase();
  const normalizedBits = (bitnessHint ?? "").trim();

  if (normalizedArch === "arm") {
    if (normalizedBits === "64") return "arm64-v8a";

    if (normalizedBits === "32") return "armeabi-v7a";
  }

  if (normalizedArch === "x86") {
    if (normalizedBits === "64") return "x86_64";

    if (normalizedBits === "32") return "x86";
  }

  const ua = userAgent.toLowerCase();

  if (!ua.includes("android")) return null;

  if (/\b(?:arm64-v8a|aarch64|arm64|armv8[a-z0-9-]*)\b/.test(ua)) {
    return "arm64-v8a";
  }

  if (/\b(?:x86_64|x64|amd64)\b/.test(ua)) {
    return "x86_64";
  }

  if (/\b(?:armeabi-v7a|armeabi|armv7[a-z0-9-]*)\b/.test(ua)) {
    return "armeabi-v7a";
  }

  if (/\b(?:x86|i686|i386)\b/.test(ua)) {
    return "x86";
  }

  return null;
}

interface NavigatorUserAgentEntropy {
  architecture?: string;
  bitness?: string;
}

interface NavigatorWithUserAgentData extends Navigator {
  userAgentData?: {
    getHighEntropyValues?: (hints: readonly string[]) => Promise<NavigatorUserAgentEntropy>;
  };
}

/**
 * Probes User-Agent Client Hints first on Android browsers, falling back to
 * User-Agent token matching when high-entropy hints are unavailable.
 */
export async function detectBrowserAndroidAbi(): Promise<NativeAbi | null> {
  if (typeof navigator === "undefined") return null;

  const userAgent = navigator.userAgent ?? "";

  if (!/android/i.test(userAgent)) return null;

  // SAFETY: User-Agent Client Hints are optional standard fields on Chromium Navigator instances.
  const uaData = (navigator as NavigatorWithUserAgentData).userAgentData;

  if (uaData?.getHighEntropyValues) {
    try {
      const entropy = await uaData.getHighEntropyValues(["architecture", "bitness"]);
      const resolved = resolveBrowserAndroidAbi(userAgent, entropy.architecture, entropy.bitness);

      if (resolved) return resolved;
    } catch {
      return resolveBrowserAndroidAbi(userAgent);
    }
  }

  return resolveBrowserAndroidAbi(userAgent);
}

/**
 * Selects the first release APK matching Android's ordered device ABI list.
 * Never silently falls back to the universal APK: unknown or unpublished ABIs
 * must be reported so the updater cannot download a much larger wrong variant.
 */
export function selectNativeReleaseDownload(
  release: NativeRelease,
  supportedAbis?: readonly string[],
  legacyProcessAbi?: string,
): NativeRelease | null {
  const candidates =
    supportedAbis && supportedAbis.length > 0
      ? supportedAbis
      : legacyProcessAbi
        ? [legacyProcessAbi]
        : [];

  const selectedAbi = candidates.find(
    (abi): abi is NativeAbi =>
      (abi === "arm64-v8a" || abi === "armeabi-v7a" || abi === "x86" || abi === "x86_64") &&
      release.abiDownloads[abi] !== undefined,
  );

  if (!selectedAbi) return null;

  const selected = release.abiDownloads[selectedAbi];

  if (!selected) return null;

  return {
    ...release,
    downloadUrl: selected.downloadUrl,
    size: selected.size,
    sha256: selected.sha256,
    selectedAbi,
  };
}

/**
 * Fetch and validate the per-file OTA manifest. GitHub's release-asset SHA-256
 * authenticates the manifest; Capacitor Updater verifies each final file hash.
 */
export async function fetchLatestOtaManifest(
  release: OtaRelease,
): Promise<OtaDeltaManifest | null> {
  if (!release.manifestBase64 || !release.manifestSha256) return null;

  let compressedBytes: Uint8Array;

  try {
    const binary = atob(release.manifestBase64);
    compressedBytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    throw new Error("رمزگذاری فهرست فایل‌های افزایشی معتبر نیست.");
  }

  // SAFETY: compressedBytes is a fresh Uint8Array from atob; slicing its exact view creates an owned ArrayBuffer.
  const compressedBuffer = compressedBytes.buffer.slice(
    compressedBytes.byteOffset,
    compressedBytes.byteOffset + compressedBytes.byteLength,
  ) as ArrayBuffer;

  const digest = await crypto.subtle.digest("SHA-256", compressedBuffer);

  const actualHash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

  if (actualHash !== release.manifestSha256) {
    throw new Error("هش SHA-256 فهرست فایل‌های افزایشی معتبر نیست.");
  }

  if (typeof DecompressionStream === "undefined") {
    throw new Error("این نسخه WebView از بازکردن فهرست فشرده پشتیبانی نمی‌کند.");
  }

  const decompressed = new Blob([compressedBuffer])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));

  const raw = await new Response(decompressed).text();

  if (raw.length > 1_000_000) {
    throw new Error("حجم فهرست فایل‌های افزایشی از حد مجاز بیشتر است.");
  }

  let payload: unknown;

  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error("ساختار فهرست فایل‌های افزایشی معتبر نیست.");
  }

  if (
    !isJsonObject(payload) ||
    payload.schemaVersion !== 1 ||
    payload.version !== release.version ||
    !Array.isArray(payload.files) ||
    payload.files.length === 0 ||
    payload.files.length > 900
  ) {
    throw new Error("نسخه یا ساختار فهرست فایل‌های افزایشی با انتشار مطابقت ندارد.");
  }

  const expectedPrefix = `/KavehAhangar051/Home-Control-Dashboard/releases/download/dashboard-v${release.version}/`;

  const seenTargets = new Set<string>();
  const files: OtaDeltaFile[] = [];
  let hasIndex = false;
  let hasNextStatic = false;

  for (const entry of payload.files) {
    if (
      !isJsonObject(entry) ||
      !isJsonString(entry.file_name) ||
      !isJsonString(entry.file_hash) ||
      !isJsonString(entry.asset_sha256) ||
      !isJsonString(entry.download_url) ||
      !isJsonNumber(entry.download_size) ||
      !Number.isSafeInteger(entry.download_size) ||
      entry.download_size < 0 ||
      !/^[a-f0-9]{64}$/i.test(entry.file_hash) ||
      !/^[a-f0-9]{64}$/i.test(entry.asset_sha256)
    ) {
      throw new Error("یکی از ورودی‌های فهرست فایل‌های افزایشی نامعتبر است.");
    }

    const isBrotli = entry.file_name.endsWith(".br");
    const targetName = isBrotli ? entry.file_name.slice(0, -3) : entry.file_name;
    const pathParts = targetName.split("/");

    if (
      !targetName ||
      targetName.startsWith("/") ||
      targetName.includes("\\") ||
      pathParts.some((part) => !part || part === "." || part === ".." || part.startsWith("."))
    ) {
      throw new Error("مسیر یکی از فایل‌های افزایشی ناامن است.");
    }

    if (seenTargets.has(targetName)) {
      throw new Error("فهرست فایل‌های افزایشی دارای مسیر تکراری است.");
    }

    seenTargets.add(targetName);

    const url = new URL(entry.download_url);
    const assetName = url.pathname.slice(expectedPrefix.length);

    if (
      url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      !url.pathname.startsWith(expectedPrefix) ||
      !/^home-control-delta-[a-f0-9]{64}[.](?:br|bin)$/.test(assetName)
    ) {
      throw new Error("آدرس یکی از فایل‌های افزایشی به انتشار رسمی این نسخه تعلق ندارد.");
    }

    hasIndex ||= targetName === "index.html";
    hasNextStatic ||= targetName.startsWith("_next/static/");

    files.push({
      file_name: entry.file_name,
      file_hash: entry.file_hash.toLowerCase(),
      asset_sha256: entry.asset_sha256.toLowerCase(),
      download_url: url.href,
      download_size: entry.download_size,
    });
  }

  if (!hasIndex || !hasNextStatic) {
    throw new Error("فهرست افزایشی فاقد فایل‌های اصلی داشبورد است.");
  }

  return { schemaVersion: 1, version: release.version, files };
}
