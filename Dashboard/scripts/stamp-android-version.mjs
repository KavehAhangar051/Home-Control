import { readFile, writeFile } from "node:fs/promises";

const metadata = JSON.parse(await readFile(new URL("../version.json", import.meta.url), "utf8"));
const gradlePath = new URL("../android/app/build.gradle", import.meta.url);
let gradle = await readFile(gradlePath, "utf8");

const codePattern = /^(\s*versionCode\s+)\d+\s*$/gm;
const namePattern = /^(\s*versionName\s+)(?:"[^"]*"|'[^']*')\s*$/gm;
const codeMatches = [...gradle.matchAll(codePattern)];
const nameMatches = [...gradle.matchAll(namePattern)];

if (codeMatches.length !== 1 || nameMatches.length !== 1) {
  throw new Error(
    `Expected one Android versionCode and versionName setting; found ${codeMatches.length} and ${nameMatches.length}.`,
  );
}

gradle = gradle.replace(codePattern, (_, prefix) => `${prefix}${metadata.androidVersionCode}`);
gradle = gradle.replace(namePattern, (_, prefix) => `${prefix}"${metadata.native}"`);

await writeFile(gradlePath, gradle);
console.info(
  `Android version stamped: ${metadata.native} (versionCode ${metadata.androidVersionCode}).`,
);
