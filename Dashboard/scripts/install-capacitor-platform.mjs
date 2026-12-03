import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const capacitorVersion = packageJson.dependencies?.["@capacitor/core"];
const updaterVersion = packageJson.dependencies?.["@capgo/capacitor-updater"];

function requireExactVersion(name, version) {
  if (typeof version !== "string" || !/^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(name + " must use an exact version in package.json.");
  }

  return Number(version.split(".", 1)[0]);
}

const capacitorMajor = requireExactVersion("@capacitor/core", capacitorVersion);
const updaterMajor = requireExactVersion("@capgo/capacitor-updater", updaterVersion);

if (capacitorMajor !== updaterMajor) {
  throw new Error(
    "Capacitor " + capacitorVersion + " is incompatible with Capgo Updater " + updaterVersion +
    ". Install a matching major for both packages before preparing Android.",
  );
}

console.info("[Android] Installing Capacitor CLI and Android platform " + capacitorVersion + ".");
const result = spawnSync(
  "bun",
  ["install", "@capacitor/cli@" + capacitorVersion, "@capacitor/android@" + capacitorVersion, "--no-save"],
  { stdio: "inherit" },
);

if (result.error) throw result.error;
if (result.status !== 0) process.exitCode = result.status ?? 1;
