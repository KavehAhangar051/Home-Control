import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IOS_ROOT = path.join(ROOT, "ios");
const SCENE_DELEGATE_PATH = path.join(IOS_ROOT, "App", "App", "SceneDelegate.swift");
const INFO_PLIST_PATH = path.join(IOS_ROOT, "App", "App", "Info.plist");
const SPEECH_PLUGIN_PATH = path.join(ROOT, "scripts", "ios", "IOSSpeechRecognitionPlugin.swift");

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

  for (const [name, version] of [
    ["@capacitor/core", capacitorVersion],
    ["@capgo/capacitor-updater", updaterVersion],
    ["@capacitor/app", appPluginVersion],
  ]) {
    if (typeof version !== "string" || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
      throw new Error(name + " must use an exact version in package.json.");
    }
  }

  const coreMajor = Number(capacitorVersion.split(".", 1)[0]);
  if (
    coreMajor !== Number(updaterVersion.split(".", 1)[0]) ||
    coreMajor !== Number(appPluginVersion.split(".", 1)[0])
  ) {
    throw new Error("Capacitor, App and Capgo Updater major versions must match.");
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

  let sceneSource = await readFile(SCENE_DELEGATE_PATH, "utf8");
  const pluginSource = (await readFile(SPEECH_PLUGIN_PATH, "utf8"))
    .replace(/^import (?:AVFoundation|Capacitor|Speech)\r?\n/gm, "")
    .trim();
  const marker = "// HOME_CONTROL_IOS_SPEECH_PLUGIN_BEGIN";
  const markerEnd = "// HOME_CONTROL_IOS_SPEECH_PLUGIN_END";

  if (!sceneSource.includes("import AVFoundation")) {
    sceneSource = sceneSource.replace("import Capacitor", "import Capacitor\nimport AVFoundation");
  }
  if (!sceneSource.includes("import Speech")) {
    sceneSource = sceneSource.replace("import AVFoundation", "import AVFoundation\nimport Speech");
  }

  sceneSource = sceneSource.replace(
    "window?.rootViewController = CAPBridgeViewController()",
    "window?.rootViewController = HomeControlBridgeViewController()",
  );

  if (!sceneSource.includes("HomeControlBridgeViewController()")) {
    throw new Error("Generated SceneDelegate does not match the expected Capacitor SPM template.");
  }

  const pluginBlock = [
    marker,
    "class HomeControlBridgeViewController: CAPBridgeViewController {",
    "    override open func capacitorDidLoad() {",
    "        bridge?.registerPluginInstance(IOSSpeechRecognitionPlugin())",
    "    }",
    "}",
    "",
    pluginSource,
    markerEnd,
  ].join("\n");

  const existingPluginStart = sceneSource.indexOf(marker);
  if (existingPluginStart >= 0) {
    sceneSource = sceneSource.slice(0, existingPluginStart) + pluginBlock + "\n";
  } else {
    sceneSource = sceneSource.trimEnd() + "\n\n" + pluginBlock + "\n";
  }

  await writeFile(SCENE_DELEGATE_PATH, sceneSource);

  let infoPlist = await readFile(INFO_PLIST_PATH, "utf8");
  infoPlist = upsertPlistString(
    infoPlist,
    "NSMicrophoneUsageDescription",
    "برای دریافت فرمان‌های صوتی خانه هوشمند به میکروفون نیاز است.",
  );
  infoPlist = upsertPlistString(
    infoPlist,
    "NSSpeechRecognitionUsageDescription",
    "برای تبدیل فرمان صوتی به متن از تشخیص گفتار Apple استفاده می‌شود؛ اگر پردازش روی دستگاه پشتیبانی نشود، صدا برای تشخیص به سرورهای Apple ارسال می‌شود.",
  );
  await writeFile(INFO_PLIST_PATH, infoPlist);

  console.info("[iOS] Registering the native Persian speech recognition bridge.");
  runBun(["x", "cap", "sync", "ios"]);
}

await prepareIosProject();
