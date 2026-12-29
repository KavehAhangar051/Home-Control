/**
 * @file features/settings/services/ota/otaRelease/otaReleaseTypes.ts
 * @description Public and internal types for OTA bundles, Native APK releases
 * and GitHub release payloads.
 */

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  digest: string | null;
  size: number;
}

export interface GitHubRelease {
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
