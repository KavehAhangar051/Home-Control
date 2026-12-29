/**
 * @file features/settings/services/ota/otaRelease/otaReleaseConstants.ts
 * @description API endpoints, regex guards and static tables shared by the OTA
 * and Native release services. Not re-exported from the public barrel.
 */

import type { NativeAbi } from "./otaReleaseTypes";

export const RELEASE_BY_TAG_API =
  "https://api.github.com/repos/KavehAhangar051/Home-Control-Dashboard/releases/tags/";

export const MATCHING_TAG_REFS_API =
  "https://api.github.com/repos/KavehAhangar051/Home-Control-Dashboard/git/matching-refs/tags/";

export const GITHUB_API_HEADERS = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
} as const;

export const OTA_ASSET_NAME = "home-control-ota.zip";

export const RELEASE_DOWNLOAD_PREFIX =
  "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/download/";

export const DEFAULT_NOTES_SUMMARY = "این نسخه شامل بهبودها و اصلاحات داشبورد است.";
export const DELTA_COMMENT_MARKER = "<!-- HOME_CONTROL_OTA_DELTA_V1";
export const LEGACY_OTA_RE = /^ota-(0|[1-9]\d*)-(0|[1-9]\d*)$/;
export const LEGACY_NATIVE_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
export const DELTA_COMMENT_RE = /<!-- HOME_CONTROL_OTA_DELTA_V1[\s\S]*?-->/;

export const DELTA_MANIFEST_RE =
  /<!-- HOME_CONTROL_OTA_DELTA_V1\s+sha256=([a-f0-9]{64})\s+base64=([A-Za-z0-9+/=]+)\s+-->/;

export const SHA256_DIGEST_RE = /^sha256:([a-f0-9]{64})$/i;
export const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
export const DELTA_ASSET_RE = /^home-control-delta-[a-f0-9]{64}[.](?:br|bin)$/;
export const LINE_SPLIT_RE = /\r?\n/;
export const LIST_PREFIX_RE = /^\s*(?:[-*+]\s+|#+\s+)/;
export const BOLD_MARK_RE = /\*{1,2}/g;
export const PERSIAN_CHAR_RE = /[\u0600-\u06FF]/;
export const CHANGELOG_NOISE_RE = /https?:|full changelog|what's changed/i;
export const ANDROID_UA_RE = /android/i;
export const ABI_ARM64_RE = /\b(?:arm64-v8a|aarch64|arm64|armv8[a-z0-9-]*)\b/i;
export const ABI_X86_64_RE = /\b(?:x86_64|x64|amd64)\b/i;
export const ABI_ARMV7_RE = /\b(?:armeabi-v7a|armeabi|armv7[a-z0-9-]*)\b/i;
export const ABI_X86_RE = /\b(?:x86|i686|i386)\b/i;

export const NOTE_HIGHLIGHT_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/fix|bug|patch|حل|رفع اشکال/i, "رفع اشکال‌ها و افزایش پایداری"],
  [/feature|add(?:ed)?|implement|قابلیت|امکان جدید/i, "افزودن یا تکمیل قابلیت‌های داشبورد"],
  [/performance|optim|speed|سرعت|کارایی/i, "بهبود سرعت و عملکرد"],
  [/ui|ux|design|style|visual|ظاهر|رابط کاربری/i, "بهبود ظاهر و تجربه کاربری"],
  [/security|secure|امنیت/i, "بهبود امنیت"],
  [/ota|updat|بروزرسانی|به‌روزرسانی/i, "بهبود فرایند به‌روزرسانی"],
  [/mqtt|hardware|device|sensor|iot|دستگاه|سنسور/i, "بهبود ارتباط با دستگاه‌ها و تجهیزات"],
];

export const ABI_ASSETS: ReadonlyArray<readonly [NativeAbi, string]> = [
  ["arm64-v8a", "Home-Control-Dashboard-arm64-v8a.apk"],
  ["armeabi-v7a", "Home-Control-Dashboard-armeabi-v7a.apk"],
  ["x86", "Home-Control-Dashboard-x86.apk"],
  ["x86_64", "Home-Control-Dashboard-x86_64.apk"],
];

export const HEX_BYTES: string[] = [];

for (let i = 0; i < 256; i += 1) {
  HEX_BYTES.push(i.toString(16).padStart(2, "0"));
}
