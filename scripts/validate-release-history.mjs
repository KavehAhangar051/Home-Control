import { execFileSync, spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { compareSemVer, parseSemVer } from "../lib/versioning/semver.ts";

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}
function isAncestor(ancestor, descendant) {
  return spawnSync("git", ["merge-base", "--is-ancestor", ancestor, descendant]).status === 0;
}
const releaseTag = process.argv[2] || process.env.GITHUB_REF_NAME;
const match = /^(dashboard|native)-v(.+)$/.exec(releaseTag || "");
if (!match) throw new Error("Release tag must use dashboard-vX.Y.Z or native-vX.Y.Z.");
const [, track, version] = match;
if (!parseSemVer(version)) throw new Error("Release tag contains an invalid SemVer version: " + releaseTag);
const metadata = JSON.parse(await readFile(new URL("../version.json", import.meta.url), "utf8"));
const expectedVersion = track === "dashboard" ? metadata.dashboard : metadata.native;
if (expectedVersion !== version) throw new Error("Tag " + releaseTag + " does not match version.json (" + expectedVersion + ").");
const tagCommit = git(["rev-parse", releaseTag + "^{commit}"]);
const headCommit = git(["rev-parse", "HEAD"]);
if (tagCommit !== headCommit) throw new Error("The release tag must point to the exact commit being built.");
const mainCommit = git(["rev-parse", "origin/main"]);
if (!isAncestor(tagCommit, mainCommit)) throw new Error("Release tags must point to a commit already reachable from main.");
const legacyVersionFloor = metadata.legacyBaseline[track];
const floorOrder = compareSemVer(version, legacyVersionFloor);
if (floorOrder === null || floorOrder <= 0) {
  throw new Error("First SemVer release must be greater than the legacy " + track + " baseline " + legacyVersionFloor + ".");
}

const prefix = track + "-v";
const previousTags = git(["tag", "--list", prefix + "*"]).split("\n").filter(Boolean).filter((tag) => tag !== releaseTag);
let highestAndroidVersionCode = metadata.legacyBaseline.androidVersionCode;
for (const previousTag of previousTags) {
  const previousVersion = previousTag.slice(prefix.length);
  if (!parseSemVer(previousVersion)) throw new Error("Existing release tag has invalid SemVer: " + previousTag);
  const order = compareSemVer(version, previousVersion);
  if (order === null || order <= 0) throw new Error("Release version " + version + " must be greater than existing " + track + " release " + previousTag + ".");
  if (track === "native") {
    const previousMetadata = JSON.parse(git(["show", previousTag + ":version.json"]));
    if (!Number.isSafeInteger(previousMetadata.androidVersionCode)) throw new Error("Native release " + previousTag + " has no valid Android versionCode.");
    highestAndroidVersionCode = Math.max(highestAndroidVersionCode, previousMetadata.androidVersionCode);
  }
}
if (track === "native" && metadata.androidVersionCode <= highestAndroidVersionCode) {
  throw new Error("Android versionCode must increase beyond " + highestAndroidVersionCode + "; received " + metadata.androidVersionCode + ".");
}
console.info("Release history valid: " + releaseTag + (track === "native" ? ", Android versionCode " + metadata.androidVersionCode : "") + ".");
