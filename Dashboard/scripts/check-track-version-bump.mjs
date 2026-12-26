import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { compareSemVer, parseSemVer } from "../lib/versioning/semver.ts";

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function listTrackTags(track) {
  const prefix = `${track}-v`;
  const raw = git(["tag", "--list", `${prefix}*`]);
  if (!raw) return [];
  return raw
    .split("\n")
    .filter(Boolean)
    .map((tag) => {
      const version = tag.slice(prefix.length);
      return parseSemVer(version) ? { tag, version } : null;
    })
    .filter(Boolean)
    .sort((left, right) => compareSemVer(right.version, left.version) ?? 0);
}

function isDashboardShippedPath(filePath) {
  return (
    filePath.startsWith("app/") ||
    filePath.startsWith("components/") ||
    filePath.startsWith("features/") ||
    filePath.startsWith("lib/") ||
    filePath.startsWith("public/") ||
    filePath.startsWith("styles/") ||
    /^next\.config\./.test(filePath)
  );
}

function isNativeShippedPath(filePath) {
  return (
    filePath.startsWith("android/") ||
    // This React hook only reads the existing Capacitor bridge to select Dashboard UI; it does not change APK or plugin behavior.
    (filePath.startsWith("lib/capacitor/") &&
      filePath !== "lib/capacitor/usePlatformRuntime.ts") ||
    filePath.startsWith("scripts/native/") ||
    filePath === "scripts/prepare-android.mjs" ||
    filePath === "scripts/install-capacitor-platform.mjs" ||
    /^capacitor\.config\./.test(filePath)
  );
}

const metadata = JSON.parse(await readFile(new URL("../version.json", import.meta.url), "utf8"));
const errors = [];

for (const track of ["dashboard", "native"]) {
  const [latest] = listTrackTags(track);
  if (!latest) continue;

  const diffRaw = git(["diff", "--name-only", `${latest.tag}..HEAD`]);
  const changedFiles = diffRaw ? diffRaw.split("\n").filter(Boolean) : [];
  const shippedChanges = changedFiles.filter(
    track === "dashboard" ? isDashboardShippedPath : isNativeShippedPath,
  );

  if (shippedChanges.length === 0) continue;

  const currentVersion = metadata[track];
  const order = compareSemVer(currentVersion, latest.version);

  if (order === null || order <= 0) {
    errors.push(
      `Shipped ${track} files changed since ${latest.tag} (${shippedChanges.slice(0, 5).join(", ")}${shippedChanges.length > 5 ? ", ..." : ""}), ` +
        `but version.json.${track} is still ${currentVersion}. Bump ${track} SemVer` +
        (track === "native" ? " and androidVersionCode" : " and package.json.version") +
        " so automated tagging and GitHub Release publishing run.",
    );
    continue;
  }

  if (track === "native") {
    const latestMeta = JSON.parse(git(["show", `${latest.tag}:version.json`]));
    if (metadata.androidVersionCode <= latestMeta.androidVersionCode) {
      errors.push(
        `Shipped native files changed since ${latest.tag}, but androidVersionCode (${metadata.androidVersionCode}) did not increase above ${latestMeta.androidVersionCode}.`,
      );
    }
  }
}

if (errors.length > 0) {
  for (const err of errors) {
    console.error(`::error::[version:tracks] ${err}`);
  }
  process.exit(1);
}

console.info(
  "Track version bump check passed: all modified shipped tracks have newer version metadata.",
);
