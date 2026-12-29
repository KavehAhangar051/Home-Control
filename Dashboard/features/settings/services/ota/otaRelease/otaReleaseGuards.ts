/**
 * @file features/settings/services/ota/otaRelease/otaReleaseGuards.ts
 * @description Runtime shape guards and HTTP error helpers for GitHub release
 * payloads. Not re-exported from the public barrel.
 */

import { isJsonBoolean, isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import type { GitHubRelease, GitHubReleaseAsset } from "./otaReleaseTypes";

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

export function isGitHubRelease(value: unknown): value is GitHubRelease {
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

export function isGitTagRefEntry(value: unknown): value is { ref: string } {
  return isJsonObject(value) && isJsonString(value["ref"]);
}

export function throwGitHubHttpError(status: number, failureLabel: string): never {
  if (status === 403) {
    throw new Error("محدودیت درخواست GitHub API اعمال شده است. کمی بعد دوباره تلاش کن.");
  }

  throw new Error(`${failureLabel} (HTTP ${status}).`);
}

export const MAX_PUBLISHED_TAG_PROBES = 8;

export interface ResolvedTrackRelease {
  release: GitHubRelease;
  pendingReleaseVersion?: string;
}
