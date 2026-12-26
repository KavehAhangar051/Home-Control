import { readFile } from "node:fs/promises";

const API = "https://api.github.com";
const REPOSITORY = process.env.GITHUB_REPOSITORY || "KavehAhangar051/Home-Control-Dashboard";
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const KEEP_PER_TRACK = Math.max(1, Number.parseInt(process.env.KEEP_RELEASES_PER_TRACK || "5", 10) || 5);
const IN_FLIGHT_DRAFT_GRACE_MS = 45 * 60 * 1000;
const PAGE_SIZE = 30;
const MAX_RETRIES = 4;
const DRY_RUN = process.argv.includes("--dry-run");
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const TRACK_TAG_RE = /^(dashboard|native)-v(.+)$/;
const LEGACY_TAG_RE = /^(?:ota-|android-build-)/;

if (!TOKEN) {
  throw new Error("GH_TOKEN or GITHUB_TOKEN is required.");
}

const headers = {
  Accept: "application/vnd.github+json",
  Authorization: "Bearer " + TOKEN,
  "X-GitHub-Api-Version": "2022-11-28",
};

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseSemVer(raw) {
  if (typeof raw !== "string") return null;
  const match = SEMVER_RE.exec(raw.trim());
  if (!match) return null;
  const prerelease = match[4] ? match[4].split(".") : [];
  if (prerelease.some((id) => id.length === 0 || (/^\d+$/.test(id) && id.length > 1 && id.startsWith("0")))) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease,
  };
}

function compareSemVer(leftRaw, rightRaw) {
  const left = parseSemVer(leftRaw);
  const right = parseSemVer(rightRaw);
  if (!left || !right) return null;
  if (left.major !== right.major) return left.major - right.major;
  if (left.minor !== right.minor) return left.minor - right.minor;
  if (left.patch !== right.patch) return left.patch - right.patch;
  if (left.prerelease.length === 0 && right.prerelease.length === 0) return 0;
  if (left.prerelease.length === 0) return 1;
  if (right.prerelease.length === 0) return -1;
  const maxLen = Math.max(left.prerelease.length, right.prerelease.length);
  for (let i = 0; i < maxLen; i += 1) {
    const a = left.prerelease[i];
    const b = right.prerelease[i];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    const aNum = /^\d+$/.test(a);
    const bNum = /^\d+$/.test(b);
    if (aNum && bNum) {
      const diff = Number(a) - Number(b);
      if (diff !== 0) return diff;
    } else if (aNum !== bNum) {
      return aNum ? -1 : 1;
    } else if (a !== b) {
      return a < b ? -1 : 1;
    }
  }
  return 0;
}

function parseTrackTag(tagName) {
  if (typeof tagName !== "string") return null;
  const match = TRACK_TAG_RE.exec(tagName);
  if (!match) return null;
  const parsed = parseSemVer(match[2]);
  if (!parsed) return null;
  return { track: match[1], version: match[2], isPrerelease: parsed.prerelease.length > 0 };
}

async function readCurrentVersions() {
  try {
    const raw = await readFile(new URL("../version.json", import.meta.url), "utf8");
    const parsed = JSON.parse(raw);
    return {
      dashboard: typeof parsed?.dashboard === "string" ? parsed.dashboard : null,
      native: typeof parsed?.native === "string" ? parsed.native : null,
    };
  } catch {
    return { dashboard: null, native: null };
  }
}

async function request(path, options = {}) {
  const allowStatuses = options.allowStatuses || [];
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response;
    try {
      response = await fetch(API + path, {
        ...options,
        headers: { ...headers, ...options.headers },
        signal: AbortSignal.timeout(25_000),
      });
    } catch (error) {
      if (attempt === MAX_RETRIES) throw error;
      await wait(500 * 2 ** attempt);
      continue;
    }

    if (response.ok || response.status === 404 || allowStatuses.includes(response.status)) {
      return response;
    }

    const retryable =
      response.status === 429 ||
      response.status === 500 ||
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504 ||
      (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");

    if (!retryable || attempt === MAX_RETRIES) {
      const detail = await response.text();
      throw new Error(
        (options.method || "GET") + " " + path + " failed: HTTP " + response.status + " " + detail,
      );
    }

    const retryAfter = Number(response.headers.get("retry-after"));
    const delay = Number.isFinite(retryAfter) && retryAfter > 0
      ? retryAfter * 1000
      : 500 * 2 ** attempt;
    await wait(delay);
  }

  throw new Error("Request retry budget exhausted: " + path);
}

