import { readFile } from "node:fs/promises";

const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const metadata = JSON.parse(await readFile(new URL("../version.json", import.meta.url), "utf8"));
const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
if (metadata.schemaVersion !== 1) throw new Error("version.json schemaVersion must be 1.");
for (const key of ["dashboard", "native"]) {
  if (typeof metadata[key] !== "string" || !SEMVER.test(metadata[key])) {
    throw new Error("version.json: " + key + " must be a valid SemVer 2.0.0 version.");
  }
}
if (pkg.version !== metadata.dashboard) {
  throw new Error("package.json version (" + pkg.version + ") must match version.json dashboard (" + metadata.dashboard + ").");
}
if (!Number.isSafeInteger(metadata.androidVersionCode) || metadata.androidVersionCode < 1 || metadata.androidVersionCode > 2100000000) {
  throw new Error("version.json androidVersionCode must be an integer between 1 and 2100000000.");
}
const requestedTag = process.argv[2];
const expectedTags = ["dashboard-v" + metadata.dashboard, "native-v" + metadata.native];
if (requestedTag && !expectedTags.includes(requestedTag)) {
  throw new Error("Release tag must match version.json (expected " + expectedTags.join(" or ") + "; received " + requestedTag + ").");
}
console.info("Version metadata valid: dashboard=" + metadata.dashboard + ", native=" + metadata.native + ", Android versionCode=" + metadata.androidVersionCode + ".");
