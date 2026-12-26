import { readFile, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const capacitorVersion = packageJson.dependencies?.["@capacitor/core"];
const androidPlatformVersion = packageJson.devDependencies?.["@capacitor/android"];
const capacitorCliVersion = packageJson.devDependencies?.["@capacitor/cli"];
const updaterVersion = packageJson.dependencies?.["@capgo/capacitor-updater"];
const appPluginVersion = packageJson.dependencies?.["@capacitor/app"];
const pushPluginVersion = packageJson.dependencies?.["@capacitor/push-notifications"];
const bluetoothPluginVersion = packageJson.dependencies?.["@capacitor-community/bluetooth-le"];

function requireExactVersion(name, version) {
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(name + " must use an exact version in package.json.");
  }

  return Number(version.split(".", 1)[0]);
}

function runBun(args) {
  const result = spawnSync("bun", args, { stdio: "inherit" });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error("bun " + args.join(" ") + " failed with exit code " + result.status + ".");
  }
}

requireExactVersion("@capacitor/android", androidPlatformVersion);
requireExactVersion("@capacitor/cli", capacitorCliVersion);

if (androidPlatformVersion !== capacitorVersion || capacitorCliVersion !== capacitorVersion) {
  throw new Error(
    "@capacitor/android (" + androidPlatformVersion + ") and @capacitor/cli (" +
    capacitorCliVersion + ") must exactly match @capacitor/core (" + capacitorVersion +
    ") in package.json. Bump all three together, then refresh the lockfiles.",
  );
}

const capacitorMajor = requireExactVersion("@capacitor/core", capacitorVersion);
const updaterMajor = requireExactVersion("@capgo/capacitor-updater", updaterVersion);
const appPluginMajor = requireExactVersion("@capacitor/app", appPluginVersion);
const pushPluginMajor = requireExactVersion("@capacitor/push-notifications", pushPluginVersion);
const bluetoothPluginMajor = requireExactVersion("@capacitor-community/bluetooth-le", bluetoothPluginVersion);

if (
  capacitorMajor !== updaterMajor ||
  capacitorMajor !== appPluginMajor ||
  capacitorMajor !== pushPluginMajor ||
  capacitorMajor !== bluetoothPluginMajor
) {
  throw new Error(
    "Capacitor " + capacitorVersion + " is incompatible with App plugin " + appPluginVersion +
    " and Capgo Updater " + updaterVersion + " and Push Notifications " + pushPluginVersion +
    " and Bluetooth LE " + bluetoothPluginVersion +
    ". Install matching major versions before preparing Android.",
  );
}

console.info("[Android] Installing Capacitor CLI and Android platform " + capacitorVersion + ".");
runBun([
  "install",
  "@capacitor/cli@" + capacitorVersion,
  "@capacitor/android@" + capacitorVersion,
  "--no-save",
]);

const androidDirectory = new URL("../android/", import.meta.url);
let androidPlatformExists = false;

try {
  androidPlatformExists = (await stat(androidDirectory)).isDirectory();
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

if (!androidPlatformExists) {
  console.info("[Android] Adding the generated Capacitor Android platform.");
  runBun(["x", "cap", "add", "android"]);
}