async function listReleases() {
  const releases = [];
  for (let page = 1; ; page += 1) {
    const response = await request(
      "/repos/" + REPOSITORY + "/releases?per_page=" + PAGE_SIZE + "&page=" + page,
      { method: "GET" },
    );
    const batch = await response.json();
    if (!Array.isArray(batch)) throw new Error("GitHub releases response was not an array.");
    releases.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return releases;
}

async function listAllTags() {
  const response = await request(
    "/repos/" + REPOSITORY + "/git/matching-refs/tags/",
    { method: "GET" },
  );
  const refs = await response.json();
  if (!Array.isArray(refs)) throw new Error("GitHub tag refs response was not an array.");
  return refs
    .map((item) => item.ref)
    .filter((ref) => typeof ref === "string" && ref.startsWith("refs/tags/"))
    .map((ref) => ref.slice("refs/tags/".length));
}

async function runPool(items, concurrency, task) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      await task(items[index]);
    }
  });
  await Promise.all(workers);
}

function isFreshInFlightDraft(release, highestPublishedVersion, nowMs) {
  if (!release.draft) return false;
  const info = parseTrackTag(release.tag_name);
  if (!info || info.isPrerelease) return false;
  const createdMs = Date.parse(release.created_at || "");
  if (!Number.isFinite(createdMs) || nowMs - createdMs > IN_FLIGHT_DRAFT_GRACE_MS) {
    return false;
  }
  if (!highestPublishedVersion) return true;
  const order = compareSemVer(info.version, highestPublishedVersion);
  return order !== null && order > 0;
}

