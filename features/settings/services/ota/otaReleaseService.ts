import { isJsonBoolean, isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import { compareSemVer, parseSemVer } from "@/lib/versioning/semver";

const RELEASE_BY_TAG_API =
  "https://api.github.com/repos/KavehAhangar051/Home-Control-Dashboard/releases/tags/";

const MATCHING_TAG_REFS_API =
  "https://api.github.com/repos/KavehAhangar051/Home-Control-Dashboard/git/matching-refs/tags/";

const GITHUB_API_HEADERS = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
} as const;

const OTA_ASSET_NAME = "home-control-ota.zip";

const RELEASE_DOWNLOAD_PREFIX =
  "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/";

const DEFAULT_NOTES_SUMMARY = "این نسخه شامل بهبودها و اصلاحات داشبورد است.";
const DELTA_COMMENT_MARKER = "<!-- HOME_CONTROL_OTA_DELTA_V1";
const LEGACY_OTA_RE = /^ota-(0|[1-9]\d*)-(0|[1-9]\d*)$/;
const LEGACY_NATIVE_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const DELTA_COMMENT_RE = /<!-- HOME_CONTROL_OTA_DELTA_V1[\s\S]*?-->/;

const DELTA_MANIFEST_RE =
  /<!-- HOME_CONTROL_OTA_DELTA_V1\s+sha256=([a-f0-9]{64})\s+base64=([A-Za-z0-9+/=]+)\s+-->/;

const SHA256_DIGEST_RE = /^sha256:([a-f0-9]{64})$/i;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
const DELTA_ASSET_RE = /^home-control-delta-[a-f0-9]{64}[.](?:br|bin)$/;
const LINE_SPLIT_RE = /\r?\n/;
const LIST_PREFIX_RE = /^\s*(?:[-*+]\s+|#+\s+)/;
const BOLD_MARK_RE = /\*{1,2}/g;
const PERSIAN_CHAR_RE = /[\u0600-\u06FF]/;
const CHANGELOG_NOISE_RE = /https?:|full changelog|what's changed/i;
const ANDROID_UA_RE = /android/i;
const ABI_ARM64_RE = /\b(?:arm64-v8a|aarch64|arm64|armv8[a-z0-9-]*)\b/i;
const ABI_X86_64_RE = /\b(?:x86_64|x64|amd64)\b/i;
const ABI_ARMV7_RE = /\b(?:armeabi-v7a|armeabi|armv7[a-z0-9-]*)\b/i;
const ABI_X86_RE = /\b(?:x86|i686|i386)\b/i;

const NOTE_HIGHLIGHT_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/fix|bug|patch|حل|رفع اشکال/i, "رفع اشکال‌ها و افزایش پایداری"],
  [/feature|add(?:ed)?|implement|قابلیت|امکان جدید/i, "افزودن یا تکمیل قابلیت‌های داشبورد"],
  [/performance|optim|speed|سرعت|کارایی/i, "بهبود سرعت و عملکرد"],
  [/ui|ux|design|style|visual|ظاهر|رابط کاربری/i, "بهبود ظاهر و تجربه کاربری"],
  [/security|secure|امنیت/i, "بهبود امنیت"],
  [/ota|updat|بروزرسانی|به‌روزرسانی/i, "بهبود فرایند به‌روزرسانی"],
  [/mqtt|hardware|device|sensor|iot|دستگاه|سنسور/i, "بهبود ارتباط با دستگاه‌ها و تجهیزات"],
];

const ABI_ASSETS: ReadonlyArray<readonly [NativeAbi, string]> = [
  ["arm64-v8a", "Home-Control-Dashboard-arm64-v8a.apk"],
  ["armeabi-v7a", "Home-Control-Dashboard-armeabi-v7a.apk"],
  ["x86", "Home-Control-Dashboard-x86.apk"],
  ["x86_64", "Home-Control-Dashboard-x86_64.apk"],
];

const HEX_BYTES: string[] = [];

