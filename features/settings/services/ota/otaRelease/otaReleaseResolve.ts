/**
 * @file features/settings/services/ota/otaRelease/otaReleaseResolve.ts
 * @description Resolves the highest published, stable GitHub release for a
 * release track. Not re-exported from the public barrel.
 */

import { compareSemVer, parseSemVer } from "@/lib/versioning/semver";
import {
  GITHUB_API_HEADERS,
  MATCHING_TAG_REFS_API,
  RELEASE_BY_TAG_API,
} from "./otaReleaseConstants";
import {
  isGitHubRelease,
  isGitTagRefEntry,
  MAX_PUBLISHED_TAG_PROBES,
  type ResolvedTrackRelease,
  throwGitHubHttpError,
} from "./otaReleaseGuards";

/**
 * Resolves the highest published, non-draft, non-prerelease GitHub Release for a
 * track using lightweight matching-refs and exact-tag lookups (never the heavy
 * all-releases endpoint). If the newest SemVer tag is still building in CI or
 * remains an unpublished draft (404 on /releases/tags/{tag}), probing continues
 * down recent stable tags so updates never break during builds, while recording
 * the newer tag in `pendingReleaseVersion`.
 */
export async function resolveHighestStableTrackRelease(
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