async function main() {
  const nowMs = Date.now();
  const [releases, allTags, currentVersions] = await Promise.all([
    listReleases(),
    listAllTags(),
    readCurrentVersions(),
  ]);

  const retainedReleaseIds = new Set();
  const retainedTagNames = new Set();
  const trackSummary = {};

  for (const track of ["dashboard", "native"]) {
    const published = releases
      .map((release) => ({ release, info: parseTrackTag(release.tag_name) }))
      .filter(
        ({ release, info }) =>
          info &&
          info.track === track &&
          !info.isPrerelease &&
          !release.draft &&
          !release.prerelease,
      )
      .sort((left, right) => {
        const cmp = compareSemVer(right.info.version, left.info.version);
        if (cmp !== null && cmp !== 0) return cmp;
        return (
          Date.parse(right.release.published_at || right.release.created_at) -
          Date.parse(left.release.published_at || left.release.created_at)
        );
      });

    // Deduplicate by tag_name in case multiple release entries ever exist for the same tag.
    const uniquePublished = [];
    const seenTags = new Set();
    for (const entry of published) {
      if (seenTags.has(entry.release.tag_name)) continue;
      seenTags.add(entry.release.tag_name);
      uniquePublished.push(entry);
    }

    const keptPublished = uniquePublished.slice(0, KEEP_PER_TRACK);
    const highestPublishedVersion = keptPublished[0]?.info.version ?? null;
    for (const entry of keptPublished) {
      retainedReleaseIds.add(entry.release.id);
      retainedTagNames.add(entry.release.tag_name);
    }

    // Protect an active in-flight release build (fresh draft or unreleased current version.json tag)
    // that is strictly newer than the highest published release of this track.
    const protectedInFlight = [];
    for (const release of releases) {
      const info = parseTrackTag(release.tag_name);
      if (!info || info.track !== track) continue;
      if (isFreshInFlightDraft(release, highestPublishedVersion, nowMs)) {
        retainedReleaseIds.add(release.id);
        retainedTagNames.add(release.tag_name);
        protectedInFlight.push(release.tag_name);
      }
    }

    const currentTrackVersion = currentVersions[track];
    if (currentTrackVersion) {
      const currentTag = track + "-v" + currentTrackVersion;
      if (
        allTags.includes(currentTag) &&
        !retainedTagNames.has(currentTag) &&
        (!highestPublishedVersion || (compareSemVer(currentTrackVersion, highestPublishedVersion) ?? 0) > 0)
      ) {
        retainedTagNames.add(currentTag);
        protectedInFlight.push(currentTag);
      }
    }

    // If no published releases exist yet for a track, retain the top KEEP_PER_TRACK SemVer tags as safety floor.
    if (keptPublished.length === 0) {
      const trackTags = allTags
        .map((tag) => ({ tag, info: parseTrackTag(tag) }))
        .filter(({ info }) => info && info.track === track && !info.isPrerelease)
        .sort((a, b) => compareSemVer(b.info.version, a.info.version) ?? 0)
        .slice(0, KEEP_PER_TRACK);
      for (const entry of trackTags) {
        retainedTagNames.add(entry.tag);
      }
    }

    trackSummary[track] = {
      keptPublished: keptPublished.map((e) => e.release.tag_name),
      protectedInFlight: [...new Set(protectedInFlight)],
    };
  }

  const releaseDeletions = releases.filter((release) => {
    if (retainedReleaseIds.has(release.id)) return false;
    const tag = release.tag_name || "";
    return Boolean(parseTrackTag(tag)) || LEGACY_TAG_RE.test(tag) || release.draft;
  });

  const tagDeletions = allTags.filter((tagName) => {
    if (retainedTagNames.has(tagName)) return false;
    return Boolean(parseTrackTag(tagName)) || LEGACY_TAG_RE.test(tagName);
  });

  console.info("[release-retention] Repository:", REPOSITORY, DRY_RUN ? "(DRY RUN)" : "");
  console.info("[release-retention] Policy: keep latest", KEEP_PER_TRACK, "published releases & tags per track");
  console.info("[release-retention] Releases found:", releases.length, "| Tags found:", allTags.length);
  console.info(
    "[release-retention] Retained dashboard:",
    trackSummary.dashboard.keptPublished.join(", ") || "(none)",
    trackSummary.dashboard.protectedInFlight.length
      ? "(in-flight: " + trackSummary.dashboard.protectedInFlight.join(", ") + ")"
      : "",
  );
  console.info(
    "[release-retention] Retained native:",
    trackSummary.native.keptPublished.join(", ") || "(none)",
    trackSummary.native.protectedInFlight.length
      ? "(in-flight: " + trackSummary.native.protectedInFlight.join(", ") + ")"
      : "",
  );
  console.info("[release-retention] Obsolete releases to delete:", releaseDeletions.length);
  console.info("[release-retention] Obsolete tags to delete:", tagDeletions.length);

  if (DRY_RUN) {
    console.info(
      "[release-retention] Sample release deletions:",
      releaseDeletions.slice(0, 15).map((r) => `${r.tag_name || "(untagged)"}${r.draft ? "[draft]" : ""}`).join(", "),
    );
    console.info("[release-retention] Sample tag deletions:", tagDeletions.slice(0, 15).join(", "));
    return;
  }

  let deletedReleases = 0;
  await runPool(releaseDeletions, 4, async (release) => {
    const response = await request(
      "/repos/" + REPOSITORY + "/releases/" + release.id,
      { method: "DELETE" },
    );
    if (response.status !== 404) deletedReleases += 1;
    console.info(
      "[release-retention] Release",
      response.status === 404 ? "already absent:" : "deleted:",
      `${release.tag_name || release.id}${release.draft ? " (draft)" : ""}`,
    );
  });

  let deletedTags = 0;
  let rulesetBlockedTags = 0;
  const blockedTracks = new Set();

  await runPool(tagDeletions, 4, async (tagName) => {
    const trackInfo = parseTrackTag(tagName);
    if (trackInfo && blockedTracks.has(trackInfo.track)) {
      rulesetBlockedTags += 1;
      return;
    }

    const response = await request(
      "/repos/" + REPOSITORY + "/git/refs/tags/" + encodeURIComponent(tagName),
      { method: "DELETE", allowStatuses: [422] },
    );
    if (response.status === 422) {
      rulesetBlockedTags += 1;
      const trackKey = trackInfo ? trackInfo.track : tagName;
      if (!blockedTracks.has(trackKey)) {
        blockedTracks.add(trackKey);
        const detail = await response.text();
        console.warn(
          "::warning::[release-retention] Tag deletion for " +
            trackKey +
            " is blocked by repository tag protection ruleset (HTTP 422). " +
            "Add Repository Admin to the bypass list on rulesetNumberOne (or disable tag deletion restriction while keeping update/non-fast-forward protection) to auto-prune tags older than the latest " +
            KEEP_PER_TRACK +
            ". Detail: " +
            detail.replace(/\s+/g, " ").trim(),
        );
      }
      return;
    }
    if (response.status !== 404) deletedTags += 1;
    console.info(
      "[release-retention] Tag",
      response.status === 404 ? "already absent:" : "deleted:",
      tagName,
    );
  });

  console.info(
    `[release-retention] Cleanup completed: deleted ${deletedReleases} release(s), deleted ${deletedTags} tag(s)` +
      (rulesetBlockedTags > 0 ? `, ${rulesetBlockedTags} protected tag(s) skipped due to repository ruleset.` : "."),
  );
}

main().catch((error) => {
  console.error("[release-retention] Cleanup failed:", error);
  process.exitCode = 1;
});
