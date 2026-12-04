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

if (!source.includes("signingConfigs {")) {
  const buildTypesIndex = source.indexOf("    buildTypes {");
  if (buildTypesIndex < 0) {
    throw new Error("Could not find the Android buildTypes block.");
  }

  const signingBlock = [
    "    signingConfigs {",
    "        release {",
    '            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))',
    '            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")',
    '            keyAlias System.getenv("ANDROID_KEY_ALIAS")',
    '            keyPassword System.getenv("ANDROID_KEY_PASSWORD")',
    "        }",
    "    }",
    "",
  ].join("\n");
  source = source.slice(0, buildTypesIndex) + signingBlock + source.slice(buildTypesIndex);
}

if (!source.includes("signingConfig signingConfigs.release")) {
  const buildTypesIndex = source.indexOf("    buildTypes {");
  const releaseMatch = /\brelease\s*\{/.exec(source.slice(buildTypesIndex));
  if (!releaseMatch) {
    throw new Error("Could not find the release build type.");
  }

  const releaseOpen = buildTypesIndex + releaseMatch.index + releaseMatch[0].length;
  source =
    source.slice(0, releaseOpen) +
    "\n            signingConfig signingConfigs.release" +
    source.slice(releaseOpen);
}

await writeFile(gradlePath, source);
console.info("[Android] Release signing configuration applied.");