for (let i = 0; i < 256; i += 1) {
  HEX_BYTES.push(i.toString(16).padStart(2, "0"));
}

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
  pendingReleaseVersion?: string;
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
    isJsonString(value["name"]) &&
    isJsonString(value["browser_download_url"]) &&
    isNullableJsonString(value["digest"]) &&
    isJsonNumber(value["size"])
  );
}

function isGitHubRelease(value: unknown): value is GitHubRelease {
  if (!isJsonObject(value)) return false;

  return (
    isJsonString(value["tag_name"]) &&
    isNullableJsonString(value["name"]) &&
    isNullableJsonString(value["body"]) &&
    isJsonString(value["html_url"]) &&
    isJsonBoolean(value["draft"]) &&
    isJsonBoolean(value["prerelease"]) &&
    isNullableJsonString(value["published_at"]) &&
    isJsonString(value["created_at"]) &&
    Array.isArray(value["assets"]) &&
    value["assets"].every(isGitHubReleaseAsset)
  );
}

/**
 * Maps legacy build identifiers to the SemVer migration baseline.
 * Legacy OTA tags used the GitHub run number as the third numeric component.
 */
export function normalizeLegacyDashboardVersion(value: string): string | null {
  if (!value) return null;

  if (parseSemVer(value)) return value;

  if (value.startsWith("ota-")) {
    const legacyOta = LEGACY_OTA_RE.exec(value);

    return legacyOta ? `1.0.${legacyOta[1]}` : null;
  }

  if (value.includes(".")) {
    const legacyNative = LEGACY_NATIVE_RE.exec(value);

    if (legacyNative) return `${legacyNative[1]}.${legacyNative[2]}.${legacyNative[3]}`;
  }

  return null;
}

/**
 * Converts generated technical release notes into short Persian user-facing highlights.
 * Raw English commit titles, file paths and changelog links are never shown to end users.
 */
export function summarizeReleaseNotes(notes: string): string {
  const cleaned = notes.includes(DELTA_COMMENT_MARKER)
    ? notes.replace(DELTA_COMMENT_RE, "")
    : notes;

  const text = cleaned.trim();

  if (!text) return DEFAULT_NOTES_SUMMARY;

  const highlights: string[] = [];

  for (let i = 0; i < NOTE_HIGHLIGHT_RULES.length; i += 1) {
    const rule = NOTE_HIGHLIGHT_RULES[i];

    if (rule && rule[0].test(text)) {
      highlights.push(rule[1]);

      if (highlights.length === 4) break;
    }
  }

  if (highlights.length > 0) return highlights.join("، ");

  const lines = text.split(LINE_SPLIT_RE);
  const persianLines: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line === undefined) continue;
    const normalized = line.replace(LIST_PREFIX_RE, "").replace(BOLD_MARK_RE, "").trim();

    if (!normalized || !PERSIAN_CHAR_RE.test(normalized) || CHANGELOG_NOISE_RE.test(normalized)) {
      continue;
    }

    persianLines.push(normalized);

    if (persianLines.length === 3) break;
  }

  return persianLines.length > 0 ? persianLines.join("، ").slice(0, 240) : DEFAULT_NOTES_SUMMARY;
}

function isGitTagRefEntry(value: unknown): value is { ref: string } {
  return isJsonObject(value) && isJsonString(value["ref"]);
}

function throwGitHubHttpError(status: number, failureLabel: string): never {
  if (status === 403) {
    throw new Error("محدودیت درخواست GitHub API اعمال شده است. کمی بعد دوباره تلاش کن.");
  }

  throw new Error(`${failureLabel} (HTTP ${status}).`);
}

const MAX_PUBLISHED_TAG_PROBES = 8;

interface ResolvedTrackRelease {
  release: GitHubRelease;
  pendingReleaseVersion?: string;
}

