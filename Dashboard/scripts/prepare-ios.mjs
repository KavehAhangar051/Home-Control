import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IOS_ROOT = path.join(ROOT, "ios");
const SCENE_DELEGATE_PATH = path.join(IOS_ROOT, "App", "App", "SceneDelegate.swift");
const INFO_PLIST_PATH = path.join(IOS_ROOT, "App", "App", "Info.plist");

function runBun(args) {
  const result = spawnSync("bun", args, {
    cwd: ROOT,
    stdio: "inherit",
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error("bun " + args.join(" ") + " failed with exit code " + result.status + ".");
  }
}

async function pathExists(target) {
  try {
    await stat(target);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

function upsertPlistString(source, key, value) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const entryPattern = new RegExp(
    "(<key>" + escapedKey + "</key>\\s*<string>)[\\s\\S]*?(</string>)",
  );

  if (entryPattern.test(source)) {
    return source.replace(entryPattern, "$1" + value + "$2");
  }

  const closingDictionary = source.lastIndexOf("</dict>");
  if (closingDictionary < 0) {
    throw new Error("Generated iOS Info.plist has no closing dictionary element.");
  }

  const entry =
    "  <key>" + key + "</key>\n" +
    "  <string>" + value + "</string>\n";
  return source.slice(0, closingDictionary) + entry + source.slice(closingDictionary);
}

async function prepareIosProject() {
  if (process.platform !== "darwin") {
    throw new Error("Preparing the native iOS project requires macOS and Xcode.");
  }

  const packageJson = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
  const capacitorVersion = packageJson.dependencies?.["@capacitor/core"];
  const updaterVersion = packageJson.dependencies?.["@capgo/capacitor-updater"];
  const appPluginVersion = packageJson.dependencies?.["@capacitor/app"];
  const bluetoothPluginVersion = packageJson.dependencies?.["@capacitor-community/bluetooth-le"];
  const pushPluginVersion = packageJson.dependencies?.["@capacitor/push-notifications"];

  for (const [name, version] of [
    ["@capacitor/core", capacitorVersion],
    ["@capgo/capacitor-updater", updaterVersion],
    ["@capacitor/app", appPluginVersion],
    ["@capacitor-community/bluetooth-le", bluetoothPluginVersion],
    ["@capacitor/push-notifications", pushPluginVersion],
  ]) {
    if (typeof version !== "string" || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
      throw new Error(name + " must use an exact version in package.json.");
    }
  }

  const coreMajor = Number(capacitorVersion.split(".", 1)[0]);
  if (
    coreMajor !== Number(updaterVersion.split(".", 1)[0]) ||
    coreMajor !== Number(appPluginVersion.split(".", 1)[0]) ||
    coreMajor !== Number(bluetoothPluginVersion.split(".", 1)[0]) ||
    coreMajor !== Number(pushPluginVersion.split(".", 1)[0])
  ) {
    throw new Error("Capacitor, App, Bluetooth LE, Capgo Updater and Push Notifications major versions must match.");
  }

  console.info("[iOS] Installing Capacitor CLI and iOS platform " + capacitorVersion + ".");
  runBun([
    "install",
    "@capacitor/cli@" + capacitorVersion,
    "@capacitor/ios@" + capacitorVersion,
    "--no-save",
  ]);

  if (!(await pathExists(path.join(IOS_ROOT, "App", "App.xcodeproj")))) {
    console.info("[iOS] Adding the generated Capacitor iOS platform.");
    runBun(["x", "cap", "add", "ios"]);
  }

  if (!(await pathExists(SCENE_DELEGATE_PATH)) || !(await pathExists(INFO_PLIST_PATH))) {
    throw new Error("Generated Capacitor iOS project is missing SceneDelegate.swift or Info.plist.");
  }

  let infoPlist = await readFile(INFO_PLIST_PATH, "utf8");
  infoPlist = upsertPlistString(
    infoPlist,
    "NSBluetoothAlwaysUsageDescription",
    "برای اتصال مستقیم و محلی به کنترلر ESP32 از بلوتوث کم‌مصرف استفاده می‌شود.",
  );
  await writeFile(INFO_PLIST_PATH, infoPlist);

  console.info("[iOS] Syncing the generated Capacitor iOS project.");
  runBun(["x", "cap", "sync", "ios"]);
}

await prepareIosProject();
