import { readFile } from "node:fs/promises";

const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const metadata = JSON.parse(await readFile(new URL("../version.json", import.meta.url), "utf8"));
const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
if (metadata.schemaVersion !== 1) throw new Error("version.json schemaVersion must be 1.");
if (!metadata.legacyBaseline || typeof metadata.legacyBaseline !== "object") {
  throw new Error("version.json legacyBaseline metadata is required.");
}
const expectedLegacyBaseline = {
  dashboard: "1.0.792",
  native: "1.0.792",
  androidVersionCode: 79201,
};
for (const [key, expected] of Object.entries(expectedLegacyBaseline)) {
  if (metadata.legacyBaseline[key] !== expected) {
    throw new Error("version.json legacyBaseline." + key + " is immutable and must remain " + expected + ".");
  }
}
for (const key of ["dashboard", "native"]) {
  if (typeof metadata.legacyBaseline[key] !== "string" || !SEMVER.test(metadata.legacyBaseline[key])) {
    throw new Error("version.json legacyBaseline." + key + " must be valid SemVer.");
  }
}
if (!Number.isSafeInteger(metadata.legacyBaseline.androidVersionCode) || metadata.legacyBaseline.androidVersionCode < 1) {
  throw new Error("version.json legacyBaseline.androidVersionCode must be a positive integer.");
}
for (const key of ["dashboard", "native"]) {
  if (typeof metadata[key] !== "string" || !SEMVER.test(metadata[key])) {
    throw new Error("version.json: " + key + " must be a valid SemVer 2.0.0 version.");
  }
}
if (pkg.version !== metadata.dashboard) {
  throw new Error("package.json version (" + pkg.version + ") must match version.json dashboard (" + metadata.dashboard + ").");
}
if (!Number.isSafeInteger(metadata.androidVersionCode) || metadata.androidVersionCode < metadata.legacyBaseline.androidVersionCode || metadata.androidVersionCode > 2100000000) {
  throw new Error("version.json androidVersionCode must be an integer between the legacy baseline and 2100000000.");
}
const requestedTag = process.argv[2];
const expectedTags = ["dashboard-v" + metadata.dashboard, "native-v" + metadata.native];
if (requestedTag && !expectedTags.includes(requestedTag)) {
  throw new Error("Release tag must match version.json (expected " + expectedTags.join(" or ") + "; received " + requestedTag + ").");
}
console.info("Version metadata valid: dashboard=" + metadata.dashboard + ", native=" + metadata.native + ", Android versionCode=" + metadata.androidVersionCode + ".");
