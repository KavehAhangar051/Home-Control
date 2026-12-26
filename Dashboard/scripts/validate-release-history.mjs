import { execFileSync, spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { compareSemVer, parseSemVer } from "../lib/versioning/semver.ts";

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}
function isAncestor(ancestor, descendant) {
  return spawnSync("git", ["merge-base", "--is-ancestor", ancestor, descendant]).status === 0;
}
function listTrackTags(track) {
  const prefix = track + "-v";
  return git(["tag", "--list", prefix + "*"])
    .split("\n")
    .filter(Boolean)
    .map((tag) => {
      const version = tag.slice(prefix.length);
      if (!parseSemVer(version)) throw new Error("Existing release tag has invalid SemVer: " + tag);
      return { tag, version };
    })
    .sort((left, right) => compareSemVer(right.version, left.version) ?? 0);
}

const metadata = JSON.parse(await readFile(new URL("../version.json", import.meta.url), "utf8"));
const mode = process.argv[2];

if (mode === "--current") {
  for (const track of ["dashboard", "native"]) {
    const currentVersion = metadata[track];
    const baselineVersion = metadata.legacyBaseline[track];
    const baselineOrder = compareSemVer(currentVersion, baselineVersion);

    if (baselineOrder === null || baselineOrder < 0) {
      throw new Error("Current " + track + " version cannot be lower than legacy baseline " + baselineVersion + ".");
    }

    if (track === "native") {
      const baselineCode = metadata.legacyBaseline.androidVersionCode;
      if (baselineOrder === 0 && metadata.androidVersionCode !== baselineCode) {
        throw new Error("Native version is still at the legacy baseline; Android versionCode must remain " + baselineCode + ".");
      }
      if (baselineOrder > 0 && metadata.androidVersionCode <= baselineCode) {
        throw new Error("A Native version above the legacy baseline must use an Android versionCode greater than " + baselineCode + ".");
      }
    }

    const [latest] = listTrackTags(track);
    if (!latest) continue;

    const currentOrder = compareSemVer(currentVersion, latest.version);
    if (currentOrder === null || currentOrder < 0) {
      throw new Error("Current " + track + " version " + currentVersion + " is lower than latest published tag " + latest.tag + ".");
    }

    if (track === "native") {
      const latestMetadata = JSON.parse(git(["show", latest.tag + ":version.json"]));
      const latestCode = latestMetadata.androidVersionCode;
      if (!Number.isSafeInteger(latestCode)) {
        throw new Error("Latest Native tag " + latest.tag + " has no valid Android versionCode.");
      }
      if (currentOrder === 0 && metadata.androidVersionCode !== latestCode) {
        throw new Error("Native version is unchanged but Android versionCode differs from its published release.");
      }
      if (currentOrder > 0 && metadata.androidVersionCode <= latestCode) {
        throw new Error("A newer Native version must use an Android versionCode greater than " + latestCode + ".");
      }
    }
  }

  console.info("Current version metadata does not regress behind legacy baselines or published release tags.");
  process.exit(0);
}

const releaseTag = mode || process.env.GITHUB_REF_NAME;
const match = /^(dashboard|native)-v(.+)$/.exec(releaseTag || "");
if (!match) throw new Error("Release tag must use dashboard-vX.Y.Z or native-vX.Y.Z.");

const [, track, version] = match;
if (!parseSemVer(version)) throw new Error("Release tag contains an invalid SemVer version: " + releaseTag);
const expectedVersion = track === "dashboard" ? metadata.dashboard : metadata.native;
if (expectedVersion !== version) {
  throw new Error("Tag " + releaseTag + " does not match version.json (" + expectedVersion + ").");
}

const legacyVersionFloor = metadata.legacyBaseline[track];
const floorOrder = compareSemVer(version, legacyVersionFloor);
if (floorOrder === null || floorOrder <= 0) {
  throw new Error("First SemVer release must be greater than the legacy " + track + " baseline " + legacyVersionFloor + ".");
}

const tagCommit = git(["rev-parse", releaseTag + "^{commit}"]);
const headCommit = git(["rev-parse", "HEAD"]);
if (tagCommit !== headCommit) throw new Error("The release tag must point to the exact commit being built.");

const mainCommit = git(["rev-parse", "origin/main"]);
if (!isAncestor(tagCommit, mainCommit)) {
  throw new Error("Release tags must point to a commit already reachable from main.");
}

const previousTags = listTrackTags(track).filter((item) => item.tag !== releaseTag);
let highestAndroidVersionCode = metadata.legacyBaseline.androidVersionCode;

for (const previousTag of previousTags) {
  const order = compareSemVer(version, previousTag.version);
  if (order === null || order <= 0) {
    throw new Error("Release version " + version + " must be greater than existing " + track + " release " + previousTag.tag + ".");
  }
  if (track === "native") {
    const previousMetadata = JSON.parse(git(["show", previousTag.tag + ":version.json"]));
    if (!Number.isSafeInteger(previousMetadata.androidVersionCode)) {
      throw new Error("Native release " + previousTag.tag + " has no valid Android versionCode.");
    }
    highestAndroidVersionCode = Math.max(highestAndroidVersionCode, previousMetadata.androidVersionCode);
  }
}

if (track === "native" && metadata.androidVersionCode <= highestAndroidVersionCode) {
  throw new Error("Android versionCode must increase beyond " + highestAndroidVersionCode + "; received " + metadata.androidVersionCode + ".");
}

console.info("Release history valid: " + releaseTag + (track === "native" ? ", Android versionCode " + metadata.androidVersionCode : "") + ".");
