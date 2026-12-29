/**
 * @file features/settings/services/ota/otaReleaseService.ts
 * @description Public entry point for the OTA release service. Re-exports
 * release types, GitHub fetchers, ABI helpers, manifest validation and note
 * summaries behind one stable import path.
 */

export {
  detectBrowserAndroidAbi,
  resolveBrowserAndroidAbi,
  selectNativeReleaseDownload,
} from "./otaRelease/otaReleaseAbi";
export {
  fetchLatestNativeRelease,
  fetchLatestOtaRelease,
} from "./otaRelease/otaReleaseFetch";
export { fetchLatestOtaManifest } from "./otaRelease/otaReleaseManifest";
export {
  normalizeLegacyDashboardVersion,
  summarizeReleaseNotes,
} from "./otaRelease/otaReleaseNotes";
export type {
  NativeAbi,
  NativeApkDownload,
  NativeRelease,
  OtaDeltaFile,
  OtaDeltaManifest,
  OtaRelease,
} from "./otaRelease/otaReleaseTypes";