/**
 * Resolves the highest published, non-draft, non-prerelease GitHub Release for a
 * track using lightweight matching-refs and exact-tag lookups (never the heavy
 * all-releases endpoint). If the newest SemVer tag is still building in CI or
 * remains an unpublished draft (404 on /releases/tags/{tag}), probing continues
 * down recent stable tags so updates never break during builds, while recording
 * the newer tag in `pendingReleaseVersion`.
 */
async function resolveHighestStableTrackRelease(
  prefix: "dashboard-v" | "native-v",
  failureLabel: string,
  invalidPayloadMessage: string,
  signal?: AbortSignal,
): Promise<ResolvedTrackRelease | null> {
  const refsResponse = await fetch(`${MATCHING_TAG_REFS_API}${prefix}`, {
    headers: GITHUB_API_HEADERS,
    cache: "no-store",
    signal: signal ?? null,
  });

  if (!refsResponse.ok) throwGitHubHttpError(refsResponse.status, failureLabel);

  const refsPayload: unknown = await refsResponse.json();

  if (!Array.isArray(refsPayload)) throw new Error(invalidPayloadMessage);

  const refPrefix = `refs/tags/${prefix}`;
  const refsTagPrefixLen = "refs/tags/".length;
  const candidateTags: string[] = [];

  for (let i = 0; i < refsPayload.length; i += 1) {
    const entry = refsPayload[i];

    if (!isGitTagRefEntry(entry) || !entry.ref.startsWith(refPrefix)) continue;

    const tag = entry.ref.slice(refsTagPrefixLen);
    const parsed = parseSemVer(tag.slice(prefix.length));

    if (parsed !== null && (parsed.prerelease?.length ?? 0) === 0) {
      candidateTags.push(tag);
    }
  }

  if (candidateTags.length === 0) return null;

  candidateTags.sort(
    (left, right) => compareSemVer(right.slice(prefix.length), left.slice(prefix.length)) ?? 0,
  );

  let pendingReleaseVersion: string | undefined;

  for (const candidateTag of candidateTags.slice(0, MAX_PUBLISHED_TAG_PROBES)) {
    const tagResponse = await fetch(`${RELEASE_BY_TAG_API}${encodeURIComponent(candidateTag)}`, {
      headers: GITHUB_API_HEADERS,
      cache: "no-store",
      signal: signal ?? null,
    });

    if (tagResponse.status === 404) {
      pendingReleaseVersion ??= candidateTag.slice(prefix.length);
      continue;
    }

    if (!tagResponse.ok) throwGitHubHttpError(tagResponse.status, failureLabel);

    const tagPayload: unknown = await tagResponse.json();

    if (!isGitHubRelease(tagPayload)) throw new Error(invalidPayloadMessage);

    if (tagPayload.tag_name !== candidateTag || tagPayload.draft || tagPayload.prerelease) {
      pendingReleaseVersion ??= candidateTag.slice(prefix.length);
      continue;
    }

    return {
      release: tagPayload,
      ...(pendingReleaseVersion !== undefined ? { pendingReleaseVersion } : {}),
    };
  }

  return null;
}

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
  if (architectureHint && bitnessHint) {
    const normalizedArch = architectureHint.trim().toLowerCase();
    const normalizedBits = bitnessHint.trim();

    if (normalizedArch === "arm") {
      if (normalizedBits === "64") return "arm64-v8a";

      if (normalizedBits === "32") return "armeabi-v7a";
    }

    if (normalizedArch === "x86") {
      if (normalizedBits === "64") return "x86_64";

      if (normalizedBits === "32") return "x86";
    }
  }

  if (!userAgent || !ANDROID_UA_RE.test(userAgent)) return null;

  if (ABI_ARM64_RE.test(userAgent)) return "arm64-v8a";

  if (ABI_X86_64_RE.test(userAgent)) return "x86_64";

  if (ABI_ARMV7_RE.test(userAgent)) return "armeabi-v7a";

  if (ABI_X86_RE.test(userAgent)) return "x86";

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

  if (!ANDROID_UA_RE.test(userAgent)) return null;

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
  currentNativeVersion?: string,
): NativeRelease | null {
  // Older bridges only allow the universal APK URL. Use ABI assets only after
  // the Native 1.4.7 bridge explicitly supports all official ABI filenames.
  const abiBridgeVersion = currentNativeVersion
    ? compareSemVer(currentNativeVersion, "1.4.7")
    : null;

  if (abiBridgeVersion === null || abiBridgeVersion < 0) {
    return { ...release, selectedAbi: null };
  }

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
    const len = binary.length;
    compressedBytes = new Uint8Array(len);

    for (let i = 0; i < len; i += 1) {
      compressedBytes[i] = binary.charCodeAt(i);
    }
  } catch {
    throw new Error("رمزگذاری فهرست فایل‌های افزایشی معتبر نیست.");
  }

  // SAFETY: compressedBytes is a fresh Uint8Array from atob; slicing its exact view creates an owned ArrayBuffer.
  const compressedBuffer = compressedBytes.buffer.slice(
    compressedBytes.byteOffset,
    compressedBytes.byteOffset + compressedBytes.byteLength,
  ) as ArrayBuffer;

  const digest = await crypto.subtle.digest("SHA-256", compressedBuffer);
  const digestBytes = new Uint8Array(digest);
  let actualHash = "";

  for (let i = 0; i < digestBytes.length; i += 1) {
    actualHash += HEX_BYTES[digestBytes[i]!]!;
  }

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
    payload["schemaVersion"] !== 1 ||
    payload["version"] !== release.version ||
    !Array.isArray(payload["files"]) ||
    payload["files"].length === 0 ||
    payload["files"].length > 900
  ) {
    throw new Error("نسخه یا ساختار فهرست فایل‌های افزایشی با انتشار مطابقت ندارد.");
  }

  const expectedPrefix = `/KavehAhangar051/Home-Control-Dashboard/releases/download/dashboard-v${release.version}/`;

  const seenTargets = new Set<string>();
  const files: OtaDeltaFile[] = [];
  let hasIndex = false;
  let hasNextStatic = false;

  for (const entry of payload["files"]) {
    if (
      !isJsonObject(entry) ||
      !isJsonString(entry["file_name"]) ||
      !isJsonString(entry["file_hash"]) ||
      !isJsonString(entry["asset_sha256"]) ||
      !isJsonString(entry["download_url"]) ||
      !isJsonNumber(entry["download_size"]) ||
      !Number.isSafeInteger(entry["download_size"]) ||
      entry["download_size"] < 0 ||
      !SHA256_HEX_RE.test(entry["file_hash"]) ||
      !SHA256_HEX_RE.test(entry["asset_sha256"])
    ) {
      throw new Error("یکی از ورودی‌های فهرست فایل‌های افزایشی نامعتبر است.");
    }

    const isBrotli = entry["file_name"].endsWith(".br");
    const targetName = isBrotli ? entry["file_name"].slice(0, -3) : entry["file_name"];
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

    const url = new URL(entry["download_url"]);
    const assetName = url.pathname.slice(expectedPrefix.length);

    if (
      url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      !url.pathname.startsWith(expectedPrefix) ||
      !DELTA_ASSET_RE.test(assetName)
    ) {
      throw new Error("آدرس یکی از فایل‌های افزایشی به انتشار رسمی این نسخه تعلق ندارد.");
    }

    hasIndex ||= targetName === "index.html";
    hasNextStatic ||= targetName.startsWith("_next/static/");

    files.push({
      file_name: entry["file_name"],
      file_hash: entry["file_hash"].toLowerCase(),
      asset_sha256: entry["asset_sha256"].toLowerCase(),
      download_url: url.href,
      download_size: entry["download_size"],
    });
  }

  if (!hasIndex || !hasNextStatic) {
    throw new Error("فهرست افزایشی فاقد فایل‌های اصلی داشبورد است.");
  }

  return { schemaVersion: 1, version: release.version, files };
}
