import { readFile, writeFile } from "node:fs/promises";

const gradlePath = "android/app/build.gradle";
const requiredEnvironment = [
  "ANDROID_KEYSTORE_PATH",
  "ANDROID_KEYSTORE_PASSWORD",
  "ANDROID_KEY_ALIAS",
  "ANDROID_KEY_PASSWORD",
];

for (const name of requiredEnvironment) {
  if (!process.env[name]) {
    throw new Error("Android release signing is missing " + name + ".");
  }
}

let source = await readFile(gradlePath, "utf8");

function findBlock(source, headerPattern, description) {
  const match = headerPattern.exec(source);
  if (!match) {
    throw new Error("Could not find the Android " + description + " block.");
  }

  const openBrace = source.indexOf("{", match.index);
  if (openBrace < 0) {
    throw new Error("The Android " + description + " block has no opening brace.");
  }

  let depth = 0;
  let quote = null;
  let escaped = false;

  for (let index = openBrace; index < source.length; index += 1) {
    const character = source[index];

    if (quote) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === quote) quote = null;
      continue;
    }

    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }

    if (character === "{") depth += 1;
    if (character === "}") depth -= 1;

    if (depth === 0) {
      return { start: match.index, open: openBrace, end: index + 1 };
    }
  }

  throw new Error("The Android " + description + " block is not closed.");
}

const androidBlock = findBlock(source, /\bandroid\s*\{/, "android");
const signingStartMarker = "    // HOME_CONTROL_PERSISTENT_SIGNING_BEGIN";
const signingEndMarker = "    // HOME_CONTROL_PERSISTENT_SIGNING_END";
const signingBlock = [
  signingStartMarker,
  '    def homeControlReleaseSigning = signingConfigs.maybeCreate("homeControlRelease")',
  '    homeControlReleaseSigning.storeFile = file(System.getenv("ANDROID_KEYSTORE_PATH"))',
  '    homeControlReleaseSigning.storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")',
  '    homeControlReleaseSigning.keyAlias = System.getenv("ANDROID_KEY_ALIAS")',
  '    homeControlReleaseSigning.keyPassword = System.getenv("ANDROID_KEY_PASSWORD")',
  signingEndMarker,
].join("\n");

const existingSigningStart = source.indexOf(signingStartMarker);
const existingSigningEnd = source.indexOf(signingEndMarker);
if (existingSigningStart >= 0 && existingSigningEnd >= existingSigningStart) {
  source =
    source.slice(0, existingSigningStart) +
    signingBlock +
    source.slice(existingSigningEnd + signingEndMarker.length);
} else {
  if (existingSigningStart >= 0 || existingSigningEnd >= 0) {
    throw new Error("Persistent Android signing markers are incomplete; refusing to modify Gradle.");
  }
  source =
    source.slice(0, androidBlock.open + 1) +
    "\n" + signingBlock + "\n" +
    source.slice(androidBlock.open + 1);
}

const buildTypes = findBlock(source, /\bbuildTypes\s*\{/, "buildTypes");
const buildTypesBody = source.slice(buildTypes.open + 1, buildTypes.end - 1);
const releaseMatch = /\brelease\s*\{/.exec(buildTypesBody);
if (!releaseMatch) {
  throw new Error("Could not find the Android release build type.");
}

const releaseHeaderStart = buildTypes.open + 1 + releaseMatch.index;
const releaseBuildType = findBlock(
  source.slice(releaseHeaderStart),
  /\brelease\s*\{/,
  "release build type",
);
const releaseOpen = releaseHeaderStart + releaseBuildType.open;
const releaseEnd = releaseHeaderStart + releaseBuildType.end;

let releaseBody = source.slice(releaseOpen + 1, releaseEnd - 1);
const releaseLines = releaseBody
  .split(/\r?\n/)
  .filter((line) => !/^\s*signingConfig\s+/.test(line));
while (releaseLines.length > 0 && !releaseLines[0].trim()) releaseLines.shift();
while (releaseLines.length > 0 && !releaseLines.at(-1).trim()) releaseLines.pop();
const preservedReleaseSettings = releaseLines.join("\n").trim();
releaseBody =
  '\n            signingConfig signingConfigs.getByName("homeControlRelease")' +
  (preservedReleaseSettings
    ? "\n            " + preservedReleaseSettings
    : "") +
  "\n        ";

source =
  source.slice(0, releaseOpen + 1) +
  releaseBody +
  source.slice(releaseEnd - 1);

const requiredEntries = [
  'homeControlReleaseSigning.storeFile = file(System.getenv("ANDROID_KEYSTORE_PATH"))',
  'homeControlReleaseSigning.storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")',
  'homeControlReleaseSigning.keyAlias = System.getenv("ANDROID_KEY_ALIAS")',
  'homeControlReleaseSigning.keyPassword = System.getenv("ANDROID_KEY_PASSWORD")',
];
if (!requiredEntries.every((entry) => source.includes(entry))) {
  throw new Error("Persistent Android signing environment configuration is incomplete.");
}

const verifiedBuildTypes = findBlock(source, /\bbuildTypes\s*\{/, "buildTypes");
const verifiedBody = source.slice(verifiedBuildTypes.open + 1, verifiedBuildTypes.end - 1);
const verifiedReleaseMatch = /\brelease\s*\{/.exec(verifiedBody);
if (!verifiedReleaseMatch) {
  throw new Error("Could not find the Android release build type after configuration.");
}
const verifiedStart = verifiedBuildTypes.open + 1 + verifiedReleaseMatch.index;
const verifiedRelease = findBlock(source.slice(verifiedStart), /\brelease\s*\{/, "release build type");
const verifiedReleaseBody = source.slice(
  verifiedStart + verifiedRelease.open + 1,
  verifiedStart + verifiedRelease.end - 1,
);
if (!/^\s*signingConfig signingConfigs\.getByName\("homeControlRelease"\)\s*$/m.test(verifiedReleaseBody)) {
  throw new Error("The Android release build type is not connected to the persistent signing config.");
}

await writeFile(gradlePath, source);
console.info("[Android] Persistent release signing configuration applied idempotently while preserving other signing variants.");
