/**
 * @file features/settings/services/ota/otaRelease/otaReleaseAbi.ts
 * @description Android ABI detection and Native APK download selection.
 */

import { compareSemVer } from "@/lib/versioning/semver";
import {
  ABI_ARM64_RE,
  ABI_ARMV7_RE,
  ABI_X86_64_RE,
  ABI_X86_RE,
  ANDROID_UA_RE,
} from "./otaReleaseConstants";
import type { NativeAbi, NativeApkDownload, NativeRelease } from "./otaReleaseTypes";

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
